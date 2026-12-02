# Phase 9.7 - Communications Development

## Implemented in this batch

- Communication history data-layer purpose filtering.
- Communication history chronological sorting support.
- CRM operations shortcuts to communication administration.

## Existing infrastructure retained

- Transactional email and SMS drafts.
- Communication history pagination.
- Message templates.
- Destination-specific consent.
- Opt-out and suppression safeguards.
- Resend and Twilio provider infrastructure.
- Signed webhook infrastructure.
- Channel-specific queue claims.
- Delivery status records.
- Retry and uncertain-delivery handling.
- Database-controlled delivery rate limits.

## Outstanding implementation

- Purpose and order filters are implemented in the shared history UI.
  Verify route parameter forwarding and runtime behavior in Phase 11.
- Paginate the suppression register and consent histories.
- Complete unsubscribe enforcement before marketing delivery.
- Review queue recovery and uncertain provider submissions.
- Review webhook replay and concurrency protection.
- Complete provider configuration and readiness documentation.
- Verify consent and suppression enforcement end to end.

## Activation restrictions

Outbound email and SMS remain disabled.
Marketing delivery remains disabled.
Automation execution remains disabled.
No provider requests or live messages are authorized.

Existing consent and suppression controls must remain authoritative.
A CRM contact record does not establish communication consent.

## Batch 9.6-9.7B

- Shared owner and agent communication history filters.
- Transactional and marketing purpose selection.
- Newest-first and oldest-first ordering.
- Existing Object.entries pagination preserves all filters.
- Bounded communication pagination.
- Deterministic consent and opt-out history ordering.
- Communication readiness administration.
- Explicit development-mode delivery guidance.

The readiness page is a requirements checklist, not a live provider
health monitor or authorization mechanism.

No provider configuration or delivery controls were changed.
Consent and opt-out histories remain bounded to 100 records.

## Suppression register pagination

Batch 9.6-9.7C adds:

- Fifty suppression records per page.
- Exact matching-record counts.
- Deterministic chronological ordering.
- Channel, status and destination filter preservation.
- Bounded pagination.

Existing suppression creation and lifting operations
are unchanged.

Consent, opt-out and provider restrictions remain
authoritative. No delivery settings were modified.

Pagination is offset-based and limited to 10,000 pages.
Consent-history pagination remains outstanding.

## Phase 9 delivery preflight enforcement

Delivery preflight independently checks active destination
opt-outs and suppressions in addition to existing consent,
provider, destination, queue lease and automation release
requirements.

Only outbound transactional messages are eligible.
Marketing delivery remains explicitly blocked.

These checks do not activate communication providers.

An external provider request already submitted cannot be
recalled by a subsequent database restriction. Concurrent
delivery and opt-out scenarios require Phase 11 verification.

### Unsubscribe activation requirements

- Atomic token redemption.
- Existing destination-level opt-out integration.
- Token expiration and replay protection.
- No state changes from ordinary GET requests.
- Safe public confirmation and POST endpoints.
- No recipient information disclosed in public responses.
- Rate limiting and abuse protection.
- Marketing email footer and unsubscribe headers.
- Provider and compliance approval before activation.

### Bulk CRM execution requirements

Bulk requests remain preparation-only.

Execution must reuse private.crm_manage_contact rather
than directly modifying CRM contact records.

Required safeguards include:

- Fresh owner authorization.
- Explicit execution confirmation.
- Expected contact revision checks.
- Deterministic processing and lock ordering.
- Bounded execution batches.
- Per-contact outcomes.
- Duplicate execution prevention.
- Preservation of linked client assignments.
- Preservation of consent and suppression restrictions.
- Audit history and conflict recovery.

Automatic contact merging and destructive bulk deletion
remain unsupported.

Dedicated functional and security testing is deferred
to Phase 11.
