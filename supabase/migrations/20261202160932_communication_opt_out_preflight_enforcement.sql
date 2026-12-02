BEGIN;

CREATE OR REPLACE FUNCTION private.communication_preflight(
    p_queue_id uuid,
    p_lock_token uuid
)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path TO ''
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.communication_queue q
        JOIN public.communication_records r
          ON r.id = q.communication_id
        JOIN public.communication_channels c
          ON c.channel = r.channel
        WHERE q.id = p_queue_id
          AND q.lock_token = p_lock_token
          AND q.status = 'processing'
          AND q.locked_at > now() - interval '5 minutes'
          AND r.status = 'processing'
          AND r.direction = 'outbound'
          AND r.purpose = 'transactional'
          AND c.provider = r.provider

          AND private.communication_destination_matches(
              r.contact_id,
              r.channel,
              r.recipient_address
          )

          AND private.communication_delivery_allowed(
              r.contact_id,
              r.channel,
              r.recipient_address,
              r.purpose
          )

          AND NOT EXISTS (
              SELECT 1
              FROM public.communication_opt_outs o
              WHERE o.channel = r.channel
                AND o.destination = r.recipient_address
                AND o.active
                AND (
                    o.scope = 'all'
                    OR (
                        o.scope = 'marketing'
                        AND r.purpose = 'marketing'
                    )
                )
          )

          AND NOT EXISTS (
              SELECT 1
              FROM public.communication_suppressions s
              WHERE s.channel = r.channel
                AND s.destination = r.recipient_address
                AND s.active
                AND (
                    s.scope = 'all'
                    OR (
                        s.scope = 'marketing'
                        AND r.purpose = 'marketing'
                    )
                )
          )

          AND (
              NOT EXISTS (
                  SELECT 1
                  FROM private.automation_communication_receipts a
                  WHERE a.communication_id = r.id
              )
              OR private.automation_communication_release_allowed(
                  r.id
              )
          )
    );
$function$;

COMMIT;