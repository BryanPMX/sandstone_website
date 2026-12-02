# Phase 9 - Automation Scheduling

## Implemented database foundation

- Independent disabled-by-default execution controls.
- Version-pinned schedule definitions.
- One-time and interval schedule representations.
- Schedule revision tracking.
- Unique scheduled-run receipts.
- Bounded attempt counters.
- Claim identity and processing timestamps.
- Segment membership state.
- Segment membership generation tracking.
- Version-specific segment entry receipts.
- Private tables with RLS and restricted grants.

## Execution restrictions

Scheduled triggers remain disabled.
Segment triggers remain disabled.
Campaign execution remains disabled.
Global automation execution remains disabled.
Marketing delivery remains disabled.
Development mode remains enabled.

No scheduler or automatic execution process is installed.

## Remaining implementation

- Validate segment references and configuration revisions.
- Owner-authorized schedule management.
- Workflow publication integration.
- Segment evaluation and membership transitions.
- Initial membership baseline without historical enrollment.
- Activation boundary enforcement.
- Bounded schedule claiming.
- Expired claim recovery.
- Schedule misfire handling.
- Enrollment engine integration.
- Campaign delivery lifecycle.
- Consent and suppression revalidation.
- Retention and operational monitoring.

The new tables do not independently authorize workflow
enrollment, queue insertion or provider delivery.

Phase 11 must verify authorization, concurrency,
idempotency, recovery and execution behavior.

## Owner schedule management

Owners can prepare disabled schedules against published
workflow versions, list schedules and cancel prepared
schedules using expected revisions.

Schedule preparation does not create enrollments or jobs.
Cancellation refuses unresolved processing or uncertain runs.

The preparation interface accepts explicit UTC timestamps
and displays recorded times in Mountain Time.

Published version selection is limited to 500 records.
The schedule directory uses 50 records per page.

Audience selection, trigger configuration validation,
schedule claiming, execution, recovery and segment membership
evaluation remain outstanding.

No activation endpoint is provided.

## Schedule processing safeguards

Internal schedule materialization infrastructure includes:

- Bounded processing batches of up to 100 schedules.
- Shared transaction locking with schedule cancellation.
- Published version and active workflow eligibility.
- Unique scheduled occurrence receipts.
- One-time schedule consumption.
- Fixed-interval advancement.
- A 15-minute overdue occurrence tolerance.
- No unlimited historical occurrence replay.
- Stale processing quarantine rather than automatic retry.

The materialization function creates pending schedule
receipts only. It does not create workflow enrollments,
execute workflow actions or deliver communications.

Segment-bound schedules are excluded until audience
validation and segment integration are implemented.

Application roles cannot invoke the internal processing
or recovery functions.

Database constraints prohibit enabling extended execution
controls during development. A separate reviewed migration
will be required before activation.

A database trigger additionally prohibits enabled
schedule definitions.

No scheduler, cron job or worker is installed.

Remaining requirements include global execution control
integration, activation boundary validation, campaign
lifecycle integration, segment membership evaluation,
claiming, enrollment processing, recovery interfaces
and execution audit history.

The 15-minute misfire tolerance is a provisional
development policy requiring operational approval.

Dedicated verification remains deferred to Phase 11.

## Segment membership safeguards

Segment membership infrastructure now includes:

- Foreign key validation for segment references.
- Active segment and contact eligibility.
- Expected segment configuration revisions.
- Initial membership baselines.
- Revision-change baselines.
- Membership entry and exit transitions.
- Monotonically increasing membership generations.
- Serialized membership state changes.
- Membership query indexes.

Existing members are not automatically enrolled when
a segment is first evaluated or its configuration changes.

Internal membership functions remain inaccessible to
application roles and gated by disabled execution controls.

Segment entry preparation checks membership state,
workflow publication, workflow status and trigger type.

It intentionally refuses receipt creation until exact
segment-to-trigger configuration binding is implemented.

A trigger type alone is not sufficient to establish
a workflow's intended audience.

Scheduled workflow preparation now requires an enabled
scheduled trigger on the selected workflow version.

## Outstanding automation and campaign requirements

- Integrate the existing segment evaluator.
- Validate exact segment-to-trigger bindings.
- Make membership transitions and entry receipts atomic.
- Prevent stale evaluator results.
- Prevent baseline observations from becoming entry receipts.
- Connect schedule and segment receipts to enrollment.
- Integrate global execution controls.
- Implement campaign scheduling and cancellation safeguards.
- Implement campaign recipient recovery.
- Revalidate consent and suppression before delivery.
- Complete activation and operational approval procedures.

Campaign execution remains prohibited by the extended
development-only database constraint.

No campaign delivery implementation is activated by
this migration.

Dedicated verification remains deferred to Phase 11.

## Campaign scheduling infrastructure

Campaign scheduling records are separate from existing
campaign lifecycle states and recipient snapshots.

Implemented safeguards include:

- Campaign and snapshot foreign keys.
- Campaign revision validation.
- Active segment validation.
- Segment revision capture.
- Future scheduling timestamps.
- One prepared schedule per campaign.
- Revision-aware schedule cancellation.
- Campaign configuration change invalidation.
- Segment configuration change invalidation.
- Preparation and cancellation audit integration.

Campaign schedule mutation functions remain ungranted.

Before granting access, the snapshot revision contract
must be reconciled with campaign preparation revisions.

The latest snapshot check alone does not prove that
a snapshot matches the current campaign configuration.

Additional outstanding requirements:

- Template revision revalidation.
- Atomic snapshot eligibility reconciliation.
- Recipient-level execution receipts.
- Recipient claim and recovery lifecycle.
- Consent and suppression revalidation.
- Campaign scheduling interface.
- Campaign cancellation during processing.
- Provider delivery integration.
- Global activation and operational safeguards.

No marketing delivery or campaign execution is enabled.