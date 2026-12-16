# Security policy

## Report a vulnerability privately

Use [GitHub private vulnerability reporting](https://github.com/plwmmccdev/plwmreg/security/advisories/new). If that form is unavailable, email **plwmmcc.dev@gmail.com** with a brief summary and a request for a secure follow-up channel.

Keep vulnerabilities out of public issues, discussions and pull requests. Never include passwords, API keys, cookies, live database URLs, registration files, personal information or payment records.

Include the affected release or commit, staff role, expected behavior, observed impact and a minimal reproduction using synthetic data. If you encounter real records unexpectedly, stop and report the affected screen without copying the data.

## Scope and support

Maintainers review reports affecting the current production release and the latest code on `main`. Identify development-only findings against `dev` separately. Use an isolated local installation for testing. Do not probe the live service, access another user's records or disrupt operations.

## Maintainer response

1. Acknowledge the report privately, assess impact and assign a maintainer.
2. Contain exposure. Revoke affected credentials and sessions, rotate secrets, and review provider and application logs as appropriate.
3. Reproduce locally, patch privately and add a regression test. Verify affected roles and batch boundaries.
4. Deploy the fix, verify it in production and coordinate disclosure with the reporter. Notify the responsible MCC contact if participant information may be affected.

## Safe operation

Keep local role switching disabled in hosted environments. Use individual staff accounts, server-only secrets and verified database TLS. Restrict access to backups and generated reports. Follow the [credential handling guide](docs/credential-hygiene.md) for exposed credentials.
