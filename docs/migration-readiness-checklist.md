# Migration Readiness Checklist

## Local infrastructure

- [x] Migration database foundation.
- [x] CSV staging and parsing.
- [x] Field mapping.
- [x] Normalization.
- [x] Duplicate review.
- [x] Validation.
- [x] Dry-run preview and approval.
- [x] Chunked execution infrastructure.
- [x] Retry infrastructure.
- [x] Rollback infrastructure.
- [x] Owner migration dashboard.
- [x] Reconciliation reports.
- [x] CSV report exports.
- [x] Consent preservation safeguards.
- [x] Execution and rollback serialization.
- [x] Initial security advisor review.
- [x] Initial TypeScript and ESLint verification.

## Local lifecycle verification

- [ ] Owner authentication with synthetic fixtures.
- [ ] Non-owner access rejection with populated staging.
- [ ] CSV parser edge cases.
- [ ] Duplicate upload idempotency.
- [ ] Invalid field mapping rejection.
- [ ] Invalid row validation.
- [ ] Duplicate contact resolution.
- [ ] Stale revision rejection.
- [ ] Approval without execution.
- [ ] Execution disabled by default.
- [ ] Successful synthetic contact import.
- [ ] Successful synthetic lead import.
- [ ] Successful synthetic opportunity import.
- [ ] Supported pipeline and stage import.
- [ ] Tag and contact tag import.
- [ ] Custom field import.
- [ ] Chunk continuation.
- [ ] Failed row recovery.
- [ ] Automation event isolation.
- [ ] Imported opt-out preservation.
- [ ] Existing contact destination protection.
- [ ] Safe rollback of unchanged records.
- [ ] Preservation of modified records.
- [ ] Preservation of existing records.
- [ ] Preservation of communication restrictions.
- [ ] Cross-batch dependency protection.
- [ ] Cross-workspace dependency protection.
- [ ] Concurrent operation testing.
- [ ] Reconciliation consistency.
- [ ] CSV formula-injection tests.
- [ ] Browser navigation and form testing.
- [ ] Responsive layout and accessibility review.
- [ ] Final application build verification.

Use synthetic records only. Test database changes must be
transactionally rolled back or otherwise safely isolated.

## Source-system readiness

- [ ] Obtain authorized sample GoHighLevel exports.
- [ ] Verify actual export headers.
- [ ] Confirm stable source identifiers.
- [ ] Confirm pipeline and stage representation.
- [ ] Implement and verify multi-stage pipeline handling.
- [ ] Confirm custom field types.
- [ ] Confirm contact ownership mapping.
- [ ] Confirm historical timestamp requirements.
- [ ] Confirm status mapping.
- [ ] Confirm opt-out and DND semantics.
- [ ] Confirm consent evidence requirements.
- [ ] Confirm unsupported record categories.
- [ ] Review source data quality.
- [ ] Establish expected source record counts.

## Operational readiness

- [ ] Establish independent destination reconciliation.
- [ ] Verify atomic cancellation revision handling.
- [ ] Verify production request size limits.
- [ ] Verify hosted reverse-proxy origin handling.
- [ ] Establish backup and restoration procedures.
- [ ] Establish recovery and rollback procedures.
- [ ] Approve retention and secure purge policy.
- [ ] Establish audit retention requirements.
- [ ] Review production access controls.
- [ ] Review production rate limits.
- [ ] Review database performance advisors.
- [ ] Complete staging rehearsal.
- [ ] Obtain explicit owner approval for production migration.

## Activation restrictions

Do not enable migration execution, modify hosted database
settings, import real records, activate communication
providers or deploy without separate authorization.

Keep outbound communications disabled during any future
migration rehearsal until communication eligibility and
consent preservation have been independently verified.

Completion of development infrastructure is not approval
to perform a live migration.