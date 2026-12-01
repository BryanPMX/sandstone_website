# Analytics and Reporting

## Authorization

Owner and agent reporting use authenticated server sessions.
The database independently validates the requested reporting scope.

Agent reports never return financial aggregates.
Agent CRM data is restricted to currently authorized assignments.
Personal communication metrics are restricted to communications
created by the authenticated agent for authorized contacts.

## Reporting definitions

- Reporting timezone: America/Denver.
- Default reporting period: 30 calendar days.
- Maximum date difference: 366 days.
- Date ranges include the entire selected ending day.
- Total contact, lead and opportunity counts represent current records.
- New record counts use creation timestamps.
- Task completion rates use tasks created within the selected period.
- Communication statistics use outbound records created in the period.
- Financial volume uses recorded final sale prices and actual close dates.
- Gross commission is not equivalent to net business revenue.
- Missing financial amounts and undefined rates remain null.
- Agent attribution uses current assignments, not historical ownership.

## Remaining implementation

- Owner and agent reporting dashboards.
- Detailed transaction and conversion reports.
- Agent performance comparisons.
- Advanced reporting filters.
- CSV exports.
- Campaign and audience reporting.
- Historical attribution and metric lifecycle definitions.
- Comprehensive authenticated authorization verification.

## Advanced reporting

The advanced analytics RPC provides:

- Lead conversion by acquisition source.
- Opportunity wins and losses by closing date.
- Pipeline outcome comparisons.
- CRM activity counts.
- Owner-only transaction inventory and monthly financial totals.
- Owner-only agent performance comparisons.
- Brokerage-wide campaign preparation and audience snapshots.
- Brokerage-wide monthly CRM contact acquisition.

Date and agent filters are applied by the server.
Lead-source, pipeline, transaction-status and communication-channel
section filters operate on authorized aggregate results in the browser.

CSV exports include all authorized aggregate rows for the selected
date range and agent, regardless of individual section filters.

Agent attribution uses current contact assignments rather than
historical assignment snapshots.

Lead conversion is a current-status cohort measurement, not a
historical point-in-time conversion calculation.

Campaign snapshot counts may include repeat recipients.
Campaign preparation and eligibility are not actual delivery.
CRM contact acquisition is not marketing subscriber growth.

Gross commission is not net brokerage revenue.

Authenticated role isolation, reporting reconciliation, advisor
review and runtime verification remain required before release.