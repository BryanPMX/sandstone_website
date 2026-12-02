# Phase 9.11 - Security Hardening

## Implementation priorities

1. Account and session authorization.
2. Privileged database function permissions.
3. Row-level security and role isolation.
4. Client and employee lifecycle safeguards.
5. Document access and upload finalization.
6. API request validation and resource limits.
7. Webhook authentication and replay protection.
8. Worker authorization and execution safeguards.
9. Sensitive information and financial access.
10. Administrative audit and error handling.

Security contract inventory collected locally.

No credentials or environment files are intentionally
included in the inventory.

Functional security verification remains outstanding.
## Batch 9.11B - Account and session security

Central account authorization now explicitly requires:

- An authenticated account.
- A confirmed email address.
- A non-anonymous identity.
- An existing matching Auth session.
- An unexpired session.
- No active account ban.
- No client suspension.
- Compliance with recorded session cutoffs.

Employee authorization additionally requires:

- Central account authorization.
- An agent role.
- An active employee account.
- No employee removal.
- Completion of required password changes.
- Compliance with employee session cutoffs.

The client session cutoff trigger now checks that
the underlying Auth user still exists before
creating or updating dependent session records.

This addresses the potential foreign-key failure
during cascading account deletion.

Direct anonymous and authenticated access to
private session cutoff and invitation credential
tables is explicitly revoked.

Row-level security is enabled as an additional
protective layer on these private tables.

Existing privileged function ownership is retained.

Client suspension administration and invitation
issuance, acceptance, delivery and provisioning
remain disabled.

No user accounts or existing sessions were
intentionally modified by this migration.

## Outstanding security requirements

- Complete privileged RPC authorization review.
- Security-definer execution path review.
- Document upload finalization atomicity.
- Document reassignment concurrency protection.
- API request size and rate limits.
- Webhook and worker safeguards.
- Financial information access review.
- Security audit coverage.
- Account lifecycle concurrency verification.
- Comprehensive role isolation verification.

Functional verification remains deferred to Phase 11.

## Batch 9.11C - Document and recovery security

Agent document downloads now repeat the authorized
metadata lookup after retrieving the storage object.

Central account authorization is checked again
before returning the document.

Owner document downloads now require:

- Verified owner identity and role.
- Current central account authorization.
- Valid document and client identifiers.
- Canonical client-specific storage paths.
- PDF MIME metadata.
- Bounded document size.
- Matching metadata and downloaded file size.
- PDF signature validation.
- Repeated owner authorization.
- Repeated document metadata lookup.
- Successful owner audit insertion.

Owner document responses use private no-store
headers and attachment-only delivery.

Private recovery records explicitly deny direct
anonymous and authenticated access.

The dedicated recovery server role is preserved.

Existing recovery session table RLS behavior is
unchanged pending dedicated policy review.

Outstanding:

- Atomic document upload finalization.
- Storage and database consistency.
- Authorization changes during document streaming.
- Complete privileged RPC permission review.
- Recovery server role policy verification.
- Malicious PDF scanning and quarantine.
- Functional role isolation testing.

PDF signature validation is not malware detection.

No documents were downloaded, uploaded or modified
during this implementation.

Functional testing remains deferred to Phase 11.

## Batch 9.11D - API request validation

Shared server-only request security utilities
now support:

- Maximum URL length.
- Maximum query parameter count.
- Maximum parameter name and value lengths.
- Declared content-length validation.
- Actual streamed request body limits.
- Request body read deadlines.
- Unsupported encoding rejection.
- Strict UTF-8 decoding.
- JSON content-type enforcement.
- Generic error responses.
- Bounded in-memory rate limit storage.
- Expired rate limit entry cleanup.
- HTTP 429 responses with Retry-After.

Public active and all-listings endpoints now
use a shared request guard.

The provisional shared listings limit is
300 requests per minute per server instance.

Existing Spark MLS caching and provider
cooldown handling are preserved.

Arbitrary forwarded IP headers are not trusted.

The rate limiter is process-local and is not
a distributed production rate limiting system.

Bounded body readers are available for subsequent
webhook and JSON endpoint integration.

Outstanding:

- Distributed and edge-level rate limiting.
- Trusted proxy identity configuration.
- Per-account and per-operation quotas.
- Public form abuse protection review.
- Endpoint-specific query value validation.
- Multipart upload resource limits.
- Integration of bounded body readers.
- Production request volume calibration.
- Functional and load verification.

No external services or paid dependencies added.

Dedicated testing remains deferred to Phase 11.

## Batch 9.11E - Webhook and worker security

Resend webhook protections:

- Shared bounded request body reader.
- Existing 256 KiB maximum payload.
- Ten-second body read deadline.
- Declared and actual body size validation.
- Unsupported content encoding rejection.
- Strict UTF-8 decoding.
- Bounded signature header lengths.
- Numeric timestamp validation.
- Existing signature verification preserved.
- Existing provider event deduplication preserved.

Twilio webhook protections:

- Required bounded signature header.
- Form-urlencoded content-type enforcement.
- Existing exact-URL signature verification preserved.
- Existing inbound and status event handling preserved.
- Existing opt-out processing preserved.

Automation worker protections:

- Existing environment activation flag preserved.
- Existing bearer secret verification preserved.
- Request validation after authentication.
- Query parameters rejected.
- Nonempty request bodies rejected.
- Three-second body read deadline.
- Twelve authorized requests per minute per instance.
- Overlapping execution blocked within each instance.
- Worker guard released through finally.
- Existing maximum batch of 25 retained.

Worker rate limiting and concurrency guards are
process-local. They do not replace database claims,
distributed execution coordination or durable leases.

Outstanding:

- Distributed worker concurrency coordination.
- Provider replay and event ordering verification.
- Twilio body read deadline integration.
- Webhook ingress infrastructure limits.
- Worker secret rotation procedures.
- Durable scheduler authorization.
- Communication provider submission race conditions.
- End-to-end provider and worker verification.

No provider configuration has been changed.
No worker has been executed.
No email or SMS messages have been sent.
No execution flags have been enabled.

Dedicated testing remains deferred to Phase 11.

## Batch 9.11F - Sensitive data and audit permissions

Administrative audit history:

- Anonymous access explicitly revoked.
- Authenticated direct mutation privileges revoked.
- Service-role update and deletion privileges revoked.
- Service-role audit insertion retained.
- Existing owner-only read policy retained.

Automation and migration audit history:

- Anonymous access explicitly revoked.
- Direct authenticated and service-role mutations revoked.
- Existing privileged database function execution retained.
- Existing row-level security retained.

Sensitive migration staging:

- Anonymous access explicitly revoked.
- Unnecessary table-level privileges removed.
- Existing authorized migration workflows retained.
- No staging records deleted or redacted.

Financial records:

- Anonymous transaction table access revoked.
- Unnecessary table-level privileges removed.
- Existing owner and agent row-level policies retained.
- No financial values modified.

Account authorization records:

- Anonymous access explicitly revoked.
- Unnecessary table-level privileges removed.
- Existing account lifecycle permissions retained.

Sanitized error logging:

- Server-only logging utility.
- Fixed operation identifiers.
- Unique incident identifiers.
- UTC timestamps.
- No arbitrary exception serialization.
- No request body logging.
- No provider response logging.
- No credential logging.
- Matching raw listings error logs replaced.

## Remaining security requirements

- Complete financial column-level exposure review.
- Agent transaction financial field isolation.
- Privileged RPC authorization verification.
- Database role inheritance verification.
- Audit integrity and retention policy.
- Audit coverage for all administrative mutations.
- Sanitized logging integration across remaining endpoints.
- Secure production incident monitoring.
- Document upload atomicity.
- Distributed rate limiting.
- Distributed worker coordination.
- Comprehensive role isolation and concurrency testing.

Audit permission restrictions do not make records
immutable to database administrators or privileged
security-definer functions.

Existing financial row-level policies do not establish
column-level financial confidentiality.

No audit records, financial records, accounts or
migration staging records were intentionally modified.

Dedicated testing remains deferred to Phase 11.
