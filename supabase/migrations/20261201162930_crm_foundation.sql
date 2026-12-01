BEGIN;

-- =====================================================
-- CRM CONTACTS
-- =====================================================

CREATE TABLE public.crm_contacts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    client_user_id uuid UNIQUE REFERENCES public.profiles(id)
        ON DELETE SET NULL,
    assigned_agent_id uuid REFERENCES auth.users(id)
        ON DELETE SET NULL,
    first_name text NOT NULL DEFAULT '',
    last_name text NOT NULL DEFAULT '',
    email text,
    phone text,
    company text,
    contact_type text NOT NULL DEFAULT 'prospect'
        CHECK (contact_type IN (
            'prospect', 'buyer', 'seller',
            'buyer_seller', 'past_client', 'other'
        )),
    status text NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'inactive', 'archived')),
    source text NOT NULL DEFAULT 'manual',
    notes text,
    created_by uuid REFERENCES auth.users(id)
        ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    archived_at timestamptz
);

CREATE INDEX crm_contacts_agent_idx
    ON public.crm_contacts(assigned_agent_id);

CREATE INDEX crm_contacts_status_idx
    ON public.crm_contacts(status);

CREATE INDEX crm_contacts_email_idx
    ON public.crm_contacts(lower(email));

CREATE INDEX crm_contacts_name_idx
    ON public.crm_contacts(last_name, first_name);

-- =====================================================
-- CRM LEADS
-- =====================================================

CREATE TABLE public.crm_leads (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    contact_id uuid NOT NULL REFERENCES public.crm_contacts(id)
        ON DELETE RESTRICT,
    title text NOT NULL CHECK (length(trim(title)) > 0),
    source text NOT NULL DEFAULT 'manual',
    interest text NOT NULL DEFAULT 'unknown'
        CHECK (interest IN (
            'buying', 'selling', 'both',
            'investing', 'unknown'
        )),
    status text NOT NULL DEFAULT 'new'
        CHECK (status IN (
            'new', 'contacted', 'qualified',
            'unqualified', 'converted', 'lost'
        )),
    priority text NOT NULL DEFAULT 'normal'
        CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
    estimated_budget numeric(14,2)
        CHECK (estimated_budget >= 0),
    next_follow_up_at timestamptz,
    last_contacted_at timestamptz,
    notes text,
    created_by uuid REFERENCES auth.users(id)
        ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX crm_leads_contact_idx
    ON public.crm_leads(contact_id);

CREATE INDEX crm_leads_status_idx
    ON public.crm_leads(status);

CREATE INDEX crm_leads_follow_up_idx
    ON public.crm_leads(next_follow_up_at);

-- =====================================================
-- CONFIGURABLE PIPELINES
-- =====================================================

CREATE TABLE public.crm_pipelines (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug text NOT NULL UNIQUE,
    name text NOT NULL,
    description text,
    pipeline_type text NOT NULL
        CHECK (pipeline_type IN (
            'buyer', 'seller', 'other'
        )),
    active boolean NOT NULL DEFAULT true,
    sort_order integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.crm_pipeline_stages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    pipeline_id uuid NOT NULL REFERENCES public.crm_pipelines(id)
        ON DELETE RESTRICT,
    slug text NOT NULL,
    name text NOT NULL,
    sort_order integer NOT NULL CHECK (sort_order >= 0),
    probability integer NOT NULL DEFAULT 0
        CHECK (probability BETWEEN 0 AND 100),
    color text NOT NULL DEFAULT '#253471',
    stage_type text NOT NULL DEFAULT 'open'
        CHECK (stage_type IN ('open', 'won', 'lost')),
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (pipeline_id, slug),
    UNIQUE (pipeline_id, sort_order),
    UNIQUE (pipeline_id, id)
);

CREATE INDEX crm_pipeline_stages_pipeline_idx
    ON public.crm_pipeline_stages(pipeline_id);

-- =====================================================
-- OPPORTUNITIES
-- =====================================================

CREATE TABLE public.crm_opportunities (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    contact_id uuid NOT NULL REFERENCES public.crm_contacts(id)
        ON DELETE RESTRICT,
    lead_id uuid REFERENCES public.crm_leads(id)
        ON DELETE RESTRICT,
    pipeline_id uuid NOT NULL REFERENCES public.crm_pipelines(id)
        ON DELETE RESTRICT,
    stage_id uuid NOT NULL,
    title text NOT NULL CHECK (length(trim(title)) > 0),
    estimated_value numeric(14,2)
        CHECK (estimated_value >= 0),
    estimated_commission numeric(14,2)
        CHECK (estimated_commission >= 0),
    expected_close_date date,
    property_address text,
    listing_id text,
    status text NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'won', 'lost')),
    lost_reason text,
    notes text,
    closed_at timestamptz,
    created_by uuid REFERENCES auth.users(id)
        ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    FOREIGN KEY (pipeline_id, stage_id)
        REFERENCES public.crm_pipeline_stages(pipeline_id, id)
        ON DELETE RESTRICT
);

CREATE INDEX crm_opportunities_contact_idx
    ON public.crm_opportunities(contact_id);

CREATE INDEX crm_opportunities_lead_idx
    ON public.crm_opportunities(lead_id);

CREATE INDEX crm_opportunities_pipeline_idx
    ON public.crm_opportunities(pipeline_id, stage_id);

CREATE INDEX crm_opportunities_status_idx
    ON public.crm_opportunities(status);

CREATE INDEX crm_opportunities_close_idx
    ON public.crm_opportunities(expected_close_date);

-- =====================================================
-- OPPORTUNITY MOVEMENT HISTORY
-- =====================================================

CREATE TABLE public.crm_opportunity_history (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    opportunity_id uuid NOT NULL
        REFERENCES public.crm_opportunities(id)
        ON DELETE RESTRICT,
    previous_stage_id uuid
        REFERENCES public.crm_pipeline_stages(id)
        ON DELETE RESTRICT,
    new_stage_id uuid NOT NULL
        REFERENCES public.crm_pipeline_stages(id)
        ON DELETE RESTRICT,
    previous_status text,
    new_status text NOT NULL,
    changed_by uuid REFERENCES auth.users(id)
        ON DELETE SET NULL,
    reason text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX crm_opportunity_history_idx
    ON public.crm_opportunity_history(
        opportunity_id, created_at DESC
    );

-- =====================================================
-- REAL ESTATE TRANSACTIONS
-- =====================================================

CREATE TABLE public.crm_transactions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    opportunity_id uuid NOT NULL UNIQUE
        REFERENCES public.crm_opportunities(id)
        ON DELETE RESTRICT,
    transaction_type text NOT NULL
        CHECK (transaction_type IN ('buyer', 'seller', 'other')),
    property_address text NOT NULL,
    listing_id text,
    status text NOT NULL DEFAULT 'pending'
        CHECK (status IN (
            'pending', 'under_contract', 'closed', 'cancelled'
        )),
    contract_price numeric(14,2)
        CHECK (contract_price >= 0),
    final_sale_price numeric(14,2)
        CHECK (final_sale_price >= 0),
    commission_rate numeric(7,4)
        CHECK (commission_rate BETWEEN 0 AND 100),
    gross_commission numeric(14,2)
        CHECK (gross_commission >= 0),
    contract_date date,
    inspection_deadline date,
    financing_deadline date,
    expected_close_date date,
    actual_close_date date,
    notes text,
    created_by uuid REFERENCES auth.users(id)
        ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX crm_transactions_status_idx
    ON public.crm_transactions(status);

CREATE INDEX crm_transactions_close_idx
    ON public.crm_transactions(expected_close_date);

-- =====================================================
-- CRM ACTIVITY TIMELINE
-- =====================================================

CREATE TABLE public.crm_activities (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    contact_id uuid NOT NULL
        REFERENCES public.crm_contacts(id)
        ON DELETE RESTRICT,
    lead_id uuid REFERENCES public.crm_leads(id)
        ON DELETE RESTRICT,
    opportunity_id uuid REFERENCES public.crm_opportunities(id)
        ON DELETE RESTRICT,
    activity_type text NOT NULL
        CHECK (activity_type IN (
            'note', 'call', 'email', 'sms',
            'meeting', 'task', 'showing',
            'status_change', 'assignment',
            'pipeline_change', 'system'
        )),
    title text NOT NULL,
    description text,
    performed_by uuid REFERENCES auth.users(id)
        ON DELETE SET NULL,
    occurred_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX crm_activities_contact_idx
    ON public.crm_activities(contact_id, occurred_at DESC);

CREATE INDEX crm_activities_opportunity_idx
    ON public.crm_activities(opportunity_id);

CREATE INDEX crm_activities_lead_idx
    ON public.crm_activities(lead_id);

-- =====================================================
-- CONTACT TAGS
-- =====================================================

CREATE TABLE public.crm_tags (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (length(trim(name)) > 0),
    color text NOT NULL DEFAULT '#253471',
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX crm_tags_name_unique_idx
    ON public.crm_tags(lower(trim(name)));

CREATE TABLE public.crm_contact_tags (
    contact_id uuid NOT NULL
        REFERENCES public.crm_contacts(id)
        ON DELETE RESTRICT,
    tag_id uuid NOT NULL
        REFERENCES public.crm_tags(id)
        ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (contact_id, tag_id)
);

CREATE INDEX crm_contact_tags_tag_idx
    ON public.crm_contact_tags(tag_id);

-- =====================================================
-- AUTOMATIC UPDATED_AT TIMESTAMPS
-- =====================================================

CREATE FUNCTION private.crm_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at := pg_catalog.clock_timestamp();
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.crm_set_updated_at()
FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
    v_table text;
BEGIN
    FOREACH v_table IN ARRAY ARRAY[
        'crm_contacts',
        'crm_leads',
        'crm_pipelines',
        'crm_pipeline_stages',
        'crm_opportunities',
        'crm_transactions'
    ]
    LOOP
        EXECUTE format(
            'CREATE TRIGGER crm_updated_at
             BEFORE UPDATE ON public.%I
             FOR EACH ROW
             EXECUTE FUNCTION private.crm_set_updated_at()',
            v_table
        );
    END LOOP;
END;
$$;

-- =====================================================
-- SEED DEFAULT PIPELINES
-- =====================================================

INSERT INTO public.crm_pipelines (
    slug, name, description, pipeline_type, sort_order
)
VALUES
    (
        'buyer',
        'Buyer Pipeline',
        'Residential buyer sales workflow',
        'buyer',
        1
    ),
    (
        'seller',
        'Seller Pipeline',
        'Residential seller sales workflow',
        'seller',
        2
    );

INSERT INTO public.crm_pipeline_stages (
    pipeline_id, slug, name,
    sort_order, probability, color, stage_type
)
SELECT
    p.id,
    s.slug,
    s.name,
    s.sort_order,
    s.probability,
    s.color,
    s.stage_type
FROM public.crm_pipelines p
CROSS JOIN (
    VALUES
        ('new-lead', 'New Lead', 1, 5, '#64748b', 'open'),
        ('contacted', 'Contacted', 2, 10, '#64748b', 'open'),
        ('consultation', 'Consultation', 3, 20, '#253471', 'open'),
        ('pre-approved', 'Pre-Approved', 4, 35, '#253471', 'open'),
        ('property-search', 'Property Search', 5, 50, '#8b7355', 'open'),
        ('offer-submitted', 'Offer Submitted', 6, 70, '#b79678', 'open'),
        ('under-contract', 'Under Contract', 7, 90, '#b79678', 'open'),
        ('closed', 'Closed', 8, 100, '#15803d', 'won'),
        ('lost', 'Lost', 9, 0, '#b91c1c', 'lost')
) AS s(slug, name, sort_order, probability, color, stage_type)
WHERE p.slug = 'buyer';

INSERT INTO public.crm_pipeline_stages (
    pipeline_id, slug, name,
    sort_order, probability, color, stage_type
)
SELECT
    p.id,
    s.slug,
    s.name,
    s.sort_order,
    s.probability,
    s.color,
    s.stage_type
FROM public.crm_pipelines p
CROSS JOIN (
    VALUES
        ('new-lead', 'New Lead', 1, 5, '#64748b', 'open'),
        ('contacted', 'Contacted', 2, 10, '#64748b', 'open'),
        ('listing-consultation', 'Listing Consultation', 3, 20, '#253471', 'open'),
        ('listing-agreement', 'Listing Agreement', 4, 35, '#253471', 'open'),
        ('property-listed', 'Property Listed', 5, 50, '#8b7355', 'open'),
        ('offer-received', 'Offer Received', 6, 70, '#b79678', 'open'),
        ('under-contract', 'Under Contract', 7, 90, '#b79678', 'open'),
        ('closed', 'Closed', 8, 100, '#15803d', 'won'),
        ('lost', 'Lost', 9, 0, '#b91c1c', 'lost')
) AS s(slug, name, sort_order, probability, color, stage_type)
WHERE p.slug = 'seller';

-- =====================================================
-- DEFAULT CONTACT TAGS
-- =====================================================

INSERT INTO public.crm_tags(name, color)
VALUES
    ('Buyer', '#253471'),
    ('Seller', '#8b7355'),
    ('Investor', '#b79678'),
    ('First-Time Buyer', '#2563eb'),
    ('Past Client', '#15803d'),
    ('Referral', '#7c3aed'),
    ('Hot Lead', '#b91c1c'),
    ('Needs Follow-Up', '#d97706');

-- =====================================================
-- ROW-LEVEL SECURITY
-- =====================================================

DO $$
DECLARE
    v_table text;
BEGIN
    FOREACH v_table IN ARRAY ARRAY[
        'crm_contacts',
        'crm_leads',
        'crm_pipelines',
        'crm_pipeline_stages',
        'crm_opportunities',
        'crm_opportunity_history',
        'crm_transactions',
        'crm_activities',
        'crm_tags',
        'crm_contact_tags'
    ]
    LOOP
        EXECUTE format(
            'ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',
            v_table
        );

        EXECUTE format(
            'REVOKE ALL ON TABLE public.%I
             FROM PUBLIC, anon, authenticated',
            v_table
        );

        EXECUTE format(
            'GRANT SELECT ON TABLE public.%I TO authenticated',
            v_table
        );

        EXECUTE format(
            'CREATE POLICY crm_owner_read
             ON public.%I
             FOR SELECT TO authenticated
             USING (
                 (SELECT private.is_owner_administrator())
             )',
            v_table
        );
    END LOOP;
END;
$$;

-- Writes will be introduced through restricted,
-- audited RPC functions in subsequent CRM migrations.
-- No authenticated INSERT, UPDATE or DELETE grants yet.

COMMIT;