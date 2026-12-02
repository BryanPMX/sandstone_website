# Sandstone Production Deployment Runbook

Status: Prepared for review. Deployment not authorized.

## Phase prerequisites

Phase 10:
- Personal interface review.
- Owner and agent feedback.
- Client workflow feedback.
- Prioritized revision list.

Phase 11:
- Resolve outstanding implementation requirements.
- TypeScript and lint verification.
- Production build verification.
- Database migration verification.
- Security and permission testing.
- Functional and integration testing.
- Accessibility and responsive testing.
- Backup and restoration rehearsal.
- Performance and resource verification.

Phase 12:
- Explicit production deployment approval.
- Approved migration and cutover plan.

## Deployment preparation

- Confirm production hosting platform.
- Confirm production domain and DNS ownership.
- Confirm production Supabase project.
- Confirm supported database and runtime versions.
- Confirm environment variable requirements.
- Confirm production provider credentials.
- Confirm expected operating costs.
- Confirm administrator access.
- Confirm maintenance and rollback windows.

The existing hosted development project must not
be treated as the production target automatically.

## Database preparation

- Review all 112 local migration files.
- Reconcile local and target migration history.
- Review privileged functions and table permissions.
- Review storage bucket policies.
- Review database role dependencies.
- Review index creation lock duration.
- Review database extension requirements.
- Capture a recoverable pre-deployment backup.
- Establish restoration and rollback procedures.

Do not blindly apply migrations to an existing
hosted database with a different migration history.

## Application deployment

After explicit approval:

1. Select the approved Git commit.
2. Configure production secrets.
3. Complete the approved database migration procedure.
4. Deploy the approved application build.
5. Configure production authentication redirects.
6. Verify protected portal access.
7. Verify public website and MLS compatibility.
8. Verify storage access.
9. Confirm execution controls remain disabled.
10. Review operational logs and errors.

## Activation restrictions

Application deployment does not authorize:

- Email delivery.
- SMS delivery.
- Marketing campaigns.
- Automation execution.
- Invitation delivery or provisioning.
- GoHighLevel import execution.

Each capability requires separate readiness review
and explicit activation approval.

## Rollback considerations

Application rollback and database rollback are
separate operations.

Reverting application code does not reverse
database schema changes or external provider actions.

Do not use destructive database reset commands
against production.

Use the approved recovery plan for incompatible
schema changes or data corruption.

## Current status

No production deployment performed.
No hosted database migrations applied.
No DNS changes performed.
No provider activation performed.