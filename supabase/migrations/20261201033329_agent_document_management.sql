BEGIN;

GRANT UPDATE (title, description, category, status)
ON public.client_documents
TO authenticated;

CREATE POLICY "Agents manage assigned client document details"
ON public.client_documents
FOR UPDATE TO authenticated
USING (
    private.agent_can_access_client(user_id)
)
WITH CHECK (
    private.agent_can_access_client(user_id)
);

CREATE POLICY "Agents read assigned client document files"
ON storage.objects
FOR SELECT TO authenticated
USING (
    bucket_id = 'client-documents'
    AND EXISTS (
        SELECT 1
        FROM public.client_documents d
        WHERE d.storage_path = objects.name
          AND private.agent_can_access_client(d.user_id)
    )
);

CREATE TABLE public.agent_document_uploads (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id uuid NOT NULL REFERENCES auth.users(id),
    agent_id uuid NOT NULL DEFAULT auth.uid()
        REFERENCES auth.users(id),
    title text NOT NULL
        CHECK (char_length(trim(title)) BETWEEN 1 AND 200),
    description text
        CHECK (char_length(description) <= 2000),
    category text NOT NULL CHECK (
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
    file_name text NOT NULL CHECK (
        char_length(file_name) BETWEEN 5 AND 255
        AND lower(right(file_name, 4)) = '.pdf'
        AND file_name !~ '[[:cntrl:]/\\]'
    ),
    file_size bigint NOT NULL
        CHECK (file_size BETWEEN 5 AND 26214400),
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL
        DEFAULT (now() + interval '30 minutes'),
    finalized_at timestamptz
);

ALTER TABLE public.agent_document_uploads
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.agent_document_uploads
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.agent_document_uploads
TO authenticated;

GRANT INSERT (
    client_id, title, description,
    category, file_name, file_size
)
ON public.agent_document_uploads
TO authenticated;

GRANT SELECT, UPDATE
ON public.agent_document_uploads
TO service_role;

CREATE POLICY "Agents view own authorized uploads"
ON public.agent_document_uploads
FOR SELECT TO authenticated
USING (
    agent_id = (SELECT auth.uid())
    AND private.agent_can_access_client(client_id)
);

CREATE POLICY "Agents prepare assigned client uploads"
ON public.agent_document_uploads
FOR INSERT TO authenticated
WITH CHECK (
    agent_id = (SELECT auth.uid())
    AND private.agent_can_access_client(client_id)
    AND finalized_at IS NULL
);

CREATE POLICY "Agents upload authorized client PDFs"
ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'client-documents'
    AND EXISTS (
        SELECT 1
        FROM public.agent_document_uploads u
        WHERE u.agent_id = (SELECT auth.uid())
          AND private.agent_can_access_client(u.client_id)
          AND u.finalized_at IS NULL
          AND u.expires_at > now()
          AND objects.name =
              u.client_id::text || '/' || u.id::text || '.pdf'
    )
);

CREATE INDEX agent_document_uploads_agent_idx
ON public.agent_document_uploads(agent_id, created_at DESC);

GRANT INSERT ON public.client_documents TO service_role;

COMMIT;