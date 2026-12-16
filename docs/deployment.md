# Future deployment

Deployment remains deferred until a dedicated hosted database and private repository are provisioned and the operational environment is approved. Account access alone does not establish production acceptance.

1. Disable `REG_LOCAL_TEST_ACCESS` and verify that normal authentication is enforced. Review the release, privacy requirements, retention policy, backups and recovery responsibilities.
2. Create an official private repository and review the source for credentials before any push.
3. Provision the approved managed PostgreSQL database and apply reviewed SQL migrations using a deployment-specific credential.
4. Configure authentication secrets, HTTPS, official staff accounts and server-side access controls.
5. Configure an authorized Gemini key and model only after approval. Run synthetic anomaly tests and record results.
6. Verify the official Canva template against exported headers and sample rows.
7. Choose a hosting-compatible scheduler and validate idempotency and backups. The local scheduler requires a persistent process.
8. Run security, performance, restore and staff acceptance checks in staging.
9. Start production with no imported 2026 records. Obtain MCC acceptance before live registration.

The default local setup remains isolated. Hosted configuration is documented in `.env.hosted.example`. Run `npm run deploy:check` with protected environment variables, then `npm run db:migrate:hosted` only against the explicitly named remote database after backup review. Set `REG_HOSTED_ORIGIN` and `AUTH_URL` to the same HTTPS origin, `REG_LOCAL_TEST_ACCESS=0`, and `REG_MIGRATION_DATABASE_NAME` to the database name. Use verified TLS. The protected `/api/cron/reports` endpoint can be scheduled with a strong `REG_CRON_SECRET` once hosting is configured. Review and replace those guards for the approved deployment host and credentials before hosting. A reviewed deployment migration procedure and production configuration must be prepared when official infrastructure is authorized.
