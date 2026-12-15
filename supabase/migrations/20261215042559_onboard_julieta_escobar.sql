BEGIN;

ALTER TABLE public.agent_accounts
DROP CONSTRAINT agent_accounts_agent_slug_check,
ADD CONSTRAINT agent_accounts_agent_slug_check
CHECK (
    agent_slug IN (
        'alejandro-gamboa',
        'jorge-gamboa-jr',
        'jorge-gamboa',
        'begona-gomez',
        'abril-hernandez',
        'julieta-escobar'
    )
);

ALTER TABLE public.client_agent_assignments
DROP CONSTRAINT client_agent_assignments_slug_check,
ADD CONSTRAINT client_agent_assignments_slug_check
CHECK (
    agent_slug IN (
        'alejandro-gamboa',
        'jorge-gamboa-jr',
        'jorge-gamboa',
        'begona-gomez',
        'abril-hernandez',
        'julieta-escobar'
    )
);

DO $patch$
DECLARE
    v_definition text;
    v_anchor text := '''abril-hernandez''';
BEGIN
    SELECT pg_get_functiondef(
        'private.handle_employee_metadata_assignment()'::regprocedure
    )
    INTO v_definition;

    IF strpos(v_definition, '''julieta-escobar''') > 0 THEN
        RAISE EXCEPTION 'Julieta already exists in provisioning function';
    END IF;

    IF (
        length(v_definition) -
        length(replace(v_definition, v_anchor, ''))
    ) / length(v_anchor) <> 1 THEN
        RAISE EXCEPTION 'Unexpected employee provisioning definition';
    END IF;

    v_definition := replace(
        v_definition,
        v_anchor,
        v_anchor || ', ''julieta-escobar'''
    );

    EXECUTE v_definition;
END;
$patch$;

NOTIFY pgrst, 'reload schema';

COMMIT;
