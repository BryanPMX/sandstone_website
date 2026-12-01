BEGIN;

CREATE FUNCTION private.owner_manage_operation(
    p_entity text,
    p_id uuid,
    p_operation text,
    p_expected_updated_at timestamptz,
    p_value text,
    p_appointment timestamptz
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_client uuid;
    v_showing public.showing_requests%ROWTYPE;
    v_journey public.client_journeys%ROWTYPE;
    v_task public.agent_tasks%ROWTYPE;
    v_document public.client_documents%ROWTYPE;
    v_status text;
    v_progress integer;
    v_details jsonb;
BEGIN
    IF v_actor IS NULL
       OR private.is_owner_administrator() IS DISTINCT FROM true
    THEN
        RAISE EXCEPTION 'Owner authorization required'
            USING ERRCODE = '42501';
    END IF;

    IF p_id IS NULL OR p_entity IS NULL OR p_operation IS NULL THEN
        RAISE EXCEPTION 'Invalid operation';
    END IF;

    -- SHOWING MANAGEMENT

    IF p_entity = 'showing' THEN
        SELECT *
        INTO v_showing
        FROM public.showing_requests
        WHERE id = p_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Showing unavailable';
        END IF;

        IF v_showing.updated_at IS DISTINCT FROM p_expected_updated_at THEN
            RAISE EXCEPTION 'Showing changed. Refresh and retry.'
                USING ERRCODE = '40001';
        END IF;

        v_client := v_showing.user_id;

        IF (
            p_operation = 'confirm'
            AND v_showing.status = 'pending'
        ) OR (
            p_operation = 'reschedule'
            AND v_showing.status = 'confirmed'
        ) THEN

            IF p_appointment IS NULL
               OR NOT pg_catalog.isfinite(p_appointment)
               OR p_appointment <= pg_catalog.now()
            THEN
                RAISE EXCEPTION 'Appointment must be in the future';
            END IF;

            UPDATE public.showing_requests
            SET status = 'confirmed',
                confirmed_at = p_appointment
            WHERE id = p_id;

            v_status := 'confirmed';

        ELSIF p_operation = 'decline'
              AND v_showing.status = 'pending'
        THEN
            v_status := 'declined';

        ELSIF p_operation = 'cancel'
              AND v_showing.status = 'confirmed'
        THEN
            v_status := 'cancelled';

        ELSIF p_operation = 'complete'
              AND v_showing.status = 'confirmed'
              AND v_showing.confirmed_at IS NOT NULL
              AND v_showing.confirmed_at <= pg_catalog.now()
        THEN
            v_status := 'completed';

        ELSE
            RAISE EXCEPTION 'Invalid showing transition';
        END IF;

        IF p_operation NOT IN ('confirm', 'reschedule') THEN
            UPDATE public.showing_requests
            SET status = v_status
            WHERE id = p_id;
        END IF;

        v_details := pg_catalog.jsonb_build_object(
            'showing_id', p_id,
            'previous_status', v_showing.status,
            'new_status', v_status,
            'previous_appointment', v_showing.confirmed_at,
            'new_appointment',
                CASE
                    WHEN p_operation IN ('confirm', 'reschedule')
                    THEN p_appointment
                    ELSE v_showing.confirmed_at
                END
        );

    -- CLIENT JOURNEY MANAGEMENT

    ELSIF p_entity = 'journey' THEN

        v_client := p_id;

        PERFORM 1
        FROM public.profiles
        WHERE id = p_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Client unavailable';
        END IF;

        PERFORM 1
        FROM public.user_roles
        WHERE user_id = p_id
          AND role = 'client'
        FOR SHARE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Invalid client account';
        END IF;

        IF p_operation = 'start' THEN

            IF p_value IS NULL
               OR p_value NOT IN ('buying', 'selling')
               OR p_expected_updated_at IS NOT NULL
            THEN
                RAISE EXCEPTION 'Invalid journey type or version';
            END IF;

            INSERT INTO public.client_journeys (
                user_id,
                journey_type,
                completed_milestones
            )
            VALUES (
                p_id,
                p_value,
                0
            );

            v_details := pg_catalog.jsonb_build_object(
                'journey_type', p_value,
                'new_progress', 0
            );

        ELSE

            SELECT *
            INTO v_journey
            FROM public.client_journeys
            WHERE user_id = p_id
            FOR UPDATE;

            IF NOT FOUND THEN
                RAISE EXCEPTION 'Journey unavailable';
            END IF;

            IF v_journey.updated_at IS DISTINCT FROM p_expected_updated_at THEN
                RAISE EXCEPTION 'Journey changed. Refresh and retry.'
                    USING ERRCODE = '40001';
            END IF;

            IF p_operation = 'advance' THEN
                v_progress := v_journey.completed_milestones + 1;

            ELSIF p_operation = 'reopen' THEN
                v_progress := v_journey.completed_milestones - 1;

            ELSE
                RAISE EXCEPTION 'Invalid journey operation';
            END IF;

            IF v_progress < 0 OR v_progress > 5 THEN
                RAISE EXCEPTION 'Invalid journey progress';
            END IF;

            UPDATE public.client_journeys
            SET completed_milestones = v_progress
            WHERE user_id = p_id;

            v_details := pg_catalog.jsonb_build_object(
                'journey_type', v_journey.journey_type,
                'previous_progress', v_journey.completed_milestones,
                'new_progress', v_progress
            );

        END IF;

    -- AGENT TASK MANAGEMENT

    ELSIF p_entity = 'task' THEN

        SELECT *
        INTO v_task
        FROM public.agent_tasks
        WHERE id = p_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Task unavailable';
        END IF;

        IF v_task.updated_at IS DISTINCT FROM p_expected_updated_at THEN
            RAISE EXCEPTION 'Task changed. Refresh and retry.'
                USING ERRCODE = '40001';
        END IF;

        IF p_operation <> 'set_status'
           OR p_value IS NULL
           OR p_value NOT IN (
               'pending',
               'in_progress',
               'completed',
               'cancelled'
           )
        THEN
            RAISE EXCEPTION 'Invalid task status';
        END IF;

        IF v_task.status = p_value THEN
            RETURN;
        END IF;

        UPDATE public.agent_tasks
        SET status = p_value,
            completed_at = CASE
                WHEN p_value = 'completed'
                THEN pg_catalog.now()
                ELSE NULL
            END
        WHERE id = p_id;

        v_client := COALESCE(v_task.client_id, v_task.agent_id);

        v_details := pg_catalog.jsonb_build_object(
            'task_id', p_id,
            'agent_id', v_task.agent_id,
            'client_id', v_task.client_id,
            'previous_status', v_task.status,
            'new_status', p_value
        );

    -- DOCUMENT STATUS MANAGEMENT

    ELSIF p_entity = 'document' THEN

        SELECT *
        INTO v_document
        FROM public.client_documents
        WHERE id = p_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Document unavailable';
        END IF;

        IF v_document.updated_at IS DISTINCT FROM p_expected_updated_at THEN
            RAISE EXCEPTION 'Document changed. Refresh and retry.'
                USING ERRCODE = '40001';
        END IF;

        IF p_operation <> 'set_status'
           OR p_value IS NULL
           OR p_value NOT IN (
               'available',
               'needs_review',
               'completed'
           )
        THEN
            RAISE EXCEPTION 'Invalid document status';
        END IF;

        IF v_document.status = p_value THEN
            RETURN;
        END IF;

        UPDATE public.client_documents
        SET status = p_value
        WHERE id = p_id;

        v_client := v_document.user_id;

        v_details := pg_catalog.jsonb_build_object(
            'document_id', p_id,
            'previous_status', v_document.status,
            'new_status', p_value
        );

    ELSE
        RAISE EXCEPTION 'Unsupported entity';
    END IF;

    -- Audit entry is part of the same transaction.

    INSERT INTO public.owner_audit_log (
        actor_id,
        target_user_id,
        action,
        details
    )
    VALUES (
        v_actor,
        v_client,
        'owner_' || p_entity || '_' || p_operation,
        v_details
    );
END;
$$;

REVOKE ALL ON FUNCTION private.owner_manage_operation(
    text, uuid, text, timestamptz, text, timestamptz
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION private.owner_manage_operation(
    text, uuid, text, timestamptz, text, timestamptz
) TO authenticated;

-- Restricted public RPC entry point.

CREATE FUNCTION public.owner_manage_operation(
    p_entity text,
    p_id uuid,
    p_operation text,
    p_expected_updated_at timestamptz DEFAULT NULL,
    p_value text DEFAULT NULL,
    p_appointment timestamptz DEFAULT NULL
)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.owner_manage_operation(
        p_entity,
        p_id,
        p_operation,
        p_expected_updated_at,
        p_value,
        p_appointment
    );
$$;

REVOKE ALL ON FUNCTION public.owner_manage_operation(
    text, uuid, text, timestamptz, text, timestamptz
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.owner_manage_operation(
    text, uuid, text, timestamptz, text, timestamptz
) TO authenticated;

COMMIT;