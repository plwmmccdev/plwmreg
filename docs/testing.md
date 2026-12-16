# Testing and evaluation

## Automated checks

Run `npm test` to prepare the isolated `reg_testing` database and execute Vitest. The test configuration checks the database name before running workflow tests. Run `npm run test:e2e` for Chrome browser checks and `npm run lint`, `npm run typecheck` and `npm run build` for code checks.

The browser suite opens all nine roles through the local test selector when test access is enabled, or signs in when it is disabled. It checks access denial, inspects a synthetic Excel workbook, checks mobile navigation and captures a dashboard screenshot under `output/playwright`. It uses the local synthetic password without writing it to a trace. Set `REG_E2E_URL` to check an already running local instance, such as the demo at `http://localhost:3100`.

## Workflow scenarios

| Area | Evidence |
|---|---|
| Import | Custom and expected headers, missing values, normalization and file mapping |
| Revisions | Link changes, require decisions for missing records, remove only on commit |
| Permissions | Direct unauthorized API requests denied; role-specific browser workspaces |
| Attendance | Walk-in creation, check-in and correction history |
| Payments | Separate components, confirmed voucher credits, reversal and balance checks |
| Lodging | Gender restriction and concurrent claims on the last available space |
| Production | Export, print, prepare, release, reprint and duplicate-release rejection |
| Reporting | Generate and reopen every report workbook |
| Recovery | `npm run test:restore` restores a test archive to a new temporary database and verifies participant rows |
| Scheduling | `npm run report:scheduled` can be repeated without duplicating daily snapshots |

## Local measurements

The synthetic performance run generated three batches of 3,000 attendees. A previous local run measured 4 ms search p95, 176 ms dashboard service time, 26 ms headcount report service time and 223 ms p95 for 20 concurrent check-ins. These are service-level measurements on this computer, not browser or production latency guarantees. Run `npm run test:performance` to collect current measurements in `.local/performance.json`. The generated performance batches are archived in the isolated test database.

The matching evaluation uses 81 synthetic incoming names, including exact, shortened and reordered matches, unrelated people and a deliberate namesake. The development sample was used to compare thresholds. At 0.20 it produced 60 true positives, 3 false positives, 0 false negatives and 18 true negatives for the top-ranked candidate, giving 95.2% precision, 100% recall and 97.6% F1. Run `npm run evaluate:matching` for the current sample or pass a threshold after `--`. This sample is calibration evidence, not an independent estimate of real-world accuracy.

## Alpha and Beta evaluation

Developers should run the automated suite after every change and record defects with reproduction steps. For Beta testing, invite actual Registration Team members to the isolated UAT workspace. Assign each role a task from the operations guide and record completion, time, errors and a five-point usability and acceptance survey. Use an independently labeled, permission-approved dataset to measure duplicate precision and recall after calibration. Validate lodging constraints against a separate expected-result table.

The Registration Team must provide genuine UAT feedback and sign-off. Real Gemini anomaly quality, official Canva Bulk Create compatibility, venue connectivity and live MCC acceptance remain pending.
