BEGIN;

CREATE FUNCTION private.crm_website_lead_sources(
    p_lead_ids uuid[]
)
RETURNS TABLE (
    lead_id uuid,
    form_type text,
    page_path text,
    page_title text,
    mapping_reference text,
    listing_title text,
    referrer_domain text,
    utm_source text,
    utm_medium text,
    utm_campaign text,
    utm_content text,
    utm_term text,
    submitted_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF auth.uid() IS NULL
       OR private.is_owner_administrator() IS NOT TRUE
       OR private.account_access_allowed() IS NOT TRUE
    THEN
        RAISE EXCEPTION 'Owner authorization required.'
            USING ERRCODE = '42501';
    END IF;

    IF p_lead_ids IS NULL
       OR cardinality(p_lead_ids) > 100
    THEN
        RAISE EXCEPTION 'Invalid lead selection.'
            USING ERRCODE = '22023';
    END IF;

    RETURN QUERY
    SELECT DISTINCT ON (s.lead_id)
        s.lead_id,
        s.form_type,
        NULLIF(s.payload #>> '{sourceTracking,pagePath}', ''),
        NULLIF(s.payload #>> '{sourceTracking,pageTitle}', ''),
        NULLIF(s.payload ->> 'mappingReference', ''),
        NULLIF(s.payload ->> 'listingTitle', ''),
        NULLIF(s.payload #>> '{sourceTracking,referrerDomain}', ''),
        NULLIF(s.payload #>> '{sourceTracking,utmSource}', ''),
        NULLIF(s.payload #>> '{sourceTracking,utmMedium}', ''),
        NULLIF(s.payload #>> '{sourceTracking,utmCampaign}', ''),
        NULLIF(s.payload #>> '{sourceTracking,utmContent}', ''),
        NULLIF(s.payload #>> '{sourceTracking,utmTerm}', ''),
        s.created_at
    FROM private.website_lead_submissions AS s
    WHERE s.lead_id = ANY(p_lead_ids)
    ORDER BY s.lead_id, s.created_at ASC, s.id ASC;
END;
$$;

REVOKE ALL ON FUNCTION
    private.crm_website_lead_sources(uuid[])
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.crm_website_lead_sources(uuid[])
TO authenticated;

CREATE FUNCTION public.crm_website_lead_sources(
    p_lead_ids uuid[]
)
RETURNS TABLE (
    lead_id uuid,
    form_type text,
    page_path text,
    page_title text,
    mapping_reference text,
    listing_title text,
    referrer_domain text,
    utm_source text,
    utm_medium text,
    utm_campaign text,
    utm_content text,
    utm_term text,
    submitted_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT *
    FROM private.crm_website_lead_sources(p_lead_ids);
$$;

REVOKE ALL ON FUNCTION
    public.crm_website_lead_sources(uuid[])
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    public.crm_website_lead_sources(uuid[])
TO authenticated;



CREATE TYPE public.crm_website_source_row AS (
    form_type text,
    page_path text
);

CREATE FUNCTION private.crm_website_source_for_lead(
    p_lead_id uuid
)
RETURNS SETOF public.crm_website_source_row
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF auth.uid() IS NULL
       OR private.is_owner_administrator() IS NOT TRUE
       OR private.account_access_allowed() IS NOT TRUE
    THEN
        RAISE EXCEPTION 'Owner authorization required.'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        s.form_type,
        NULLIF(s.payload #>> '{sourceTracking,pagePath}', '')
    FROM private.website_lead_submissions AS s
    WHERE s.lead_id = p_lead_id
    ORDER BY s.created_at ASC, s.id ASC
    LIMIT 1;
END;
$$;

REVOKE ALL ON FUNCTION
    private.crm_website_source_for_lead(uuid)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.crm_website_source_for_lead(uuid)
TO authenticated;

CREATE FUNCTION private.crm_website_source_analytics()
RETURNS TABLE (
    dimension text,
    source_value text,
    submission_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF auth.uid() IS NULL
       OR private.is_owner_administrator() IS NOT TRUE
       OR private.account_access_allowed() IS NOT TRUE
    THEN
        RAISE EXCEPTION 'Owner authorization required.'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    WITH original_sources AS (
        SELECT DISTINCT ON (s.lead_id)
            s.lead_id,
            s.form_type,
            NULLIF(
                s.payload #>> '{sourceTracking,pagePath}',
                ''
            ) AS page_path
        FROM private.website_lead_submissions AS s
        JOIN public.crm_leads AS l ON l.id = s.lead_id
        ORDER BY s.lead_id, s.created_at, s.id
    )
    SELECT
        'form'::text,
        s.form_type,
        count(*)
    FROM original_sources AS s
    GROUP BY s.form_type

    UNION ALL

    SELECT
        'page'::text,
        s.page_path,
        count(*)
    FROM original_sources AS s
    GROUP BY s.page_path;
END;
$$;

REVOKE ALL ON FUNCTION
    private.crm_website_source_analytics()
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.crm_website_source_analytics()
TO authenticated;

CREATE FUNCTION public.crm_website_source_analytics()
RETURNS TABLE (
    dimension text,
    source_value text,
    submission_count bigint
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT *
    FROM private.crm_website_source_analytics();
$$;

REVOKE ALL ON FUNCTION
    public.crm_website_source_analytics()
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    public.crm_website_source_analytics()
TO authenticated;

CREATE VIEW public.crm_website_source_lookup
WITH (security_invoker = true)
AS
SELECT
    l.id AS lead_id,
    NULL::text AS form_type,
    NULL::text AS page_path
FROM public.crm_leads AS l
WHERE false;

REVOKE ALL ON public.crm_website_source_lookup
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON public.crm_website_source_lookup
TO authenticated;

CREATE FUNCTION public.website_source(
    p_lead public.crm_leads
)
RETURNS SETOF public.crm_website_source_lookup
ROWS 1
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT
        p_lead.id,
        s.form_type,
        s.page_path
    FROM private.crm_website_source_for_lead(
        p_lead.id
    ) AS s;
$$;

REVOKE ALL ON FUNCTION
    public.website_source(public.crm_leads)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    public.website_source(public.crm_leads)
TO authenticated;

COMMIT;
