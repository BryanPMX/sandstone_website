BEGIN;

CREATE TABLE public.showing_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id uuid NOT NULL DEFAULT auth.uid()
        REFERENCES auth.users(id) ON DELETE CASCADE,

    listing_id text NOT NULL,
    spark_id text,
    listing_source text,

    requested_at timestamptz NOT NULL,
    confirmed_at timestamptz,

    client_notes text,

    status text NOT NULL DEFAULT 'pending',

    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT showing_requests_listing_id_check
        CHECK (
            char_length(listing_id) BETWEEN 1 AND 200
            AND listing_id = trim(listing_id)
            AND listing_id !~* '^demo-'
        ),

    CONSTRAINT showing_requests_spark_id_check
        CHECK (
            spark_id IS NULL
            OR char_length(spark_id) BETWEEN 1 AND 200
        ),

    CONSTRAINT showing_requests_source_check
        CHECK (
            listing_source IS NULL
            OR listing_source IN ('active', 'my', 'rental')
        ),

    CONSTRAINT showing_requests_notes_check
        CHECK (
            client_notes IS NULL
            OR char_length(client_notes) <= 1000
        ),

    CONSTRAINT showing_requests_status_check
        CHECK (
            status IN (
                'pending',
                'confirmed',
                'declined',
                'cancelled',
                'completed'
            )
        ),

    CONSTRAINT showing_requests_confirmed_time_check
        CHECK (
            status NOT IN ('confirmed', 'completed')
            OR confirmed_at IS NOT NULL
        ),

    CONSTRAINT showing_requests_requested_time_check
        CHECK (
            requested_at > created_at
            AND requested_at <= created_at + interval '90 days'
        )
);

ALTER TABLE public.showing_requests
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.showing_requests
    FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT
    ON TABLE public.showing_requests
    TO authenticated;

GRANT INSERT (
    listing_id,
    spark_id,
    listing_source,
    requested_at,
    client_notes
)
    ON TABLE public.showing_requests
    TO authenticated;

GRANT UPDATE (status)
    ON TABLE public.showing_requests
    TO authenticated;

CREATE POLICY "Clients can view own showing requests"
    ON public.showing_requests
    FOR SELECT
    TO authenticated
    USING (
        (SELECT auth.uid()) = user_id
        AND (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
    );

CREATE POLICY "Clients can create own showing requests"
    ON public.showing_requests
    FOR INSERT
    TO authenticated
    WITH CHECK (
        (SELECT auth.uid()) = user_id
        AND (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
        AND status = 'pending'
        AND confirmed_at IS NULL
        AND requested_at > now()
    );

CREATE POLICY "Clients can cancel own pending requests"
    ON public.showing_requests
    FOR UPDATE
    TO authenticated
    USING (
        (SELECT auth.uid()) = user_id
        AND (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
        AND status = 'pending'
    )
    WITH CHECK (
        (SELECT auth.uid()) = user_id
        AND (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
        AND status = 'cancelled'
    );

CREATE INDEX showing_requests_user_status_idx
    ON public.showing_requests (
        user_id,
        status,
        requested_at
    );

CREATE INDEX showing_requests_listing_idx
    ON public.showing_requests (listing_id);

CREATE UNIQUE INDEX showing_requests_unique_active_listing
    ON public.showing_requests (user_id, listing_id)
    WHERE status IN ('pending', 'confirmed');

CREATE FUNCTION public.set_showing_request_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.set_showing_request_updated_at()
    FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER showing_requests_updated_at
    BEFORE UPDATE ON public.showing_requests
    FOR EACH ROW
    EXECUTE FUNCTION public.set_showing_request_updated_at();

COMMIT;