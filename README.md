# PLWMREG

Manila Central Church staff use PLWMREG to manage retreat registrations, attendance, lodging, payment records, nametags and meal stubs. The application runs on Next.js and PostgreSQL.

[Staff sign-in](https://plwmreg.vercel.app/login) · [Documentation](docs/README.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [MIT license](LICENSE)

The website and source repository are public. Operational records require an authorized staff account. Please use synthetic data for development, demonstrations and issue reports.

## Open REG on Windows

Prerequisites are Node.js 22 or later, npm, Git and PostgreSQL 18 command-line tools installed at `C:\Program Files\PostgreSQL\18\bin`.

From a fresh checkout, run `npm ci` in the project directory. The launchers use a separate PostgreSQL cluster for development, demo and UAT.

1. Double-click **Start REG.cmd** for the development workspace at [localhost:3000](http://localhost:3000).
2. For a separate demonstration workspace, use **Start REG Demo.cmd** at [localhost:3100](http://localhost:3100). The first launch builds the optimized application.
3. For a separate acceptance-testing workspace, use **Start REG UAT.cmd** at [localhost:3200](http://localhost:3200).
4. Use **Stop REG.cmd** to request shutdown of processes started by these launchers. The isolated database remains available.
5. Use **Backup REG.cmd** for a development database backup.

The launcher checks the dedicated database, applies migrations, seeds an empty local database with synthetic data, starts the application on loopback, and opens the browser. An occupied port is reported without stopping another application. If you change code, rebuild before launching an optimized demo or UAT build with `npm run build`.

## Local test access

Local test access is optional. For a synthetic local database only, set `REG_LOCAL_TEST_ACCESS=1` in `.env.local` and restart REG. Use **Testing as** to switch between all nine roles. Each role still receives its own permissions. The bypass is restricted to the dedicated loopback REG databases.

For independent tabs, open a direct link such as [Receiving](http://localhost:3100/?role=receiving) or [Payment](http://localhost:3100/?role=payment). The same `?role=` values work on port 3000 and 3200. Each tab retains its own role.

To restore normal sign-in, set `REG_LOCAL_TEST_ACCESS=0` in `.env.local`, rebuild the optimized application and restart the REG servers. Never enable this setting on a shared or publicly accessible deployment.

## Local accounts

The initial accounts are `dev@reg.test`, `overall@reg.test`, `encoding@reg.test`, `receiving@reg.test`, `payment@reg.test`, `lodging@reg.test`, `printing@reg.test`, `prep@reg.test` and `distribution@reg.test`.

The generated initial password is stored under `REG_SEED_PASSWORD` in the local, Git-ignored `.env.local` file. Keep that file private. The same initial password is used for synthetic accounts in each newly seeded local database. After changing a staff password, that account uses the new password. Dev Admin can reset a local staff password in Staff accounts. The key icon beside Sign out changes the current user's password and invalidates existing sessions.

## Developer commands

| Command | Purpose |
|---|---|
| `npm ci` | Install the locked dependencies |
| `npm run local:setup` | Initialize or start the dedicated loopback PostgreSQL cluster |
| `npm run db:prepare -- development` | Apply migrations and seed an empty development database |
| `npm run dev` | Run the development server against the development database |
| `npm run build` | Build the optimized Next.js application |
| `npm run typecheck` | Check TypeScript |
| `npm test` | Prepare the isolated testing database and run unit and database workflow tests |
| `npm run test:e2e` | Run browser checks using installed Google Chrome |
| `npm run evaluate:matching` | Measure synthetic duplicate matching and inspect calibration results |
| `npm run test:performance` | Measure synthetic 3,000-person batches in the testing database |
| `npm run backup` | Create and verify a local PostgreSQL archive |
| `npm run test:restore` | Restore a test backup into a temporary isolated database and verify it |
| `npm run report:scheduled` | Run the idempotent local report scheduler once |

Local setup creates a separate PostgreSQL cluster in `%LOCALAPPDATA%\MCC-REG\postgres18` on `127.0.0.1:55432`. It does not change the Windows PostgreSQL service on port 5432. The cluster uses password authentication and a dedicated application role. Its owner credential is in the Git-ignored `.local` directory. Application secrets are in `.env.local`. Backups are stored under `%LOCALAPPDATA%\MCC-REG\backups`. Restrict access to these directories and protect backups as sensitive data.

The local scheduler is enabled by the development launcher. At 07:00 Manila time it creates daily headcount and lodging snapshots for open, preparation and live batches. At 02:00 it backs up the development database while the app is running. Manual backup is available for every local database through `scripts/backup.ps1 -Mode demo` or `-Mode uat`.

## What is available

- Nine role-specific workspaces and server-side permissions
- Retreats, batches, churches, districts, cell groups, fee schedules and lodging areas
- Excel intake, field validation, fuzzy duplicate review, revisions and reviewed removals
- Local anomaly rules, a visibly simulated AI provider and a prepared Gemini integration
- Central participant Masterfile, attendance and walk-ins
- Payment recording, vouchers, separate fee components, corrections and reconciliation
- Capacity- and gender-aware lodging recommendations and confirmed assignments
- Canva Excel/CSV exports, five-row meal-stub exports, print, preparation and release tracking
- Live dashboard refresh, reporting, audit history, report snapshots and batch closure
- Local backups, restore verification, training guidance and manuscript traceability

The core workflow runs without internet after dependencies are installed. Live Gemini evaluation and official Canva Bulk Create verification remain outstanding. The application defaults to simulation and sends no participant data to an external AI service. No payment transactions are processed.

## Documentation

See [the documentation index](docs/README.md) for architecture, role workflows, test evidence, manuscript coverage and deployment. All sample data in the local databases is synthetic. Do not put actual participant records or credentials in Git.

## License

Project code is distributed under the [MIT License](LICENSE). Third-party dependencies retain their own licenses. The license grants no rights to the PLWM or MCC names, logos or trademarks.
