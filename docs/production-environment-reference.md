# Production Environment Reference

Generated from application source references and
existing environment example files.

No environment secret values are included.

This is a configuration inventory, not proof
that production configuration is complete.

## Configuration rules

- Keep production credentials separate from development.
- Never commit actual environment secrets.
- Never expose privileged credentials through NEXT_PUBLIC variables.
- Use the deployment platform's secret manager.
- Review every variable before production activation.
- Keep outbound execution controls disabled.
- Confirm provider account ownership and permissions.
- Do not copy local credentials into production.

## Detected environment variables

| Variable | Visibility | Production status |
| --- | --- | --- |
| `AUTH_RECOVERY_SECRET` | Server/runtime; review required | Unverified |
| `AUTOMATION_COMMUNICATION_RELEASE_ENABLED` | Server/runtime; review required | Unverified |
| `AUTOMATION_DEVELOPMENT_MODE` | Server/runtime; review required | Unverified |
| `AUTOMATION_WORKER_ENABLED` | Server/runtime; review required | Unverified |
| `AUTOMATION_WORKER_ENDPOINT_ENABLED` | Server/runtime; review required | Unverified |
| `AUTOMATION_WORKER_SECRET` | Server/runtime; review required | Unverified |
| `CMS_ALLOWED_ORIGIN` | Server/runtime; review required | Unverified |
| `CMS_OAUTH_SCOPES` | Server/runtime; review required | Unverified |
| `CMS_OAUTH_STATE_SECRET` | Server/runtime; review required | Unverified |
| `CMS_SUCCESS_REDIRECT` | Server/runtime; review required | Unverified |
| `COMMUNICATION_DEVELOPMENT_MODE` | Server/runtime; review required | Unverified |
| `COMMUNICATION_EMAIL_ENABLED` | Server/runtime; review required | Unverified |
| `COMMUNICATION_MARKETING_ENABLED` | Server/runtime; review required | Unverified |
| `COMMUNICATION_OUTBOUND_ENABLED` | Server/runtime; review required | Unverified |
| `COMMUNICATION_SMS_ENABLED` | Server/runtime; review required | Unverified |
| `GITHUB_BOT_TOKEN` | Server/runtime; review required | Unverified |
| `GITHUB_BRANCH` | Server/runtime; review required | Unverified |
| `GITHUB_CLIENT_ID` | Server/runtime; review required | Unverified |
| `GITHUB_CLIENT_SECRET` | Server/runtime; review required | Unverified |
| `GITHUB_OWNER` | Server/runtime; review required | Unverified |
| `GITHUB_REPO` | Server/runtime; review required | Unverified |
| `GOOGLE_PLACE_ID` | Server/runtime; review required | Unverified |
| `GOOGLE_PLACES_API_KEY` | Server/runtime; review required | Unverified |
| `MSL_FEED_URL` | Server/runtime; review required | Unverified |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | Browser-visible; review required | Unverified |
| `NEXT_PUBLIC_SITE_URL` | Browser-visible; review required | Unverified |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser-visible; review required | Unverified |
| `NEXT_PUBLIC_SUPABASE_URL` | Browser-visible; review required | Unverified |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Browser-visible; review required | Unverified |
| `NODE_ENV` | Server/runtime; review required | Unverified |
| `RECOVERY_DATABASE_CA` | Server/runtime; review required | Unverified |
| `RECOVERY_DATABASE_URL` | Server/runtime; review required | Unverified |
| `RESEND_API_KEY` | Server/runtime; review required | Unverified |
| `RESEND_FROM_EMAIL` | Server/runtime; review required | Unverified |
| `RESEND_REPLY_TO` | Server/runtime; review required | Unverified |
| `RESEND_WEBHOOK_SECRET` | Server/runtime; review required | Unverified |
| `ROLU_WEBHOOK_CONTACT_URL` | Server/runtime; review required | Unverified |
| `ROLU_WEBHOOK_GIVEAWAY_URL` | Server/runtime; review required | Unverified |
| `ROLU_WEBHOOK_JOIN_URL` | Server/runtime; review required | Unverified |
| `ROLU_WEBHOOK_LISTING_INQUIRY_URL` | Server/runtime; review required | Unverified |
| `ROLU_WEBHOOK_RENT_URL` | Server/runtime; review required | Unverified |
| `ROLU_WEBHOOK_SELL_URL` | Server/runtime; review required | Unverified |
| `ROLU_WEBHOOK_URL` | Server/runtime; review required | Unverified |
| `SITE_URL` | Server/runtime; review required | Unverified |
| `SPARK_ACCESS_TOKEN` | Server/runtime; review required | Unverified |
| `SPARK_ACTIVE_LISTINGS_FILTER` | Server/runtime; review required | Unverified |
| `SPARK_API_BASE_URL` | Server/runtime; review required | Unverified |
| `SPARK_API_KEY` | Server/runtime; review required | Unverified |
| `SPARK_API_LISTINGS_PATH` | Server/runtime; review required | Unverified |
| `SPARK_API_MY_LISTINGS_PATH` | Server/runtime; review required | Unverified |
| `SPARK_API_RENTAL_LISTINGS_PATH` | Server/runtime; review required | Unverified |
| `SPARK_API_TOKEN` | Server/runtime; review required | Unverified |
| `SPARK_DEBUG_LOOKUPS` | Server/runtime; review required | Unverified |
| `SPARK_MY_LISTINGS_FILTER` | Server/runtime; review required | Unverified |
| `SPARK_PAGE_SIZE` | Server/runtime; review required | Unverified |
| `SPARK_RENTAL_LISTINGS_FILTER` | Server/runtime; review required | Unverified |
| `SPARK_TEAM_FILTER` | Server/runtime; review required | Unverified |
| `SUPABASE_SECRET_KEY` | Server/runtime; review required | Unverified |
| `SUPABASE_SERVICE_ROLE_KEY` | Server/runtime; review required | Unverified |
| `TURNSTILE_SECRET_KEY` | Server/runtime; review required | Unverified |
| `TWILIO_ACCOUNT_SID` | Server/runtime; review required | Unverified |
| `TWILIO_API_KEY_SECRET` | Server/runtime; review required | Unverified |
| `TWILIO_API_KEY_SID` | Server/runtime; review required | Unverified |
| `TWILIO_AUTH_TOKEN` | Server/runtime; review required | Unverified |
| `TWILIO_DELIVERY_READY` | Server/runtime; review required | Unverified |
| `TWILIO_INBOUND_WEBHOOK_URL` | Server/runtime; review required | Unverified |
| `TWILIO_MESSAGING_SERVICE_SID` | Server/runtime; review required | Unverified |
| `TWILIO_STATUS_CALLBACK_URL` | Server/runtime; review required | Unverified |

## Inventory limitations

Static inspection cannot reliably discover:

- Dynamically constructed environment variable names.
- External deployment platform configuration.
- Provider dashboard configuration.
- Database execution control values.
- Secrets injected outside application source.
- Required versus optional variables in every runtime.

Review these dependencies before deployment.

No production credentials were inspected or modified.