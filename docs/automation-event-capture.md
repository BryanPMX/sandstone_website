# Sandstone Automation Event Capture

## Purpose

The automation event capture layer records CRM changes for
future workflow enrollment and execution.

## Supported CRM events

- contact_created
- contact_updated
- lead_created
- lead_status_changed
- transaction_status_changed

## Architecture

CRM changes create automation events through private PostgreSQL
AFTER triggers within the originating database transaction.

Events are stored in public.automation_events.

Each event contains:

- Unique event key
- Event type
- Contact reference when directly available
- Source entity type
- Source entity identifier
- Versioned, restricted JSON payload
- Event occurrence timestamp
- Processing status

A rolled-back CRM transaction also rolls back its automation events.

## Privacy

Event payloads exclude:

- Email addresses
- Phone numbers
- Contact names
- Private CRM notes
- Property addresses
- Contract prices
- Sale prices
- Commission amounts

Contact updates record changed field names rather than copying
personal contact information into event payloads.

## Execution safety

Event capture does not enroll contacts, create jobs, execute
workflows, send emails, or send SMS messages.

Automation execution remains disabled.

Marketing automation remains disabled.

Development mode remains enabled.

## Transaction events

Transaction status events contain an opportunity reference.
Contact resolution must be performed by the enrollment engine.

Unresolved transaction events must not create enrollments.

## Event identity

Each captured database change receives a unique event key.
Future event processing must be idempotent using the event ID.

Repeated genuine CRM changes may generate separate events.

## Operational requirements

Before enabling automation:

- Implement trigger and condition evaluation.
- Establish a workflow activation boundary.
- Reject historical events predating workflow activation.
- Implement enrollment and reenrollment protection.
- Implement job execution and retry controls.
- Prevent automation-generated event feedback loops.
- Establish event retention and backlog management.
- Complete communication consent enforcement.
- Complete security and integration testing.

No historical CRM events are backfilled by this migration.
## Trigger matching and conditions

Conditions use a restricted JSON configuration containing
a match mode of all or any and between 1 and 20 conditions.

Supported operators:

- equals
- not_equals
- exists
- missing
- contains

Only explicitly allowlisted CRM and event fields are supported.
Email and phone conditions expose availability, not actual values.
Financial fields, private notes, and arbitrary SQL are prohibited.

Missing context does not satisfy negative comparisons.

Contact conditions use current CRM values.
Event conditions use the captured event payload.

Workflow publishing supports manual and captured CRM triggers,
start steps, end steps, and validated condition steps.

Scheduled triggers, segment triggers, and action steps remain
restricted until their execution infrastructure is implemented.

Publishing a workflow does not activate it.

Transaction events must resolve to an authorized contact before
their condition context can be constructed.
