# Production Provider Activation

All external delivery remains disabled.

## Resend email

Before activation:

- Confirm approved sending domain.
- Confirm domain verification and DNS records.
- Confirm sender identities.
- Configure restricted server-side API credentials.
- Configure production webhook destination.
- Configure webhook signing secret.
- Verify signature and replay protection.
- Verify bounce and complaint handling.
- Verify suppression and consent enforcement.
- Confirm provider limits and operating costs.

## Twilio SMS

Before activation:

- Confirm account and sending identity.
- Confirm applicable registration requirements.
- Confirm approved messaging use cases.
- Configure restricted server-side credentials.
- Configure inbound message webhook.
- Configure delivery status webhook.
- Verify request signature validation.
- Verify STOP and opt-out behavior.
- Verify suppression enforcement.
- Confirm provider limits and operating costs.

## Marketing

Marketing activation additionally requires:

- Approved consent collection.
- Verified unsubscribe behavior.
- Approved templates and sender identity.
- Recipient eligibility reconciliation.
- Suppression enforcement.
- Campaign approval procedures.
- Applicable compliance review.

Transactional permission does not automatically
establish marketing permission.

## Worker and scheduler requirements

Before scheduling production workers:

- Confirm exact endpoint contracts.
- Confirm authenticated invocation mechanism.
- Confirm request limits.
- Confirm distributed concurrency safeguards.
- Confirm lease expiration and recovery behavior.
- Confirm retry and uncertain-delivery handling.
- Confirm idempotency and duplicate prevention.
- Confirm monitoring and emergency shutdown procedures.

Do not assume process-local locks provide
distributed worker coordination.

## Activation sequence

Each capability requires independent approval.

1. Verify configuration.
2. Verify authorization.
3. Verify consent and suppression behavior.
4. Verify provider failure handling.
5. Complete approved controlled testing.
6. Obtain activation approval.
7. Enable only the approved capability.
8. Monitor initial operations.

No provider credentials were changed.
No live messages were sent.
No production scheduler was configured.