BEGIN;

-- Reject inconsistent existing records without modifying them.

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM public.crm_transactions t
        JOIN public.crm_opportunities o
          ON o.id = t.opportunity_id
        WHERE
            (t.status = 'pending' AND o.status <> 'open')
            OR
            (t.status = 'under_contract'
                AND o.status NOT IN ('open', 'won'))
            OR
            (t.status = 'closed' AND o.status <> 'won')
            OR
            (t.status = 'cancelled' AND o.status = 'won')
    ) THEN
        RAISE EXCEPTION
            'Existing CRM lifecycle conflicts require review';
    END IF;
END;
$$;

-- Protect opportunity transitions.

CREATE FUNCTION private.crm_guard_opportunity_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_transaction_status text;
BEGIN
    IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
        RETURN NEW;
    END IF;

    SELECT t.status
    INTO v_transaction_status
    FROM public.crm_transactions t
    WHERE t.opportunity_id = NEW.id;

    IF NOT FOUND THEN
        RETURN NEW;
    END IF;

    IF NEW.status = 'won'
       AND v_transaction_status NOT IN (
           'under_contract', 'closed'
       )
    THEN
        RAISE EXCEPTION
            'Transaction must be under contract before marking the opportunity won'
            USING ERRCODE = '23514';
    END IF;

    IF NEW.status = 'lost'
       AND v_transaction_status <> 'cancelled'
    THEN
        RAISE EXCEPTION
            'Cancel the associated transaction before marking the opportunity lost'
            USING ERRCODE = '23514';
    END IF;

    IF NEW.status <> 'won'
       AND v_transaction_status = 'closed'
    THEN
        RAISE EXCEPTION
            'Closed transactions require a won opportunity'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION
    private.crm_guard_opportunity_lifecycle()
FROM PUBLIC, anon, authenticated;

CREATE TRIGGER crm_guard_opportunity_lifecycle
BEFORE UPDATE OF status
ON public.crm_opportunities
FOR EACH ROW
EXECUTE FUNCTION
    private.crm_guard_opportunity_lifecycle();

-- Protect transaction transitions.

CREATE FUNCTION private.crm_guard_transaction_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_opportunity_status text;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF NEW.opportunity_id IS DISTINCT FROM OLD.opportunity_id THEN
            RAISE EXCEPTION
                'Transaction opportunity cannot be changed'
                USING ERRCODE = '23514';
        END IF;

        IF OLD.status IN ('closed', 'cancelled') THEN
            RAISE EXCEPTION
                'Finalized transactions are immutable'
                USING ERRCODE = '23514';
        END IF;
    END IF;

    SELECT o.status
    INTO v_opportunity_status
    FROM public.crm_opportunities o
    WHERE o.id = NEW.opportunity_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Associated opportunity not found'
            USING ERRCODE = '23503';
    END IF;

    IF NEW.status = 'pending'
       AND v_opportunity_status <> 'open'
    THEN
        RAISE EXCEPTION
            'Pending transactions require an open opportunity'
            USING ERRCODE = '23514';
    END IF;

    IF NEW.status = 'under_contract'
       AND v_opportunity_status NOT IN ('open', 'won')
    THEN
        RAISE EXCEPTION
            'Invalid opportunity status for active contract'
            USING ERRCODE = '23514';
    END IF;

    IF NEW.status = 'closed'
       AND v_opportunity_status <> 'won'
    THEN
        RAISE EXCEPTION
            'Mark the opportunity won before closing the transaction'
            USING ERRCODE = '23514';
    END IF;

    IF NEW.status = 'cancelled'
       AND v_opportunity_status = 'won'
    THEN
        RAISE EXCEPTION
            'A won opportunity cannot have a cancelled transaction'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION
    private.crm_guard_transaction_lifecycle()
FROM PUBLIC, anon, authenticated;

CREATE TRIGGER crm_guard_transaction_lifecycle
BEFORE INSERT OR UPDATE
ON public.crm_transactions
FOR EACH ROW
EXECUTE FUNCTION
    private.crm_guard_transaction_lifecycle();

COMMIT;