# Sandstone Real Estate Group - Platform Architecture

## Application stack

- Next.js application architecture.
- React and TypeScript.
- Tailwind CSS.
- Lucide icons.
- Supabase authentication.
- PostgreSQL database.
- Supabase storage.
- Database row-level security.
- Server-side authorization.
- Docker-based local development.
- GitHub source control.

## Public website

Existing public website, property listings,
MLS integration, agent profiles and public
lead collection remain part of the platform.

## Client portal

Provides infrastructure for:

- Client dashboard.
- Account and profile management.
- Assigned agent information.
- Saved properties.
- Showing requests.
- Real estate journey.
- Private documents.
- Messaging.
- Notifications.
- Communication preferences.

## Agent portal

Provides infrastructure for:

- Agent dashboard.
- Assigned clients.
- CRM contacts and leads.
- Opportunities and pipelines.
- Transactions.
- Tasks and follow-ups.
- Calendar and showings.
- Client journeys.
- Documents.
- Messaging and notifications.
- Analytics.
- Account settings.

## Owner portal

Provides infrastructure for:

- Business administration.
- Agent account management.
- Client oversight.
- CRM administration.
- Financial and transaction reporting.
- Communications.
- Marketing and automation.
- Analytics.
- GoHighLevel migration.
- Audit history.
- Account administration.

## Database architecture

Authorization combines application-level
session checks, database permissions,
row-level security and controlled RPCs.

Privileged database functions require
individual authorization review.

The database migration directory is the
versioned schema change history.

## Communication architecture

Resend and Twilio integration infrastructure
supports controlled transactional messaging,
provider webhooks, communication history,
consent, suppression and queue processing.

Live execution remains disabled.

## Automation architecture

Workflow definitions, versioning, event
capture, enrollment, scheduling foundations,
segment membership and campaign preparation
are represented in the application and database.

Additional integration and verification are
required before activation.

## Migration architecture

GoHighLevel migration infrastructure includes
staging, mapping, validation, duplicate review,
approval, controlled execution, audit history,
reconciliation and rollback safeguards.

Actual source exports have not been reconciled.

Execution remains disabled.

## Security boundaries

- Public website access.
- Authenticated client access.
- Assigned agent access.
- Owner administrator access.
- Restricted server credentials.
- Private document storage.
- Controlled internal worker endpoints.
- Signed external webhooks.

The presence of these boundaries does not
establish that every authorization path has
been comprehensively verified.

## Deployment architecture

Production hosting, database target, provider
configuration, monitoring and backup policies
require confirmation before deployment.