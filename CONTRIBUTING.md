# Contributing to PLWMREG

REG supports Manila Central Church retreat operations. Use synthetic data for development and testing.

## Before you start

- Check [open issues](https://github.com/plwmmccdev/plwmreg/issues) and describe the affected staff role, batch state, and expected behavior.
- For a suspected vulnerability, follow [SECURITY.md](SECURITY.md). Keep the details out of public issues and pull requests.
- Discuss changes to billing, attendance, lodging eligibility, or report totals with the maintainers before changing business rules.

## Develop locally

1. Fork the repository. Create a feature branch from the latest `dev`.
2. Follow the [Windows setup guide](README.md#open-reg-on-windows). Use a dedicated local REG database. Never point development tools at production.
3. Keep changes focused. Use parameterized SQL, server-side authorization, and transactions for multi-record changes. Record audit events without logging secrets.
4. Add a new numbered SQL migration for schema changes. Preserve previously applied migrations. Document data impact, recovery steps, and any new environment variable names.

## Check your work

Run these commands from the repository root after local setup.

```powershell
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
```

The database tests use `reg_testing`. For sign-in or role changes, prepare the isolated UAT database with `npm run db:prepare -- uat` and run `npm run test:auth` after building. Browser checks require Chrome.

## Submit a pull request

Target `dev`. Explain the change, include test results and list any checks you could not run. Describe how to reproduce a bug using synthetic examples. For interface changes, attach sanitized screenshots at desktop and mobile widths.

Review the staged diff before pushing. Exclude account files, exports, database dumps, authentication traces, participant rosters and private staff information. Include only assets you have permission to distribute. Submit original code under the project's [MIT license](LICENSE).
