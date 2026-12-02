# Phase 9.6 - CRM Development

## Implemented in this batch

- Owner contact sorting by creation date and name.
- Individual employee assignment filtering.
- Filter preservation across contact pagination.
- Contact pagination boundary handling.
- Large contact selector guidance for lead creation.
- Centralized CRM operations navigation.

## Existing infrastructure retained

- Contacts and contact lifecycle management.
- Leads and lead conversion.
- Opportunities and pipeline stages.
- Transactions and deadlines.
- Contact assignments and ownership.
- Contact activity and follow-ups.
- Contact archiving.
- Existing authenticated server operations and RLS.

## Outstanding implementation

- Native custom field management and validation.
- Duplicate review and safe merge operations.
- Bulk management with authorization and concurrency protection.
- Contact tag administration completeness.
- Large dataset contact selection.
- Activity and related record pagination.
- Pipeline scalability.
- Transaction and assignment concurrency review.

Do not merge duplicate records automatically.
Do not change contact ownership or permissions through navigation.
Do not activate migration or outbound communication.

## Batch 9.6-9.7C

Owner-only duplicate review is implemented.

Matching rules:

- Trimmed, lowercase email addresses.
- Explicit international telephone numbers.
- Ten-digit North American telephone numbers.
- Eleven-digit North American numbers beginning with 1.

All contact statuses are included in review.

Matching groups are candidates, not confirmed duplicates.
A contact can appear in multiple matching groups.

No merge, deletion, ownership change or consent mutation
is performed.

Review is limited to 10,000 contacts and uses bounded
offset retrieval. It is not a transactional snapshot.

Database-side duplicate matching and safe merge
operations remain outstanding.