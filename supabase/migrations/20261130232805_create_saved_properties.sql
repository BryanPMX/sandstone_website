BEGIN;

CREATE TABLE public.saved_properties (
    user_id uuid NOT NULL
        DEFAULT auth.uid()
        REFERENCES auth.users(id) ON DELETE CASCADE,

    listing_id text NOT NULL,

    spark_id text,

    listing_source text,

    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT saved_properties_pkey
        PRIMARY KEY (user_id, listing_id),

    CONSTRAINT saved_properties_listing_id_check
        CHECK (
            char_length(listing_id) BETWEEN 1 AND 200
            AND listing_id = trim(listing_id)
            AND listing_id !~* '^demo-'
        ),

    CONSTRAINT saved_properties_spark_id_check
        CHECK (
            spark_id IS NULL
            OR char_length(spark_id) BETWEEN 1 AND 200
        ),

    CONSTRAINT saved_properties_source_check
        CHECK (
            listing_source IS NULL
            OR listing_source IN ('active', 'my', 'rental')
        )
);

ALTER TABLE public.saved_properties
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.saved_properties
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, DELETE
ON TABLE public.saved_properties
TO authenticated;

GRANT INSERT (listing_id, spark_id, listing_source)
ON TABLE public.saved_properties
TO authenticated;

CREATE POLICY "Clients can view own saved properties"
ON public.saved_properties
FOR SELECT TO authenticated
USING (
    (SELECT auth.uid()) = user_id
    AND (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
);

CREATE POLICY "Clients can save own properties"
ON public.saved_properties
FOR INSERT TO authenticated
WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
);

CREATE POLICY "Clients can remove own saved properties"
ON public.saved_properties
FOR DELETE TO authenticated
USING (
    (SELECT auth.uid()) = user_id
    AND (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
);

CREATE INDEX saved_properties_user_created_idx
ON public.saved_properties (user_id, created_at DESC);

COMMIT;