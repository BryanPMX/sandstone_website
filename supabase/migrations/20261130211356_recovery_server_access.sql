-- Sandstone: restricted recovery database access

CREATE ROLE sandstone_recovery_server
    NOLOGIN
    NOSUPERUSER
    NOCREATEDB
    NOCREATEROLE
    NOINHERIT
    NOREPLICATION
    NOBYPASSRLS;

GRANT USAGE ON SCHEMA private
    TO sandstone_recovery_server;

GRANT USAGE ON SCHEMA auth
    TO sandstone_recovery_server;

GRANT SELECT (id, user_id, not_after)
    ON auth.sessions
    TO sandstone_recovery_server;

GRANT SELECT, INSERT
    ON private.recovery_authorizations
    TO sandstone_recovery_server;

GRANT UPDATE (consumed_at)
    ON private.recovery_authorizations
    TO sandstone_recovery_server;

CREATE POLICY recovery_server_select
    ON private.recovery_authorizations
    FOR SELECT
    TO sandstone_recovery_server
    USING (true);

CREATE POLICY recovery_server_insert
    ON private.recovery_authorizations
    FOR INSERT
    TO sandstone_recovery_server
    WITH CHECK (consumed_at IS NULL);

CREATE POLICY recovery_server_consume
    ON private.recovery_authorizations
    FOR UPDATE
    TO sandstone_recovery_server
    USING (consumed_at IS NULL)
    WITH CHECK (consumed_at IS NOT NULL);

GRANT EXECUTE ON FUNCTION
    private.consume_recovery_authorization(uuid, uuid, text)
    TO sandstone_recovery_server;
