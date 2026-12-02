# Account Invitation Infrastructure

## Phase 9 implementation

The owner portal supports preparing and cancelling
client and employee invitation drafts.

Invitation credentials are stored separately in
the private database schema.

Raw credentials must never be persisted in the
database, audit logs, analytics or application logs.

## Credential lifecycle

- Generate 256-bit random credentials.
- Store SHA-256 hashes.
- Enforce invitation and credential expiration.
- Require a verified recipient identity.
- Consume credentials atomically.
- Prevent credential reuse.
- Prevent cancellation after acceptance.
- Track provisioning operations separately.

## Client acceptance

The internal acceptance function requires an existing,
verified client account with a matching email address.

Acceptance does not create an Auth user or change
an existing account role.

## Employee invitations

Employee invitation drafts are supported.

Employee acceptance and provisioning remain pending.

Existing employee provisioning uses trusted
application metadata and creates inactive accounts
with mandatory password changes.

Never derive employee or administrator privileges
from user-editable metadata.

## Activation restrictions

The following controls remain disabled:

- Token issuance
- Invitation delivery
- Invitation acceptance
- Account provisioning

No public credential issuance or acceptance endpoint
has been exposed.

## Remaining implementation

- Secure recipient-facing acceptance workflow
- Employee invitation provisioning
- Provisioning completion and failure recovery
- Accepted invitation directory status
- Database-level employee profile validation
- Expired invitation replacement
- Rate limiting
- Retention and cleanup procedures
- Comprehensive security and concurrency testing

## Verification status

Phase 9 implementation only.

Functional, integration, authorization and concurrency
testing are deferred to Phase 11.

Production activation requires explicit authorization.