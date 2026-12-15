BEGIN;

CREATE FUNCTION public.portal_notification_email_recipient(
    p_delivery_id uuid,
    p_lock_token uuid
)
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT lower(btrim(u.email))
    FROM public.portal_notification_deliveries d
    JOIN auth.users u
      ON u.id = d.recipient_user_id
    JOIN public.user_roles r
      ON r.user_id = u.id
    WHERE d.id = p_delivery_id
      AND d.lock_token = p_lock_token
      AND d.status = 'processing'
      AND d.channel = 'email'
      AND d.expires_at > now()
      AND d.locked_at > now() - interval '5 minutes'
      AND u.email_confirmed_at IS NOT NULL
      AND nullif(btrim(u.email), '') IS NOT NULL
      AND NOT coalesce(u.is_anonymous, false)
      AND (u.banned_until IS NULL OR u.banned_until <= now())
      AND NOT EXISTS (
          SELECT 1
          FROM public.client_account_suspensions s
          WHERE s.user_id = u.id
      )
      AND NOT EXISTS (
          SELECT 1
          FROM public.communication_suppressions s
          WHERE s.channel = 'email'
            AND lower(s.destination) = lower(btrim(u.email))
            AND s.scope = 'all'
            AND s.active
      )
      AND (
          (
              d.recipient_role = 'client'
              AND r.role = 'client'
              AND EXISTS (
                  SELECT 1
                  FROM public.client_notifications n
                  JOIN public.client_preferences p
                    ON p.user_id = n.user_id
                  WHERE n.id = d.notification_id
                    AND n.user_id = u.id
                    AND p.email_updates
                    AND CASE n.category
                        WHEN 'message'
                            THEN p.message_notifications
                        WHEN 'showing'
                            THEN p.showing_notifications
                        WHEN 'document'
                            THEN p.document_notifications
                        WHEN 'journey'
                            THEN p.journey_notifications
                        ELSE true
                    END
              )
          )
          OR
          (
              d.recipient_role = 'agent'
              AND r.role = 'agent'
              AND EXISTS (
                  SELECT 1
                  FROM public.agent_accounts a
                  JOIN public.agent_notifications n
                    ON n.agent_id = a.user_id
                  WHERE a.user_id = u.id
                    AND a.active
                    AND a.removed_at IS NULL
                    AND NOT a.must_change_password
                    AND n.id = d.notification_id
                    AND (
                        n.client_id IS NULL
                        OR EXISTS (
                            SELECT 1
                            FROM public.client_agent_assignments ca
                            WHERE ca.user_id = n.client_id
                              AND ca.agent_slug = a.agent_slug
                        )
                    )
              )
          )
      );
$$;

CREATE FUNCTION public.portal_notification_claim_email()
RETURNS TABLE (
    delivery_id uuid,
    claim_token uuid,
    recipient_role text,
    category text,
    attempt_number integer
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
    -- Never automatically resend abandoned processing jobs.
    UPDATE public.portal_notification_deliveries d
    SET status = 'uncertain',
        error_code = 'worker_interrupted',
        lock_token = NULL,
        locked_at = NULL,
        updated_at = now()
    WHERE d.channel = 'email'
      AND d.status = 'processing'
      AND d.locked_at < now() - interval '5 minutes';

    UPDATE public.portal_notification_deliveries d
    SET status = 'expired',
        updated_at = now()
    WHERE d.channel = 'email'
      AND d.status = 'pending'
      AND d.expires_at <= now();

    RETURN QUERY
    WITH candidate AS (
        SELECT d.id
        FROM public.portal_notification_deliveries d
        WHERE d.channel = 'email'
          AND d.status = 'pending'
          AND d.next_attempt_at <= now()
          AND d.expires_at > now()
          AND d.attempt_count < 5
        ORDER BY d.created_at, d.id
        FOR UPDATE SKIP LOCKED
        LIMIT 1
    )
    UPDATE public.portal_notification_deliveries d
    SET status = 'processing',
        lock_token = gen_random_uuid(),
        locked_at = now(),
        attempt_count = d.attempt_count + 1,
        updated_at = now()
    FROM candidate c
    WHERE d.id = c.id
    RETURNING
        d.id,
        d.lock_token,
        d.recipient_role,
        d.category,
        d.attempt_count;
END;
$$;

CREATE FUNCTION public.portal_notification_finish_email(
    p_delivery_id uuid,
    p_lock_token uuid,
    p_result text,
    p_provider_message_id text,
    p_error_code text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_count integer;
BEGIN
    IF p_result NOT IN (
        'accepted', 'retry', 'failed',
        'uncertain', 'blocked'
    ) THEN
        RAISE EXCEPTION 'Invalid delivery result';
    END IF;

    IF p_result = 'accepted'
       AND nullif(btrim(p_provider_message_id), '') IS NULL THEN
        RAISE EXCEPTION 'Provider message ID required';
    END IF;

    UPDATE public.portal_notification_deliveries d
    SET status = CASE
            WHEN p_result = 'retry'
                AND d.attempt_count < 5
                AND d.expires_at > now()
                THEN 'pending'
            WHEN p_result = 'retry'
                THEN 'failed'
            ELSE p_result
        END,
        provider_message_id = CASE
            WHEN p_result = 'accepted'
                THEN p_provider_message_id
            ELSE d.provider_message_id
        END,
        error_code = left(p_error_code, 100),
        next_attempt_at =
            now() + make_interval(
                mins => d.attempt_count * 5
            ),
        lock_token = NULL,
        locked_at = NULL,
        updated_at = now()
    WHERE d.id = p_delivery_id
      AND d.lock_token = p_lock_token
      AND d.status = 'processing'
      AND d.channel = 'email';

    GET DIAGNOSTICS v_count = ROW_COUNT;
    RETURN v_count = 1;
END;
$$;

REVOKE ALL ON FUNCTION
    public.portal_notification_email_recipient(uuid, uuid)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.portal_notification_claim_email()
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.portal_notification_finish_email(
        uuid, uuid, text, text, text
    )
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    public.portal_notification_email_recipient(uuid, uuid)
TO service_role;

GRANT EXECUTE ON FUNCTION
    public.portal_notification_claim_email()
TO service_role;

GRANT EXECUTE ON FUNCTION
    public.portal_notification_finish_email(
        uuid, uuid, text, text, text
    )
TO service_role;

COMMIT;