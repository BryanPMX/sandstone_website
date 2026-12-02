# Phase 9.10 - GoHighLevel Migration Hardening

## Atomic cancellation

Migration cancellation now requires the expected batch
revision supplied by the administrator.

The database operation:

- Requires owner authorization.
- Requires current account access.
- Validates the batch identifier and revision.
- Acquires the existing migration execution lock.
- Locks the selected batch.
- Rejects stale revisions.
- Rejects ineligible batch states.
- Reuses existing processed-row restrictions.
- Reuses existing cancellation audit logging.

The revision check and cancellation execute within
the same database transaction.

The previous revision-free cancellation functions
are no longer executable by application roles.

The existing owner portal action submits the
expected revision to the database.

Repeated requests using an old revision are rejected
rather than silently treated as successful.

## Remaining migration implementation

- Cross-batch rollback dependency protection.
- Cross-workspace rollback dependency protection.
- Shared communication destination protection.
- Dependent external identifier protection.
- Reused pipeline stage protection.
- Shared contact-tag relationship protection.
- Linked existing contact reconciliation.
- Destination-level restriction reconciliation.
- Failed-row recovery.
- Historical opportunity date preservation.
- Multi-stage pipeline reconciliation.
- Sensitive staging retention.
- Import and rollback concurrency safeguards.
- Administrative migration interfaces.

## Operational restrictions

Migration execution remains disabled.

Development mode remains enabled.

No actual GoHighLevel data is imported.

No hosted database modifications are permitted.

No communication or marketing delivery is activated.

## Verification

Dedicated application, authorization and concurrency
verification remains scheduled for Phase 11.

Successful migration application establishes schema
installation, not functional certification.

## Cross-batch and cross-workspace rollback protection

Rollback dependency detection now checks:

- Active external links belonging to other batches.
- Destination references in valid migration rows.
- Imported rows and unresolved rollback conflicts.
- Destination changes recorded by other batches.
- External identifier dependencies within source workspaces.
- Reused pipeline stage identifiers.
- Shared contact-tag insertion records.
- Reused contact-tag relationships resolved through links.

Destination identity checks span source workspaces.

External identifier comparisons remain workspace-scoped
to avoid confusing identical identifiers from unrelated
source systems.

Protected changes are recorded as rollback conflicts
with a specific reason and an audit event.

The original rollback implementation remains available
only as an internal function.

Existing destination snapshot comparisons, foreign key
checks and communication safety preservation remain intact.

New dependency lookup indexes support the additional
rollback checks.

## Remaining rollback limitations

The dependency checks are intentionally conservative.

Valid rows in another unfinished batch may block deletion
even before those rows have been imported.

Manual reconciliation may therefore be necessary.

Dependency coverage is limited to known normalized
identifier fields and existing destination records.

Actual source exports are required to confirm complete
GoHighLevel relationship mapping.

Final external-link revocation requires additional
dependency reconciliation.

Application-side CRM writes and concurrent staging changes
require further concurrency review.

Cascading foreign key effects require dedicated review.

No rollback operations have been executed.

Dedicated verification remains outstanding for Phase 11.

## Communication restriction rollback protection

Migration rollback dependency checks now preserve
communication safety records and associated history.

Protected records include:

- Communication opt-out history.
- Communication consent history.
- Communication preferences.
- Communication suppression records.
- Communication activity history.

An imported contact cannot be automatically deleted
through the protected rollback path when associated
communication history exists.

Contact updates that change recorded email or phone
destinations require independent reconciliation.

Communication safety changes encountered by the
protected rollback path are recorded as conflicts
rather than automatically reversed.

Existing cross-batch and cross-workspace dependency
checks remain in place.

No communication restriction is automatically lifted.

## Conservative rollback policy

Preserving customer communication restrictions takes
precedence over completing an automatic rollback.

This policy may leave imported contacts or related
records in place after a rollback attempt.

Administrators must reconcile these conflicts without
restoring marketing consent or removing suppressions
unless independently authorized.

## Remaining communication migration requirements

- Destination-level reconciliation across contacts.
- Independent normalization of shared destinations.
- Imported consent evidence reconciliation.
- Linked existing contact reconciliation.
- Verification of destination snapshot field names.
- Concurrent communication history insertion review.
- External-link revocation reconciliation.
- Cascading foreign key review.
- Independent reconciliation reporting.

No rollback or communication operation was executed.

Dedicated verification remains scheduled for Phase 11.

## Failed-row recovery assessment

Failed migration rows now have a dedicated recovery
assessment covering:

- Existing destination changes.
- Missing external identifiers.
- Existing active external links.
- Unexpected destination identifiers.
- Missing linked destinations.
- Inactive linked contacts.
- Potential duplicate records.
- Required destination reconciliation.

The owner-only assessment is paginated at 50 rows.

Raw staging data and customer communication destinations
are not included in the assessment response.

A database trigger blocks direct failed-to-valid status
transitions when known recovery conflicts exist.

Linked existing contacts require independent reconciliation
before this transition is allowed.

The existing retry workflow remains subject to its original
authorization, revision and execution controls.

The recovery assessment does not itself revalidate rows
or establish that a retry is safe.

## Outstanding recovery requirements

- Complete row-level retry authorization.
- Integrate fresh duplicate detection into retry execution.
- Revalidate normalized source data before retry.
- Review indirect failed-to-pending status transitions.
- Reconcile existing contact identity and assignments.
- Reconcile destination-level communication restrictions.
- Add an authorized conflict resolution workflow.
- Verify atomic retry behavior and concurrent execution.

The conservative reset guard may block an entire retry
request if one of its rows requires reconciliation.

Migration execution remains disabled.

No import or retry operation was executed.

Dedicated verification remains outstanding.
## Historical opportunity closing dates

- Explicitly mapped closed_at field.
- Closed opportunities require an ISO 8601 timestamp with timezone.
- Open opportunities cannot include a closing timestamp.
- New imported closed opportunities preserve the mapped timestamp.
- Existing linked opportunities are not overwritten.
- Existing CRM records are not backfilled.
- Actual source export headers and timezone semantics require review.
- Historical creation timestamps and destination reconciliation remain pending.
- Migration execution remains disabled.
- Dedicated testing is deferred to Phase 11.

## Pipeline stage reconciliation

Existing stage links must match their destination
pipeline, slug, name, ordering, probability and type.

Mismatched stage definitions are rejected instead
of silently reusing an incompatible destination.

Adding new stages to existing pipelines remains
restricted pending an independently approved
multi-stage import workflow.

## Sensitive staging retention

An owner-only retention assessment reports:

- Staged row counts.
- Serialized raw and normalized payload sizes.
- Unresolved rows.
- Recorded destination changes.
- Active external identifiers.
- Suggested retention review date.

A provisional review interval of 90 days after
the last batch update is used for planning only.

This is not an approved data retention policy.

Automatic deletion is disabled. No staged payload,
audit event, rollback snapshot, external identifier,
CRM record or communication restriction is removed.

Retention review does not establish purge eligibility.

## Migration administrative navigation

Migration batch details now link directly to:

- Failed-row recovery.
- Staging data retention.
- Existing reconciliation reporting.

## Outstanding requirements

- Atomic multi-stage pipeline creation.
- Approved extension of existing pipelines.
- Source-specific pipeline grouping and stage mapping.
- Independent destination reconciliation.
- Historical creation timestamp preservation.
- Linked-contact conflict resolution.
- Approved retention policy and legal hold controls.
- Safe staging redaction and purge implementation.
- Backup retention and recovery procedures.
- Functional and authorization verification.

Migration execution remains disabled.

## Multi-stage pipeline imports

Pipeline rows may explicitly map a stages_json column
containing a JSON array of stage definitions.

Each stage requires:

- stage_external_id
- stage_name
- stage_slug
- stage_order
- stage_probability
- stage_type

Collections are limited to 100 stages and 64 KiB.

Duplicate identifiers, slugs and stage orders are
rejected within each collection.

Single-stage mappings remain supported.

Multi-stage collections cannot be combined with
individual stage mappings.

Existing pipeline extension remains restricted.

New pipelines and their stage collections execute
within the existing protected row transaction.

Each inserted stage retains its destination change
record and external identifier link.

Rollback dependency checks and conflict reporting
include stage collections.

Actual GoHighLevel export formats have not been
confirmed. Source transformation may be necessary.

Cross-row stage collisions are rejected at execution
by existing destination and external-link checks.
Pre-execution cross-row reconciliation remains pending.

Migration execution remains disabled.

No real import or rollback has been performed.
Functional testing is deferred to Phase 11.
