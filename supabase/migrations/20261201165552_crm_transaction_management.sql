BEGIN;

-- =====================================================
-- TRANSACTION DATA INTEGRITY
-- =====================================================

ALTER TABLE public.crm_transactions
    ADD CONSTRAINT crm_transaction_address_valid
        CHECK (
            char_length(trim(property_address))
                BETWEEN 1 AND 500
        ),
    ADD CONSTRAINT crm_transaction_notes_length
        CHECK (
            notes IS NULL OR char_length(notes) <= 20000
        ),
    ADD CONSTRAINT crm_transaction_listing_length
        CHECK (
            listing_id IS NULL OR char_length(listing_id) <= 200
        ),
    ADD CONSTRAINT crm_transaction_finite_amounts
        CHECK (
            COALESCE(contract_price::text, '') NOT IN
                ('NaN', 'Infinity', '-Infinity')
            AND COALESCE(final_sale_price::text, '') NOT IN
                ('NaN', 'Infinity', '-Infinity')
            AND COALESCE(commission_rate::text, '') NOT IN
                ('NaN', 'Infinity', '-Infinity')
            AND COALESCE(gross_commission::text, '') NOT IN
                ('NaN', 'Infinity', '-Infinity')
        ),
    ADD CONSTRAINT crm_transaction_finite_dates
        CHECK (
            (contract_date IS NULL OR isfinite(contract_date))
            AND (
                inspection_deadline IS NULL
                OR isfinite(inspection_deadline)
            )
            AND (
                financing_deadline IS NULL
                OR isfinite(financing_deadline)
            )
            AND (
                expected_close_date IS NULL
                OR isfinite(expected_close_date)
            )
            AND (
                actual_close_date IS NULL
                OR isfinite(actual_close_date)
            )
        ),
    ADD CONSTRAINT crm_transaction_contract_requirements
        CHECK (
            status NOT IN ('under_contract', 'closed')
            OR (
                contract_date IS NOT NULL
                AND contract_price IS NOT NULL
                AND contract_price > 0
            )
        ),
    ADD CONSTRAINT crm_transaction_close_requirements
        CHECK (
            (
                status = 'closed'
                AND actual_close_date IS NOT NULL
                AND final_sale_price IS NOT NULL
                AND final_sale_price > 0
            )
            OR (
                status <> 'closed'
                AND actual_close_date IS NULL
                AND final_sale_price IS NULL
            )
        ),
    ADD CONSTRAINT crm_transaction_date_order
        CHECK (
            (
                inspection_deadline IS NULL
                OR contract_date IS NULL
                OR inspection_deadline >= contract_date
            )
            AND (
                financing_deadline IS NULL
                OR contract_date IS NULL
                OR financing_deadline >= contract_date
            )
            AND (
                expected_close_date IS NULL
                OR contract_date IS NULL
                OR expected_close_date >= contract_date
            )
            AND (
                actual_close_date IS NULL
                OR contract_date IS NULL
                OR actual_close_date >= contract_date
            )
        ),
    ADD CONSTRAINT crm_transaction_commission_consistency
        CHECK (
            gross_commission IS NOT DISTINCT FROM
                round(
                    CASE
                        WHEN status = 'closed'
                            THEN final_sale_price
                        ELSE contract_price
                    END * commission_rate / 100,
                    2
                )
        );

CREATE INDEX crm_transaction_inspection_idx
    ON public.crm_transactions(inspection_deadline)
    WHERE status = 'under_contract';

CREATE INDEX crm_transaction_financing_idx
    ON public.crm_transactions(financing_deadline)
    WHERE status = 'under_contract';

-- =====================================================
-- TRANSACTION AUDIT HISTORY
-- =====================================================

CREATE TABLE public.crm_transaction_history (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    transaction_id uuid NOT NULL
        REFERENCES public.crm_transactions(id)
        ON DELETE RESTRICT,

    actor_id uuid
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    action text NOT NULL,
    previous_data jsonb,
    new_data jsonb NOT NULL,
    reason text,

    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX crm_transaction_history_idx
    ON public.crm_transaction_history(
        transaction_id,
        created_at DESC
    );

ALTER TABLE public.crm_transaction_history
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.crm_transaction_history
    FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.crm_transaction_history
    TO authenticated;

CREATE POLICY crm_transaction_history_owner_read
    ON public.crm_transaction_history
    FOR SELECT
    TO authenticated
    USING (
        (SELECT private.is_owner_administrator())
    );

-- =====================================================
-- SECURE TRANSACTION MANAGEMENT
-- =====================================================

CREATE FUNCTION private.crm_manage_transaction(
    p_operation text,
    p_transaction_id uuid,
    p_expected_updated_at timestamptz,
    p_data jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_actor uuid := auth.uid();

    v_transaction public.crm_transactions%ROWTYPE;
    v_opportunity public.crm_opportunities%ROWTYPE;
    v_pipeline public.crm_pipelines%ROWTYPE;

    v_id uuid;
    v_opportunity_id uuid;
    v_pipeline_id uuid;

    v_before jsonb;
    v_after jsonb;

    v_status text;
    v_type text;
    v_address text;
    v_listing_id text;
    v_notes text;
    v_reason text;

    v_contract_price numeric(14,2);
    v_final_price numeric(14,2);
    v_commission_rate numeric(7,4);
    v_gross_commission numeric(14,2);

    v_contract_date date;
    v_inspection_deadline date;
    v_financing_deadline date;
    v_expected_close_date date;
    v_actual_close_date date;

    v_activity_title text;

BEGIN

    IF v_actor IS NULL
        OR private.is_owner_administrator()
            IS DISTINCT FROM true
    THEN
        RAISE EXCEPTION 'Owner authorization required'
            USING ERRCODE = '42501';
    END IF;

    IF p_operation IS NULL OR p_operation NOT IN (
        'create',
        'edit',
        'set_status'
    ) THEN
        RAISE EXCEPTION 'Invalid transaction operation'
            USING ERRCODE = '22023';
    END IF;

    IF p_data IS NULL
        OR jsonb_typeof(p_data) <> 'object'
        OR octet_length(p_data::text) > 100000
    THEN
        RAISE EXCEPTION 'Invalid transaction data'
            USING ERRCODE = '22023';
    END IF;

    -- Resolve the parent opportunity.

    IF p_operation = 'create' THEN

        v_opportunity_id :=
            NULLIF(p_data->>'opportunity_id', '')::uuid;

    ELSE

        SELECT opportunity_id
        INTO v_opportunity_id
        FROM public.crm_transactions
        WHERE id = p_transaction_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Transaction not found'
                USING ERRCODE = 'P0002';
        END IF;

    END IF;

    SELECT pipeline_id
    INTO v_pipeline_id
    FROM public.crm_opportunities
    WHERE id = v_opportunity_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Opportunity not found'
            USING ERRCODE = 'P0002';
    END IF;

    -- Consistent parent-first locking.

    SELECT *
    INTO v_pipeline
    FROM public.crm_pipelines
    WHERE id = v_pipeline_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Pipeline not found';
    END IF;

    SELECT *
    INTO v_opportunity
    FROM public.crm_opportunities
    WHERE id = v_opportunity_id
      AND pipeline_id = v_pipeline_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Opportunity not found';
    END IF;

    -- Load existing transaction and check version.

    IF p_operation <> 'create' THEN

        SELECT *
        INTO v_transaction
        FROM public.crm_transactions
        WHERE id = p_transaction_id
          AND opportunity_id = v_opportunity_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Transaction not found';
        END IF;

        IF v_transaction.updated_at
            IS DISTINCT FROM p_expected_updated_at
        THEN
            RAISE EXCEPTION 'Transaction changed'
                USING ERRCODE = '40001';
        END IF;

        IF v_transaction.status IN ('closed', 'cancelled') THEN
            RAISE EXCEPTION
                'Completed transactions are read-only';
        END IF;

        v_id := v_transaction.id;
        v_before := to_jsonb(v_transaction);

        v_status := v_transaction.status;
        v_type := v_transaction.transaction_type;
        v_address := v_transaction.property_address;
        v_listing_id := v_transaction.listing_id;
        v_notes := v_transaction.notes;

        v_contract_price := v_transaction.contract_price;
        v_final_price := v_transaction.final_sale_price;
        v_commission_rate := v_transaction.commission_rate;

        v_contract_date := v_transaction.contract_date;
        v_inspection_deadline :=
            v_transaction.inspection_deadline;
        v_financing_deadline :=
            v_transaction.financing_deadline;
        v_expected_close_date :=
            v_transaction.expected_close_date;
        v_actual_close_date :=
            v_transaction.actual_close_date;

    END IF;

    -- =================================================
    -- CREATE OR EDIT
    -- =================================================

    IF p_operation IN ('create', 'edit') THEN

        IF p_operation = 'create' THEN

            IF NOT v_pipeline.active
                OR v_opportunity.status <> 'open'
            THEN
                RAISE EXCEPTION
                    'An open opportunity in an active pipeline is required';
            END IF;

            IF EXISTS (
                SELECT 1
                FROM public.crm_transactions
                WHERE opportunity_id = v_opportunity_id
            ) THEN
                RAISE EXCEPTION
                    'Opportunity already has a transaction'
                    USING ERRCODE = '23505';
            END IF;

            v_status := 'pending';

            v_type := COALESCE(
                NULLIF(p_data->>'transaction_type', ''),
                v_pipeline.pipeline_type
            );

            v_address := COALESCE(
                NULLIF(trim(p_data->>'property_address'), ''),
                v_opportunity.property_address
            );

            v_listing_id := v_opportunity.listing_id;
            v_expected_close_date :=
                v_opportunity.expected_close_date;

        END IF;

        IF p_data ? 'transaction_type' THEN
            v_type := p_data->>'transaction_type';
        END IF;

        IF p_data ? 'property_address' THEN
            v_address :=
                NULLIF(trim(p_data->>'property_address'), '');
        END IF;

        IF p_data ? 'listing_id' THEN
            v_listing_id :=
                NULLIF(trim(p_data->>'listing_id'), '');
        END IF;

        IF p_data ? 'notes' THEN
            v_notes :=
                NULLIF(trim(p_data->>'notes'), '');
        END IF;

        IF p_data ? 'contract_price' THEN
            v_contract_price :=
                NULLIF(p_data->>'contract_price', '')::numeric;
        END IF;

        IF p_data ? 'commission_rate' THEN
            v_commission_rate :=
                NULLIF(p_data->>'commission_rate', '')::numeric;
        END IF;

        IF p_data ? 'contract_date' THEN
            v_contract_date :=
                NULLIF(p_data->>'contract_date', '')::date;
        END IF;

        IF p_data ? 'inspection_deadline' THEN
            v_inspection_deadline :=
                NULLIF(p_data->>'inspection_deadline', '')::date;
        END IF;

        IF p_data ? 'financing_deadline' THEN
            v_financing_deadline :=
                NULLIF(p_data->>'financing_deadline', '')::date;
        END IF;

        IF p_data ? 'expected_close_date' THEN
            v_expected_close_date :=
                NULLIF(p_data->>'expected_close_date', '')::date;
        END IF;

        v_activity_title := CASE
            WHEN p_operation = 'create'
                THEN 'Transaction created'
            ELSE 'Transaction details updated'
        END;

    -- =================================================
    -- TRANSACTION STATUS TRANSITIONS
    -- =================================================

    ELSE

        v_status := p_data->>'status';

        v_reason :=
            NULLIF(trim(p_data->>'reason'), '');

        IF v_status IS NULL OR v_status NOT IN (
            'under_contract',
            'closed',
            'cancelled'
        ) THEN
            RAISE EXCEPTION 'Invalid transaction status';
        END IF;

        IF v_status = v_transaction.status THEN
            RETURN v_id;
        END IF;

        IF p_data->'confirmed'
            IS DISTINCT FROM 'true'::jsonb
        THEN
            RAISE EXCEPTION 'Status change requires confirmation';
        END IF;

        IF char_length(v_reason) > 5000 THEN
            RAISE EXCEPTION 'Reason is too long';
        END IF;

        IF v_status = 'under_contract' THEN

            IF v_transaction.status <> 'pending'
                OR v_opportunity.status <> 'open'
                OR NOT v_pipeline.active
            THEN
                RAISE EXCEPTION
                    'Invalid under-contract transition';
            END IF;

            IF v_contract_price IS NULL
                OR v_contract_price <= 0
                OR v_contract_date IS NULL
            THEN
                RAISE EXCEPTION
                    'Contract price and date are required';
            END IF;

            v_activity_title := 'Transaction under contract';

        ELSIF v_status = 'closed' THEN

            IF v_transaction.status <> 'under_contract' THEN
                RAISE EXCEPTION
                    'Transaction must be under contract first';
            END IF;

            IF v_opportunity.status <> 'won' THEN
                RAISE EXCEPTION
                    'Mark the opportunity won before closing';
            END IF;

            v_final_price :=
                NULLIF(p_data->>'final_sale_price', '')::numeric;

            v_actual_close_date :=
                NULLIF(p_data->>'actual_close_date', '')::date;

            IF v_final_price IS NULL
                OR v_final_price <= 0
                OR v_actual_close_date IS NULL
                OR NOT isfinite(v_actual_close_date)
                OR v_actual_close_date >
                    (now() AT TIME ZONE 'America/Denver')::date
            THEN
                RAISE EXCEPTION
                    'Valid final sale price and closing date required';
            END IF;

            v_activity_title := 'Transaction closed';

        ELSE

            IF v_opportunity.status = 'won' THEN
                RAISE EXCEPTION
                    'Won opportunities require reconciliation before cancellation';
            END IF;

            IF v_reason IS NULL THEN
                RAISE EXCEPTION
                    'Cancellation requires a reason';
            END IF;

            v_activity_title := 'Transaction cancelled';

        END IF;

    END IF;

    -- =================================================
    -- VALIDATION AND COMMISSION CALCULATION
    -- =================================================

    IF v_type IS NULL OR v_type NOT IN (
        'buyer', 'seller', 'other'
    ) THEN
        RAISE EXCEPTION 'Invalid transaction type';
    END IF;

    IF v_address IS NULL
        OR char_length(trim(v_address)) NOT BETWEEN 1 AND 500
    THEN
        RAISE EXCEPTION 'Valid property address required';
    END IF;

    IF v_contract_price IS NOT NULL AND (
        v_contract_price < 0
        OR v_contract_price::text IN (
            'NaN', 'Infinity', '-Infinity'
        )
    ) THEN
        RAISE EXCEPTION 'Invalid contract price';
    END IF;

    IF v_final_price IS NOT NULL AND (
        v_final_price < 0
        OR v_final_price::text IN (
            'NaN', 'Infinity', '-Infinity'
        )
    ) THEN
        RAISE EXCEPTION 'Invalid final sale price';
    END IF;

    IF v_commission_rate IS NOT NULL AND (
        v_commission_rate NOT BETWEEN 0 AND 100
        OR v_commission_rate::text IN (
            'NaN', 'Infinity', '-Infinity'
        )
    ) THEN
        RAISE EXCEPTION 'Invalid commission rate';
    END IF;

    v_gross_commission := round(
        CASE
            WHEN v_status = 'closed'
                THEN v_final_price
            ELSE v_contract_price
        END * v_commission_rate / 100,
        2
    );

    -- =================================================
    -- SAVE TRANSACTION
    -- =================================================

    IF p_operation = 'create' THEN

        INSERT INTO public.crm_transactions (
            opportunity_id,
            transaction_type,
            property_address,
            listing_id,
            status,
            contract_price,
            commission_rate,
            gross_commission,
            contract_date,
            inspection_deadline,
            financing_deadline,
            expected_close_date,
            notes,
            created_by
        )
        VALUES (
            v_opportunity_id,
            v_type,
            v_address,
            v_listing_id,
            v_status,
            v_contract_price,
            v_commission_rate,
            v_gross_commission,
            v_contract_date,
            v_inspection_deadline,
            v_financing_deadline,
            v_expected_close_date,
            v_notes,
            v_actor
        )
        RETURNING id INTO v_id;

    ELSE

        UPDATE public.crm_transactions
        SET
            transaction_type = v_type,
            property_address = v_address,
            listing_id = v_listing_id,
            status = v_status,
            contract_price = v_contract_price,
            final_sale_price = v_final_price,
            commission_rate = v_commission_rate,
            gross_commission = v_gross_commission,
            contract_date = v_contract_date,
            inspection_deadline = v_inspection_deadline,
            financing_deadline = v_financing_deadline,
            expected_close_date = v_expected_close_date,
            actual_close_date = v_actual_close_date,
            notes = v_notes
        WHERE id = v_id;

    END IF;

    SELECT to_jsonb(t)
    INTO v_after
    FROM public.crm_transactions t
    WHERE t.id = v_id;

    INSERT INTO public.crm_transaction_history (
        transaction_id,
        actor_id,
        action,
        previous_data,
        new_data,
        reason
    )
    VALUES (
        v_id,
        v_actor,
        p_operation,
        v_before,
        v_after,
        v_reason
    );

    INSERT INTO public.crm_activities (
        contact_id,
        lead_id,
        opportunity_id,
        activity_type,
        title,
        description,
        performed_by
    )
    VALUES (
        v_opportunity.contact_id,
        v_opportunity.lead_id,
        v_opportunity_id,
        'system',
        v_activity_title,
        v_reason,
        v_actor
    );

    RETURN v_id;

END;
$function$;

REVOKE ALL ON FUNCTION private.crm_manage_transaction(
    text, uuid, timestamptz, jsonb
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION private.crm_manage_transaction(
    text, uuid, timestamptz, jsonb
) TO authenticated;

-- =====================================================
-- PUBLIC RPC WRAPPER
-- =====================================================

CREATE FUNCTION public.crm_manage_transaction(
    p_operation text,
    p_transaction_id uuid DEFAULT NULL,
    p_expected_updated_at timestamptz DEFAULT NULL,
    p_data jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.crm_manage_transaction(
        p_operation,
        p_transaction_id,
        p_expected_updated_at,
        p_data
    );
$function$;

REVOKE ALL ON FUNCTION public.crm_manage_transaction(
    text, uuid, timestamptz, jsonb
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.crm_manage_transaction(
    text, uuid, timestamptz, jsonb
) TO authenticated;

COMMIT;