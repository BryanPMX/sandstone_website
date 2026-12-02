# Phase 9 CRM Extensions

## Native custom fields

The database supports:

- Text values.
- Numeric values.
- Calendar dates.
- Boolean values.

Definitions have stable unique keys and active status.
Each contact can have one value per field.

Composite foreign keys enforce definition/type consistency.
Database checks enforce exactly one correctly typed value.

Owner reads require an authorized active account.
Direct application mutations are prohibited.

Imported migration custom fields remain separate until an
explicit mapping and promotion process is implemented.

## Bulk CRM operations

Protected staging supports:

- Contact assignment.
- Contact archiving.
- Adding tags.
- Removing tags.

Requests retain revision numbers, approval metadata and
individual contact version expectations.

The schema does not execute these operations.

Future execution must enforce:

- Current owner authorization.
- Explicit approval and bounded selection sizes.
- Atomic request revision checks.
- Contact version conflict detection.
- Existing CRM authorization and lifecycle rules.
- Per-item outcomes and audit history.
- Safe retry and cancellation semantics.

Bulk execution remains disabled.

## Marketing unsubscribe infrastructure

Email unsubscribe credentials use 256-bit random tokens.
Only SHA-256 token hashes may be persisted.

Credentials are destination-specific and marketing-scoped.

The credential table is private and inaccessible to
application roles.

Issuance and redemption remain disabled.

Before marketing activation, implement:

- Authorized credential issuance.
- Destination-specific atomic redemption.
- Existing opt-out and suppression integration.
- Idempotent repeated unsubscribe requests.
- HTTPS unsubscribe links and one-click POST handling.
- Protection against credential disclosure in logs.
- Appropriate credential retention and cleanup.
- Marketing email headers and message footer integration.

An unsubscribe must not require recipient authentication.

Existing transactional delivery restrictions and
recipient opt-out controls remain authoritative.

## Verification

Local migration application establishes schema installation.
It does not establish functional or security verification.

Comprehensive testing remains scheduled for Phase 11.

No hosted database changes or external communications
are authorized.

## Batch 9.6-9.7E

Owner custom field administration includes:

- Definition creation.
- Activation and deactivation.
- Typed contact value creation and editing.
- Individual value removal.
- Definition and value revision checks.
- Contact-row serialization during value changes.
- Independent database owner authorization.
- Paginated definition management.
- CRM workspace and contact profile navigation.

Inactive definitions retain existing values.
Inactive contacts cannot have values changed.
No field definition deletion is exposed.

Agent access, dedicated audit history, field label editing,
migration field promotion and custom field search remain pending.

Bulk execution and unsubscribe issuance/redemption remain disabled.

Functional and security verification remain scheduled for Phase 11.

## Batch 9.6-9.7F

Bulk CRM request administration includes:

- Owner-only archive request preparation.
- Selection of up to 100 contacts per request.
- Required administrative reason.
- Duplicate selection rejection.
- Maximum 25 draft requests per owner.
- Contact version snapshots.
- Consistent contact-row locking.
- Paginated request history.
- Individual request review.
- Changed or unavailable contact indicators.
- Revision-protected draft cancellation.
- CRM workspace navigation.

No contact lifecycle changes are executed.

The bulk execution control remains disabled.
Assignment and tag request preparation, approval,
execution, dedicated audit events, recovery and
safe retry remain outstanding.

Request review is informational and does not replace
execution-time authorization and dependency checks.

Marketing unsubscribe enforcement remains pending.
No communication controls were changed.