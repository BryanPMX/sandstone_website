# Phase 9 - Historical Analytics

## Implemented

- Prospective CRM assignment change capture.
- Previous and new assignment identifiers.
- Assignment change timestamps.
- Actor attribution where an authenticated actor exists.
- Owner-only aggregate assignment change reporting.
- Explicit historical capture coverage boundary.
- Mountain Time reporting periods.
- Consistent closed-transaction filtering in the
  analytics overview and advanced financial reporting.

## Reporting limitations

Existing assignment history is not fabricated or backfilled.

Historical assignment capture starts when the migration
is applied to the relevant environment.

Existing analytics reports continue to use current
assignment attribution until historical attribution
integration is completed.

The assignment change report measures captured events,
not reconstructed historical ownership.

Contact deletion cascades to assignment history.
Consequently, the coverage indicator does not guarantee
that deleted contact history remains available.

Gross commission is not net brokerage revenue.
Transaction volume is not brokerage revenue.

No unsupported financial estimates are introduced.

## Remaining implementation

- Historical attribution integration with CRM reports.
- Assignment history reporting interface.
- Historical lead and opportunity lifecycle attribution.
- Subscriber consent event reporting.
- Net brokerage revenue when supporting financial data exists.
- Export integration.
- Retention and deletion policy review.

All new reporting behavior requires Phase 11 verification.

## Owner assignment reporting interface

The owner portal now includes a date-filtered assignment
event report with capture coverage information.

The report distinguishes assignments, reassignments,
unassignments and newly captured contacts.

This is brokerage-wide reporting. Existing agent-filtered
analytics are unchanged.

Historical transaction attribution and assignment report
CSV export remain outstanding.

## Assignment history CSV export

An owner-authorized CSV export is available for the
selected assignment reporting period.

The export contains aggregate counts, reporting dates,
capture coverage and explicit attribution limitations.

Responses use private no-store caching, attachment
disposition and CSV formula-injection protection.

No contact identifiers, recipient addresses or private
contact notes are included.

Historical sales attribution and agent-specific
assignment history reporting remain outstanding.

## Campaign preparation analytics

An owner-only report summarizes campaign schedules
created during a selected Mountain Time date range.

Metrics distinguish prepared, cancelled, invalidated
and overdue prepared schedules.

These are current-state counts for a creation-date
cohort, not historical status reconstruction.

The report does not represent delivered messages,
marketing conversions, revenue or return on investment.

Schedule mutation remains disabled for application users.
Empty results are expected until authorized preparation
is implemented and made available.

Subscriber growth, historical financial attribution,
campaign delivery analytics and campaign report export
remain outstanding.

## Campaign preparation CSV export

An owner-authorized CSV export is available for
campaign preparation analytics.

The export includes aggregate schedule counts,
reporting dates and explicit reporting limitations.

Responses use private no-store caching, attachment
disposition and CSV formula-injection protection.

No recipient destinations, contact identifiers
or private customer information are exported.

Campaign preparation CSV export is implemented.
Dedicated verification remains outstanding.