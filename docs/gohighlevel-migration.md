# Sandstone GoHighLevel Migration

## Purpose

Provide an owner-controlled, CSV-first migration workflow for
moving approved legacy CRM records into Sandstone.

This infrastructure does not connect directly to GoHighLevel,
retrieve live records, or authorize production migration.

## Current operating status

- Local development only.
- Migration execution disabled.
- Development mode enabled.
- No real GoHighLevel records imported.
- No live communication providers activated.
- No hosted database changes authorized by Phase 8.

## Owner portal

Route:

    /owner-portal/migration

The Data Migration navigation entry provides access to:

- CSV staging.
- Migration batch history.
- Field mapping.
- Validation and duplicate review.
- Dry-run previews.
- Explicit import approval.
- Chunked execution controls.
- Failed import recovery.
- Rollback controls.
- Reconciliation reports.
- Audit history.
- CSV report downloads.

All migration routes and server operations require owner
authorization.

## Supported record categories

| Category | Destination |
|---|---|
| Contacts | crm_contacts |
| Leads | crm_leads |
| Opportunities | crm_opportunities |
| Pipelines | crm_pipelines |
| Pipeline stages | crm_pipeline_stages |
| Tags | crm_tags |
| Contact tag assignments | crm_contact_tags |
| Custom fields | migration_custom_fields |

Pipeline stage support currently has limitations. Multiple
stages sharing one pipeline external identifier require
additional implementation and verification.

Custom field values are preserved in dedicated migration
storage. They are not automatically promoted into native
CRM fields or automation rules.

## CSV requirements

- UTF-8 encoding.
- Maximum file size: 5 MiB.
- Maximum columns: 200.
- Maximum cell length: 20,000 characters.
- Default maximum batch size: 1,000 rows.
- Unique, nonblank column headers.
- Consistent column counts.
- Proper CSV quoting.
- Stable source workspace identifier.
- Stable external identifiers.

Actual GoHighLevel export headers have not been verified.

Field mapping suggestions must be reviewed by an authorized
owner before saving.

Never commit real CSV exports to Git.

## Recommended dependency order

1. Contacts.
2. Pipelines and supported stages.
3. Leads.
4. Opportunities.
5. Tags and contact tag assignments.
6. Custom fields.

Related batches must use the same source workspace identifier.

Destination relationships must resolve through approved
external identifier links.

Do not bypass relationship validation by inventing identifiers.

## Normalization

- Email addresses are trimmed and lowercased.
- Supported telephone numbers are normalized to international
  format.
- Invalid telephone values are retained for validation.
- Recognized status and restriction flags are normalized.
- Missing marketing consent is never interpreted as permission.

Source values remain available in protected staging records.

## Duplicate handling

Potential contact duplicates are identified using normalized
email, telephone number and existing external identifiers.

Available decisions:

- Create a new record.
- Link to an explicitly reviewed existing record.
- Skip the row.

Ambiguous matches require owner review.

Existing CRM records are not automatically merged or
overwritten. Restrictive communication preference changes
are an intentional safety exception.

## Approval workflow

1. Upload an authorized CSV.
2. Review detected headers.
3. Review and save field mapping.
4. Validate all rows.
5. Resolve duplicates and invalid rows.
6. Review the dry-run preview.
7. Confirm approval using APPROVE IMPORT.

Approval does not execute the import.

Changing field mappings or resolution decisions invalidates
previous approval.

Batch revisions protect against many stale requests.

## Execution

Execution requires both:

- execution_enabled = true
- development_mode = false

These settings must remain unchanged until separately
authorized activation.

Execution processes bounded chunks, with a default chunk
size of 50 rows.

Each execution request requires current batch revision and
valid approval.

The owner interface requires EXECUTE IMPORT confirmation.

Failed rows are recorded for review. Execution stops when
a row fails rather than silently continuing.

Retry requires explicit authorization.

Never repeatedly retry an unexplained failure.

## Communication restrictions

Migration must never grant marketing consent.

Recognized imported opt-outs conservatively disable both
transactional and marketing preferences for the affected
channel.

Global DND applies to both email and SMS.

Known imported and existing contact destinations receive
restrictive suppression records when applicable.

Contact-level restrictions are preserved even when the
source does not provide a destination.

Migration-generated contact and lead events are isolated
from normal automation event capture.

Communication restrictions are intentionally preserved
during rollback.

Positive consent and communication eligibility tests remain
required before production use.

## Rollback

Rollback is not an unrestricted database restore.

The processor is designed to:

- Remove eligible records created by the selected batch.
- Compare current destination values with recorded snapshots.
- Preserve existing records.
- Preserve subsequently modified records.
- Preserve communication restrictions.
- Detect dependency and foreign-key conflicts.
- Record rollback outcomes.
- Protect external identifiers used by other imports.

Rollback proceeds in bounded chunks.

The owner interface requires ROLLBACK IMPORT confirmation.

Subsequent imports within the same workspace may need to
be reconciled before earlier imports can be rolled back.

Active rollback blocks new migration execution.

A rollback conflict requires manual investigation.

Do not manually delete dependent records or lift
communication restrictions to force rollback.

## Reconciliation

Available reports:

- Expected and actual staged row counts.
- Row outcome counts.
- Change and rollback outcome counts.
- Active and revoked external identifiers.
- Rows requiring review.
- Change history.
- Audit history.

Reconciliation reports describe recorded migration outcomes.
They do not independently certify destination integrity.

CSV reports exclude raw source values and record snapshots
by default. External identifiers and internal record IDs
may still contain confidential information.

## Retention and privacy

Migration staging records, snapshots and audit events may
contain personal information.

Production retention periods, archival procedures, access
review and secure deletion requirements must be approved
before importing real records.

Downloaded reports must be stored securely.

## Production activation

Production activation is outside the Phase 8 development
checkpoint.

See docs/migration-readiness-checklist.md before considering
any real import.