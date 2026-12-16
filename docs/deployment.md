# Future deployment

Deployment is deferred until MCC provides authorized official accounts and approves the operational environment.

1. Disable `REG_LOCAL_TEST_ACCESS` and verify that normal authentication is enforced. Review the release, privacy requirements, retention policy, backups and recovery responsibilities.
2. Create an official private repository and review the source for credentials before any push.
3. Provision the approved managed PostgreSQL database and apply reviewed SQL migrations using a deployment-specific credential.
4. Configure authentication secrets, HTTPS, official staff accounts and server-side access controls.
5. Configure an authorized Gemini key and model only after approval. Run synthetic anomaly tests and record results.
6. Verify the official Canva template against exported headers and sample rows.
7. Choose a hosting-compatible scheduler and validate idempotency and backups. The local scheduler requires a persistent process.
8. Run security, performance, restore and staff acceptance checks in staging.
9. Start production with no imported 2026 records. Obtain MCC acceptance before live registration.

The local setup script, loopback host proxy and migration guards deliberately target the isolated local environment. Review and replace those guards for the approved deployment host and credentials before hosting. A reviewed deployment migration procedure and production configuration must be prepared when official infrastructure is authorized.
