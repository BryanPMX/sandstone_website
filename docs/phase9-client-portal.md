# Phase 9.3 - Client Portal Development

## Development status

Implementation checkpoint reached.

This checkpoint records development work, not production
readiness or successful functional testing.

Branch: feature/client-portal

## 9.3A - Dashboard and profile

- Client dashboard quick actions.
- Profile completion indicator.
- Account settings improvements.
- Unsaved changes indicators.
- Discard changes controls.
- Profile input validation.
- Loading and error boundaries.

## 9.3B - Saved properties and discovery

- Saved property management improvements.
- Property discovery navigation.
- Bounded property retrieval.
- Saved property filtering and pagination.
- Preservation of listing identity protections.
- Unavailable listing handling.

## 9.3C - Showing management

- Showing request management improvements.
- Showing status presentation.
- Client showing authorization improvements.
- Showing request navigation.
- Cancellation safeguards.
- Appointment information and unavailable states.

## 9.3D - Assigned agent and journey

- Assigned agent information.
- Agent communication navigation.
- Client journey progress presentation.
- Journey milestone information.
- Unassigned agent and journey states.
- Account access protections.

## 9.3E - Documents and resources

- Document search and filtering.
- Document pagination.
- Client document access protections.
- PDF response safeguards.
- Document availability states.

## 9.3F - Messaging and notifications

- Explicit client communication authorization.
- Direct conversation ownership lookup.
- Message request validation.
- Notification filtering.
- Notification pagination with 50 records per page.
- Communication preference navigation.
- Existing message retry and receipt infrastructure.

## 9.3G - Navigation and responsive layouts

- Responsive sidebar improvements.
- Mobile menu scroll locking.
- Escape-key menu dismissal.
- Keyboard focus handling.
- Reduced-motion support.
- Skip-to-content navigation.
- Account-wide unread notification indicator.
- Responsive message history.
- Horizontal mobile conversation selector.
- Consolidated notification filters.
- Notification destination allowlist.
- Account-wide mark-as-read confirmation.

## Authorization boundaries

Client portal routes must require an authenticated,
authorized client account.

Client-specific records must remain restricted through
database policies and server-side authorization.

The presence of a navigation link does not grant
authorization to the destination.

Account suspension activation and invitation execution
remain disabled pending later security work.

## Outstanding limitations

- Full TypeScript, lint and production build verification.
- Browser and device compatibility verification.
- End-to-end client account workflows.
- Cross-role and cross-account isolation verification.
- Account suspension and session revocation verification.
- Review notification destinations across all consumers.
- Review mobile focus trapping and route transitions.
- Verify notification pagination after read-state changes.
- Verify conversation status values against database schema.
- Verify message pagination under concurrent new messages.
- Conversation selector remains limited to recent records.
- Unread indicators depend on server rendering and refresh.
- Verify saved listing identity and external provider behavior.
- Verify showing cancellation concurrency.
- Verify document access during assignment and account changes.
- Verify document response headers and storage authorization.
- Review accessibility, contrast and keyboard navigation.
- Review query efficiency with larger client datasets.

## External integrations

Existing MLS integration remains in place.

External email and SMS delivery remain disabled.

Marketing and automation execution remain disabled.

GoHighLevel production migration remains disabled.

No production deployment or hosted database changes
are authorized by this checkpoint.

## Verification schedule

Phase 10:
Personal and team feedback.

Phase 11:
Revisions, security verification, functional testing,
integration testing and production readiness assessment.

Phase 12:
Authorized production deployment and actual migration.

Phase 13:
Onboarding and launch.

## Repository handling

Preserve feature/client-portal.

Do not merge into main.

Do not commit or push without explicit authorization.

Do not include unrelated generated files in a future
checkpoint commit.

## Next development milestone

Phase 9.4 - Agent Portal Development.