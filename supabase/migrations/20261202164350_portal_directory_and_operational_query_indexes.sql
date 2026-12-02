BEGIN;

-- Administrative audit history.
-- Supports deterministic newest/oldest pagination.

CREATE INDEX phase9_owner_audit_chronological_idx
ON public.owner_audit_log (
    created_at DESC,
    id DESC
);

CREATE INDEX phase9_owner_audit_action_idx
ON public.owner_audit_log (
    action,
    created_at DESC,
    id DESC
);

CREATE INDEX phase9_owner_audit_target_idx
ON public.owner_audit_log (
    target_user_id,
    created_at DESC
);

-- Agent client private notes.
-- Supports client and author restrictions,
-- pinned ordering and deterministic pagination.

CREATE INDEX phase9_client_notes_author_page_idx
ON public.client_private_notes (
    client_id,
    author_id,
    pinned DESC,
    created_at DESC,
    id DESC
);

-- Client property records.

CREATE INDEX phase9_client_properties_page_idx
ON public.client_properties (
    client_id,
    created_at DESC,
    id DESC
);

CREATE INDEX phase9_properties_recent_idx
ON public.client_properties (
    created_at DESC
);

-- Showing request history.

CREATE INDEX phase9_showings_user_history_idx
ON public.showing_requests (
    user_id,
    requested_at DESC,
    id DESC
);

CREATE INDEX phase9_showings_recent_idx
ON public.showing_requests (
    requested_at DESC
);

-- Owner operations recent-record queries.

CREATE INDEX phase9_documents_recent_idx
ON public.client_documents (
    created_at DESC
);

CREATE INDEX phase9_tasks_recent_idx
ON public.agent_tasks (
    created_at DESC
);

CREATE INDEX phase9_journeys_recent_idx
ON public.client_journeys (
    updated_at DESC
);

-- Communication settings audit history.

CREATE INDEX phase9_communication_audit_entity_idx
ON public.communication_audit_logs (
    entity_type,
    created_at DESC
);

-- Communication suppression directory.
-- Supports active/inactive filters without
-- requiring a channel filter.

CREATE INDEX phase9_suppressions_status_page_idx
ON public.communication_suppressions (
    active,
    created_at DESC,
    id DESC
);

CREATE INDEX phase9_suppressions_chronological_idx
ON public.communication_suppressions (
    created_at DESC,
    id DESC
);

-- Registered account directory.
-- Supports role filtering and user ID ordering.

CREATE INDEX phase9_user_roles_directory_idx
ON public.user_roles (
    role,
    user_id
);

COMMIT;