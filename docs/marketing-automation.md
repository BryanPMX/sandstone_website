# Sandstone Marketing Automation

## Phase 6A.1: Database foundation

The automation subsystem provides versioned workflows,
trigger definitions, workflow graphs, contact enrollments,
scheduled execution jobs, execution attempts and audit history.

It reuses the existing CRM contacts and communication records.

## Safety defaults

- Automation execution disabled.
- Marketing automation disabled.
- Development mode enabled.
- No scheduler installed.
- No automated provider requests.
- No direct authenticated database mutations.
- No direct service-role table access.

The communication subsystem remains independently disabled.

## Workflow versioning

Each workflow can have one draft version and one currently
published version.

Published workflow definitions and graph contents are immutable.
A published version may be retired without deleting its history.

Enrollments reference a specific workflow version.

Graph edges and execution jobs use composite foreign keys
to prevent references across unrelated workflow versions.

Publishing must eventually validate graph completeness,
supported configurations, reachable nodes and cycle prevention.

## Execution infrastructure

Events, enrollments and jobs have unique idempotency keys.

Execution attempts are tracked independently from jobs.

Future worker operations must implement atomic claims,
lease expiration, cancellation, retry limits and safe
recovery of ambiguous outcomes.

Communication actions must use the existing consent,
suppression and delivery infrastructure.

## Authorization

All automation tables use row-level security.

Owners can inspect permitted automation records.

Agents can inspect enrollments associated with contacts
they are authorized to access.

Sensitive event payloads, execution results and job lock
tokens are excluded from authenticated column grants.

Mutation RPCs and worker operations will be introduced
in subsequent implementation stages.

## Deferred verification

Full role-based testing, concurrency testing, provider
integration and database advisor review are reserved
for the comprehensive readiness phase.
## Phase 6A.2: Secure workflow operations

Authorized owners can create workflow definitions, update
workflow metadata, create draft versions, pause workflows,
and archive workflow history.

Workflow creation initializes a manual trigger, start node,
end node, and connecting edge.

Metadata updates require the expected revision number to
prevent overwriting concurrent changes.

Creating a new draft version copies the previous workflow
graph using newly generated node identifiers.

Published versions retain their immutable history.

Pausing preserves pending jobs and prevents new execution
once the worker implements workflow and enrollment state
checks.

Archiving cancels pending automation jobs and active
enrollments without deleting historical records.

Archiving does not recall or cancel communication records
that may have already been independently queued.

Active or uncertain execution jobs require resolution
before archival.

Future workers must acquire the workflow lock before
claiming or processing jobs.

No publication, activation, scheduling, or outbound
operations are provided by this implementation batch.

## Phase 6B.1: Workflow graph and publication

Draft graphs are replaced atomically using an expected
revision number.

Validation requires:

- Exactly one start step.
- At least one end step.
- Between two and 100 steps.
- At least one enabled trigger.
- Valid outgoing connections for each step type.
- True and false branches for conditions.
- No incoming connections to the start step.
- No outgoing connections from end steps.
- No cycles or unreachable steps.

Publication retires the previous published version and
preserves immutable version history.

Publishing always leaves the workflow paused.

The configuration publication gate currently permits
only manual triggers and start/end steps. Additional
configuration types will be enabled as their execution
handlers are implemented.

Client-side validation is advisory. Database validation
remains authoritative.

## Phase 6B.2: Owner workflow builder

Routes:

- /owner-portal/automation
- /owner-portal/automation/[id]

The owner portal supports workflow creation, metadata
updates, version selection, draft cloning, step editing,
trigger editing, branch connections, graph validation,
publication, pausing, and archival.

All reads use the authenticated owner session and RLS.
All mutations use the existing secure automation RPCs.

Graph edits are saved atomically with optimistic revision
checks. Published and retired versions are read-only.

Configuration objects currently use a JSON editor.
Dedicated configuration controls will follow as executable
step and trigger contracts are introduced.

No execution activation, provider delivery, or external
scheduler is introduced in this batch.

## Phase 6C.4: Visual condition configuration

The owner workflow builder includes a visual condition editor.

Features:

- Allowlisted condition fields
- Field-specific operators
- ALL and ANY matching
- Add and remove conditions
- Maximum 20 conditions
- Configuration validation feedback
- Advanced JSON configuration

Database publication validation remains authoritative.

The visual editor does not activate workflows or execute actions.

Start and end steps must retain empty configurations.
Unsupported action configurations remain blocked at publication.

## Phase 6D.1: Enrollment engine

Enrollment requires:

- Globally enabled execution outside development mode.
- An active workflow.
- A published and validated workflow version.
- A non-archived CRM contact.
- A matching enabled trigger.
- No conflicting active enrollment.
- Compliance with workflow reenrollment rules.

Enrollment and initial job creation are atomic.

Each enrollment is pinned to its published workflow version.
Event-based enrollment uses deterministic event idempotency.
Manual enrollment uses a request identifier.

The workflow row is locked before enrollment mutations.

Owner-only cancellation rejects processing and uncertain jobs.
Pending, retry, and blocked jobs are cancelled with the enrollment.

Cancellation does not yet revoke separately queued communications.
Communication-producing automation actions remain unavailable.

The enrollment helper is internal and cannot be invoked directly
by anonymous, authenticated, or service-role API clients.

No activation endpoint, event dispatcher, execution worker,
or external scheduler is introduced in this batch.

## Phase 6D.2: Event dispatcher

The event dispatcher processes bounded batches of pending CRM events.

Security and lifecycle protections:

- Global execution and development-mode gates.
- Service-role-only worker RPC.
- Private internal dispatcher.
- Transaction-scoped advisory lock.
- Row-level event locking.
- Workflow-level locking.
- Deterministic enrollment idempotency.
- Workflow activation timestamp.
- Published version timestamp boundary.
- Marketing-category execution gate.
- Archived contact protection.
- Restricted error codes.

Each event is processed transactionally. An exception rolls back
enrollment changes associated with that event before recording failure.

Events predating workflow activation or publication cannot enroll
contacts into that workflow.

Reactivation establishes a new activation boundary.

Events without a resolved contact are marked failed with
contact_resolution_required. Transaction contact resolution and
controlled event replay must be implemented separately.

Failed events are not automatically retried.

The dispatcher creates enrollments and initial jobs only.
It does not execute jobs or contact external providers.

No scheduler or workflow activation endpoint is introduced.

Execution and marketing remain disabled.

## Phase 6D.3: Job execution engine

The database worker supports:

- Start steps.
- Condition evaluation and true/false branching.
- End steps and enrollment completion.
- Version-pinned execution.
- Atomic next-job creation.
- Execution attempt history.
- Workflow, enrollment, and job locking.
- Shared dispatcher and execution advisory lock.
- Configured batch limits.
- Rolling hourly execution limits.
- Marketing-category restrictions.
- Archived contact protection.
- Restricted error codes and audit history.

Execution uses the contact's current permitted condition context
and the original enrollment event context.

Each step is processed within a database transaction.
No external network requests are performed.

Unsupported actions fail closed.

Failed steps terminate the enrollment and cancel remaining
pending or retry jobs. Automatic retries are not yet enabled.

The worker RPC is restricted to service-role access.
Internal execution functions are not directly exposed.

Delay steps, external communication actions, CRM mutations,
activation controls, and scheduler integration remain pending.

Execution and marketing remain disabled.

## Phase 6D.4: Persistent delays and worker entry point

Delay steps accept a configuration object containing exactly
one integer seconds property.

Supported range: 60 through 2592000 seconds.

Examples:

- One minute: {"seconds":60}
- One hour: {"seconds":3600}
- One day: {"seconds":86400}
- One week: {"seconds":604800}

The delay step completes atomically and schedules its successor
for a future timestamp. The enrollment enters waiting status.

The existing due-job filter prevents premature execution.
The waiting state and timestamps persist across restarts.

A server-only automation worker coordinates event dispatch
and job processing through service-role RPCs.

Both environment and database execution gates must permit
processing. Environment flags default to disabled.

No external scheduler, public worker endpoint, recurring trigger,
or live activation is installed by this batch.

## Automated CRM actions

Published workflows support create_task and update_contact
steps with validated, restricted configurations.

Task creation uses the existing agent_tasks table and the
contact's assigned active agent. Client assignments must
match when a linked client account exists.

Contact updates are limited to supported status and
contact-type values. Identity, permissions, assignments,
financial information and contact destinations cannot be
modified through these actions.

Each action has a job-specific receipt. CRM mutations,
receipts, audit entries and workflow progression occur
within the executor's transactional action boundary.

Automation-generated contact updates are excluded from
contact event capture when the internal execution marker
matches a processing contact-update job.

Execution and marketing remain disabled by default.
Positive execution, concurrency and authorization tests
are required before production activation.

## Automated communication execution

Email and SMS executor branches prepare transactional drafts
using approved, version-pinned templates and recipient consent.

Each prepared communication is linked to its originating job
and execution record.

Automated drafts cannot enter the communication delivery queue
until a controlled release mechanism is implemented.

Cancelled or failed enrollments cancel their prepared drafts.
Archived workflows cancel all remaining prepared drafts,
including drafts from previously completed enrollments.

Communication workflow publication remains restricted pending
release safeguards and configuration validation.

Automation execution and outbound delivery remain disabled.

## Controlled communication release

Automation settings include a dedicated
communication_release_enabled flag, disabled by default.

The internal release authorization function checks
workflow status, enrollment status, completed execution,
template identity and version, message content, current
recipient destination, consent and delivery settings.

Transactional email and SMS workflow configurations
can be published using active, version-matched templates.

Publication does not activate automation or delivery.

The unconditional automated queue guard remains installed.
Controlled queue insertion and worker enforcement are
required before automated communication release.

Marketing delivery remains prohibited.

## Automation delivery queue integration

An internal release operation can transition eligible
automated transactional drafts into the existing
communication delivery queue.

The queue guard requires automation release authorization.
The communication worker preflight independently checks
automation authorization before provider submission.

Cancelled or failed enrollments and archived workflows
cancel associated drafts and pending or retry deliveries.

Processing or submitted communications are not represented
as successfully recalled. Provider submissions cannot
be guaranteed reversible.

No automatic release scheduler or public release endpoint
is installed by this migration.

All execution and delivery settings remain disabled.
Positive-path and concurrent cancellation testing are
required before activation.

## Delivery lifecycle enforcement

Enrollment cancellation and failure invoke automated
communication cleanup through database triggers.

Workflow archival invokes cleanup for its enrollments.

A bounded, service-role-only release processor evaluates
eligible transactional drafts through the controlled
release operation.

The release processor remains disabled by default.
No scheduler, provider submission or live activation
is performed by this migration.

Positive-path delivery and concurrent lifecycle tests
remain required before production activation.

## Workflow lifecycle controls

Owner-authorized operations support workflow activation,
resume, manual enrollment, safe execution limits and
emergency automation shutdown.

Activation requires a published and validated workflow
version and does not enable global execution.

Manual enrollment requires global execution permission,
an active workflow and an eligible manual trigger.

The server-only automation worker supports dispatch,
job execution and controlled communication release.

Communication release additionally requires the
AUTOMATION_COMMUNICATION_RELEASE_ENABLED environment flag.

All global execution and delivery settings remain disabled.
No production scheduler or live activation is installed.

Emergency shutdown prevents new automation execution
and release authorization. It cannot recall an external
provider request that has already been submitted.

## Execution boundaries and worker invocation

Global execution has an activation timestamp.

Historical pending events captured before that timestamp
cannot create new workflow enrollments. They are retired
in bounded batches when authorized processing resumes.

New transaction status events resolve their contact
through the existing CRM opportunity relationship.

The internal POST endpoint is:

/api/internal/automation/run

It requires a separate endpoint-enable flag and a
server-only bearer secret of at least 32 characters.

The endpoint is disabled by default. The automation
worker and database execution gates remain independent.

No scheduler has been configured. No live provider
requests are performed by this endpoint.

## Segmentation and campaign foundation

Reusable CRM segments support validated contact conditions.

Campaign drafts reference an audience segment, communication
channel and versioned communication template.

Campaign snapshots preserve audience configuration and
recipient eligibility at preparation time.

Audience preview evaluates current destination availability
and explicit marketing consent, including suppression and
opt-out protections.

Preview counts are contact counts, not deduplicated
destination counts.

All four tables enforce owner-only reads through RLS.
Direct application writes are prohibited.

Campaign preparation and management operations are added
separately. No campaign delivery or queue insertion
operation is installed.

## Secure segment and campaign management

Owner-authorized RPCs support segment creation,
editing and archival.

Campaign operations support draft creation, editing,
preparation, cancellation and archival.

Preparation preserves the segment configuration,
template version, template content and recipient
eligibility results.

Eligible contacts sharing a normalized destination
are deduplicated deterministically.

Preparation is limited to 10000 matched contacts.
Larger preparations are rejected atomically.

Recipient eligibility is a historical snapshot and
must be evaluated again before any future delivery.

Campaign preparation does not create communication
records, queue messages or contact external providers.

Campaign schedules are planning metadata only.
Marketing delivery remains disabled.

## Automation portal interfaces

The owner portal supports workflow activation and resumption,
manual enrollment, enrollment cancellation, execution history,
event history, administrative audit, safe execution limits,
and emergency shutdown.

The agent portal provides read-only enrollment visibility
for assigned CRM contacts using authenticated sessions and RLS.

Agents cannot administer workflows, campaigns, execution
settings or worker operations through the automation interface.

Global execution activation is intentionally unavailable.
Dashboard lists are bounded and require pagination for
larger production datasets.

## Audience previews and CRM navigation

Owners can preview existing segments for email or SMS.
Preview results expose aggregate audience counts only.

Owner and agent CRM contact pages include shortcuts to
their respective automation enrollment dashboards.

These shortcuts do not grant additional database permissions.
Agent enrollment visibility remains assignment-scoped.
