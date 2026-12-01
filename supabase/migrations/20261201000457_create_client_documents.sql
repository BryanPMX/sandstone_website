BEGIN;

CREATE TABLE public.client_documents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id uuid NOT NULL
        REFERENCES auth.users(id) ON DELETE CASCADE,

    title text NOT NULL,

    description text,

    category text NOT NULL DEFAULT 'other',

    storage_path text NOT NULL UNIQUE,

    file_name text NOT NULL,

    file_size bigint NOT NULL,

    mime_type text NOT NULL DEFAULT 'application/pdf',

    status text NOT NULL DEFAULT 'available',

    created_at timestamptz NOT NULL DEFAULT now(),

    updated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT client_documents_title_check
        CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),

    CONSTRAINT client_documents_description_check
        CHECK (
            description IS NULL
            OR char_length(description) <= 2000
        ),

    CONSTRAINT client_documents_category_check
        CHECK (
            category IN (
                'purchase_agreement',
                'listing_agreement',
                'disclosure',
                'inspection',
                'financing',
                'closing',
                'other'
            )
        ),

    CONSTRAINT client_documents_status_check
        CHECK (
            status IN (
                'available',
                'needs_review',
                'completed'
            )
        ),

    CONSTRAINT client_documents_file_size_check
        CHECK (
            file_size BETWEEN 1 AND 26214400
        ),

    CONSTRAINT client_documents_mime_type_check
        CHECK (mime_type = 'application/pdf'),

    CONSTRAINT client_documents_file_name_check
        CHECK (
            char_length(btrim(file_name)) BETWEEN 5 AND 255
            AND lower(right(file_name, 4)) = '.pdf'
            AND file_name !~ '[[:cntrl:]/\\]'
        ),

    CONSTRAINT client_documents_storage_path_check
        CHECK (
            storage_path =
                user_id::text || '/' || id::text || '.pdf'
        )
);

ALTER TABLE public.client_documents
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.client_documents
    FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE public.client_documents
    TO authenticated;

CREATE POLICY "Clients can view own documents"
    ON public.client_documents
    FOR SELECT
    TO authenticated
    USING (
        (SELECT auth.uid()) = user_id
        AND
        (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
    );

CREATE INDEX client_documents_user_created_idx
    ON public.client_documents (
        user_id,
        created_at DESC
    );

CREATE INDEX client_documents_user_status_idx
    ON public.client_documents (
        user_id,
        status
    );

CREATE FUNCTION public.set_client_document_updated_at()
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

REVOKE ALL ON FUNCTION
    public.set_client_document_updated_at()
    FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER client_document_updated_at
    BEFORE UPDATE ON public.client_documents
    FOR EACH ROW
    EXECUTE FUNCTION
        public.set_client_document_updated_at();

INSERT INTO storage.buckets (
    id,
    name,
    public,
    file_size_limit,
    allowed_mime_types
)
VALUES (
    'client-documents',
    'client-documents',
    false,
    26214400,
    ARRAY['application/pdf']::text[]
);

CREATE POLICY "Clients can read own document files"
    ON storage.objects
    FOR SELECT
    TO authenticated
    USING (
        bucket_id = 'client-documents'
        AND
        (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
        AND EXISTS (
            SELECT 1
            FROM public.client_documents AS document
            WHERE document.storage_path = storage.objects.name
            AND document.user_id = (SELECT auth.uid())
        )
    );

COMMIT;