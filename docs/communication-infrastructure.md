# Sandstone Communication Infrastructure

## Architecture

CRM contact
  -> authorized communication draft
  -> consent and destination validation
  -> scheduled communication queue
  -> server-side delivery worker
  -> immediate database preflight
  -> provider adapter
  -> delivery attempt recording
  -> provider webhook reconciliation

## Providers

- Email: Resend
- SMS: Twilio (pending implementation)

## Development defaults

- Outbound delivery disabled.
- Email delivery disabled.
- SMS delivery disabled.
- Marketing delivery disabled.
- Development mode enabled.
- No automatic worker schedule.
- No public worker execution endpoint.

Both environment configuration and database
configuration must authorize delivery.

## Credentials

All provider credentials are server-only.

The communication database client requires:

- NEXT_PUBLIC_SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY

Never expose the service role key to the browser.

See .env.communications.example for provider settings.

## Delivery handling

Accepted provider requests are not treated as
confirmed recipient deliveries.

Explicit rate-limit rejections may be retried.

Ambiguous provider responses, network failures
and expired processing claims are quarantined
as uncertain.

An accepted provider request must never be
automatically repeated because database result
persistence failed.

## Worker limits

- Default batch: 5 messages.
- Maximum batch: 10 messages.
- Database-controlled hourly attempt limit.
- Database-controlled retry limits.
- Five-minute processing claim lifetime.

## Pending implementation

- Signed provider webhooks.
- Provider event reconciliation.
- Marketing unsubscribe enforcement.
- Channel-specific worker claims.
- Twilio delivery and inbound SMS.
- Owner and agent communication interfaces.
- Owner configuration controls.
- Scheduled worker execution.
- Comprehensive Phase 9 verification.

No real communication delivery is authorized
during development.
## Resend webhook infrastructure

Endpoint: POST /api/webhooks/resend

The endpoint requires a configured RESEND_WEBHOOK_SECRET.

Requests are verified using the raw request body,
Svix event ID, timestamp and HMAC-SHA256 signature.

The webhook rejects expired signatures and limits
request bodies to 256 KiB.

Provider event identifiers are unique, preventing
duplicate event ingestion.

Unmatched events remain pending until the associated
provider message identifier becomes available.

Permanent bounces and spam complaints create
destination-level suppression records.

Full provider payloads are not retained.

The webhook does not initiate outbound communication.

Marketing delivery remains disabled until compliant
unsubscribe enforcement is implemented.

Provider account configuration and live webhook
registration are deferred until explicitly authorized.

## Twilio SMS provider

The SMS integration uses Twilio Programmable Messaging
through a Messaging Service.

Outbound API requests use server-only API credentials.

The account authentication token is reserved for signed
webhook validation.

Telephone numbers are normalized into international
E.164-style format before provider submission.

Ten-digit domestic telephone numbers default to +1.

SMS bodies are limited to 1600 UTF-16 code units.
This is an application safety limit, not a segment
or billing calculation.

Ambiguous delivery failures are quarantined as uncertain.
They must not be automatically repeated because Twilio
message creation is not protected by our database
idempotency key.

SMS marketing remains explicitly blocked.

The SMS provider requires independent delivery readiness
authorization in addition to existing outbound settings.

The registered provider remains disconnected from
worker execution until channel-specific queue claims
and SMS webhook handling are implemented.

Production account setup, messaging registration,
sender acquisition and compliance approval are deferred.

## Channel-specific queue processing

The worker now claims messages by communication channel.

Email claims are restricted to Resend.
SMS claims are restricted to Twilio.

The unrestricted legacy claim RPC has been retired.

Both channels share the database-controlled hourly
delivery attempt limit.

Only transactional messages are eligible for claims.

Marketing messages remain queued until marketing
delivery infrastructure is completed.

The worker supports round-robin channel selection
within its existing bounded batch size.

SMS execution remains explicitly disabled in code
until inbound SMS and signed callbacks are implemented.

All existing database consent, destination, suppression
and preflight authorization controls remain required.

## Twilio webhook infrastructure

Inbound endpoint:
POST /api/webhooks/twilio/inbound

Delivery status endpoint:
POST /api/webhooks/twilio/status

Webhook signatures use the configured exact HTTPS URL,
sorted form parameters and the account authentication
token.

Incoming messages are deduplicated using MessageSid.

A message is associated with a CRM contact only when
the sender matches exactly one active contact.

Unknown and ambiguous senders remain unassigned.

STOP requests create destination-level opt-out and
suppression protection.

START and UNSTOP do not automatically restore consent.

Delivery callbacks are retained until the matching
outbound communication record becomes available.

The application does not generate automatic SMS replies.

Media attachments are not downloaded or stored.

The SMS worker safety gate remains disabled pending
security, compliance and provider readiness verification.

## CRM communication integration

Owner and agent CRM contact-detail pages provide direct links to:

- The communication composer with the contact preselected.
- Communication history filtered by contact.

These links do not grant additional database permissions.
Existing authenticated sessions, CRM assignment restrictions,
communication RLS policies and secure RPCs remain authoritative.

The composer supports transactional drafts and active
transactional templates. Outbound delivery remains disabled
by default.

## Owner consent administration

The owner Communication Center includes a consent management
interface accessible directly from CRM contact profiles.

Consent changes use the existing owner-authorized consent RPC.
Recipient opt-outs use the existing secure opt-out RPC.

Consent grants require documented evidence and staff attestation.
A CRM contact record is not evidence of consent.

Stored preferences are informational and are not a guarantee of
delivery eligibility. Destination-specific consent, suppressions,
opt-outs, provider restrictions and global delivery controls
remain authoritative.

Consent grants do not lift existing suppressions or opt-outs.
Consent evidence is not exposed by the history page.
History lists are bounded to 100 records per category.

Marketing delivery remains disabled. Documented verbal
authorization is a record category, not a determination that
verbal consent satisfies applicable marketing requirements.

## Destination-wide suppression management

The owner Communication Center provides a suppression register
with destination search, channel filters and active/lifted status
filters.

Owner-created manual suppressions apply across CRM contacts,
including destinations without an associated contact.

The secure creation RPC normalizes the destination, serializes
changes using a destination advisory lock, records an audit
entry and blocks matching pending or retrying deliveries.

The lifting RPC accepts only active owner-created manual
restrictions and requires a documented justification.

Recipient opt-outs, hard bounces, complaints and provider
restrictions cannot be lifted through these operations.

Lifting a manual suppression does not restore consent, remove
other restrictions, requeue messages or activate delivery.

An already-submitted provider request cannot be recalled
through suppression management. Worker preflight reduces,
but cannot eliminate, cross-network delivery races.

The register displays up to 200 matching records. Summary
counts represent suppression records, not unique destinations.
