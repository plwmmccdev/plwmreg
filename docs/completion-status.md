# Completion status and verification

## Locally implemented

- Preserve populated incomplete Excel rows for review and reject oversized worksheets.
- Protect payment retries with operation identifiers and support allocation of imported payments with reversal history.
- Add participant filters, sorting and role-scoped profiles.
- Recommend and confirm compatible lodging in bulk, with capacity revalidation.
- Check closure blockers, acknowledge outstanding warnings and save final headcount and billing snapshots.
- Add contextual local anomaly rules and keep Gemini results distinct from simulation.
- Add removal, goals, demographic, membership and collection reports, with confirmed-count matrices.
- Add material issue recording and configuration maintenance.
- Prepare hosted-origin restrictions, explicit hosted migration and deployment preflight checks.

## Verification limits

Automated tests cover selected database, calculation, authorization and browser scenarios. They do not establish full manuscript acceptance. The local password-free role selector is enabled for testing and must be disabled in any hosted environment.

Live Gemini evaluation, official Canva Bulk Create verification, approved fee and lodging rules, independent research datasets, staff Beta testing and MCC acceptance remain outstanding. The public repository and live deployment are listed in [Resource names](resource-names.md).

## Hosted handover

Use the protected environment settings for a dedicated hosted database, HTTPS origin, authentication secret and optional Gemini credentials. Keep REG_LOCAL_TEST_ACCESS at 0. Run the deployment preflight and review the target database and backups before the explicit hosted migration command. Do not run the local seed against a hosted database. Configure and verify a protected scheduler only after deployment.
