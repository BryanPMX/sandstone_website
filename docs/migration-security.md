# Migration Security Architecture

## Database objects

Seven public migration tables:

- migration_settings
- migration_batches
- migration_rows
- migration_entity_links
- migration_audit_events
- migration_changes
- migration_custom_fields

Protected internal execution context:

- private.migration_execution_context

## Authorization

The migration application uses requireOwnerSession.

Database mutation functions independently verify owner
authorization using private.migration_require_owner.

Public migration RPC wrappers use SECURITY INVOKER.

Privileged implementation functions reside in the private
schema and perform explicit authorization checks.

Internal execution and rollback helpers are not directly
executable by application roles.

## Row-level security

All seven migration tables have RLS enabled.

Authenticated SELECT access is restricted by owner-only
policies.

Anonymous access is denied.

Direct authenticated INSERT, UPDATE and DELETE permissions
are denied.

Migration RPC access is not granted to service_role.

## Application controls

- Server-side owner authorization.
- Server-only migration data access.
- UUID and revision validation.
- Bounded multipart upload requests.
- Same-origin upload validation.
- Explicit destructive-operation confirmations.
- Paginated reporting.
- CSV formula-injection mitigation.
- Private, non-cacheable CSV responses.
- Generic application error messages.

## Execution isolation

Protected execution context distinguishes migration-created
contact and lead records from ordinary CRM operations.

Transaction-level advisory locks serialize migration
execution, cancellation and rollback.

An active rollback prevents new migration execution.

These controls do not establish complete isolation from
every possible concurrent CRM or communication operation.

## Audit records

Migration audit events record administrative decisions
and processing outcomes.

Migration change records retain destination snapshots
needed for rollback safety checks.

External identifiers track source-to-destination mappings.

Audit and staging records are confidential.

The current implementation is not a tamper-proof external
audit archive.

## Communication safety

Imported opt-outs are restrictive.

No marketing consent is inferred or granted.

Rollback preserves communication preferences, consent
records and suppression records.

Live communication delivery remains outside this phase.

## Known security and integrity limitations

- Populated owner and non-owner lifecycle tests remain
  necessary.
- Cross-workspace dependencies require further testing.
- Cancellation RPC does not yet accept an expected revision
  as an atomic database argument.
- Concurrent ordinary CRM changes require additional
  integration testing.
- Communication eligibility after later preference changes
  requires verification.
- Hosted proxy and upload behavior require verification.
- CSV exports require spreadsheet compatibility testing.
- Data retention and secure purge procedures remain pending.
- Destination integrity reconciliation remains incomplete.

## Verified local checks

At the Phase 8.10C checkpoint:

- Seven migration tables protected by RLS.
- Anonymous migration access denied.
- Direct authenticated table mutations denied.
- No public migration SECURITY DEFINER functions.
- Internal consent and rollback helpers protected.
- Supabase security advisor reported no issues.
- TypeScript and migration ESLint passed at Phase 8.9C.
- Migration execution disabled.
- No real migration records created.

These checks do not constitute production certification.