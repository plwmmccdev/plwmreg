# Architecture and data flow

## Local architecture

```mermaid
flowchart LR
 Browser[Chrome or Edge] --> Next[Next.js application on loopback]
 Next --> Auth[NextAuth credentials and session checks]
 Auth --> API[Role-protected route handlers]
 API --> Services[Registration, attendance, lodging, payments, production and reporting]
 Services --> SQL[Parameterized SQL and transactions]
 SQL --> PG[(Dedicated local PostgreSQL)]
 Services --> Import[SheetJS, validation, Fuse and Levenshtein]
 Import --> AI[Local rules and simulated provider]
 AI -. Authorized future configuration .-> Gemini[Google Gemini]
 Services --> Audit[Append-only application audit records]
 Audit --> PG
 Cron[Local scheduler] --> Services
 PG --> Backup[Local pg_dump archive]
```

The server checks the current account and session version on protected requests. API permissions are independent of navigation visibility. Database transactions protect batch state, capacity, assignment and production transitions. The browser polls role-scoped data for updates.

## Registration flow

```mermaid
flowchart TD
 Upload[Workbook and church selection] --> Parse[Local parsing and field mapping]
 Parse --> Validate[Validation and duplicate candidates]
 Validate --> AI[Anomaly analysis]
 AI --> Review[Staff review]
 Review --> Commit[Transactional import]
 Commit --> Master[Participant Masterfile]
 Master --> Lodging[Recommend and confirm lodging]
 Lodging --> Export[Canva-ready export]
 Export --> Print[Print and prepare]
 Master --> Attendance[Receiving and walk-ins]
 Attendance --> Release[Release prepared bundle]
 Print --> Release
 Master --> Billing[Confirmed attendance and billing]
 Release --> Reports[Dashboards and reports]
 Billing --> Reports
 Reports --> Archive[Snapshots and batch closure]
```

A revised submission explicitly identifies the prior committed submission. Staff can link existing rows, apply revised details, retain missing participants or mark them for removal on commit. Removal requires a reason and preserves history. Local AI simulation is labeled in the review screen.

## Data relationships

```mermaid
erDiagram
 RETREATS ||--o{ BATCHES : contains
 BATCHES ||--o{ BATCH_CHURCHES : includes
 CHURCHES ||--o{ BATCH_CHURCHES : participates
 CHURCHES ||--o{ DISTRICTS : contains
 DISTRICTS ||--o{ CELL_GROUPS : contains
 BATCHES ||--o{ ATTENDEES : registers
 CHURCHES ||--o{ ATTENDEES : submits
 CELL_GROUPS o|--o{ ATTENDEES : groups
 BATCHES ||--o{ SUBMISSIONS : receives
 SUBMISSIONS ||--o{ IMPORT_ROWS : contains
 SUBMISSIONS ||--o{ SUBMISSION_ATTENDEES : links
 ATTENDEES ||--o{ SUBMISSION_ATTENDEES : appears_in
 ATTENDEES ||--o{ ATTENDANCE_EVENTS : records
 BATCHES ||--o{ LODGING_AREAS : configures
 LODGING_AREAS ||--o{ LODGING_ASSIGNMENTS : accommodates
 ATTENDEES ||--o{ LODGING_ASSIGNMENTS : receives
 ATTENDEES ||--o{ PAYMENT_ENTRIES : pays
 ATTENDEES ||--o{ VOUCHERS : receives
 ATTENDEES ||--o{ PRODUCTION_ITEMS : requires
 PRODUCTION_JOBS ||--o{ PRODUCTION_ITEMS : contains
 ATTENDEES ||--o{ REMOVAL_LOGS : documents
 APP_USERS ||--o{ AUDIT_LOGS : performs
```

Versioned SQL in `database/migrations` is the authoritative schema. PostgreSQL stores exact decimal amounts. Local uploads are processed in memory, and extracted fields, fingerprints and review history are retained. Export snapshots preserve the name, church, lodging and membership used for a print job.

## Business rules

- Each registration belongs to one batch and participating church. Cell groups are optional and must belong to that church.
- A name match is a review candidate. Staff decide whether to link, correct, skip or keep distinct records.
- Lodging requires a compatible accommodation type, gender rule and free space. Stay Out consumes no space. Assignment changes require a reason.
- Confirmed registration credits reduce only registration charges. Pending vouchers and unallocated imported payments do not reduce balances. Corrections use reversals.
- An active participant marked present is included in confirmed billing. Removed and absent records remain available for reconciliation.
- An original production bundle contains one nametag and five meal stubs. Release requires a prepared bundle and confirmed attendance. Reprints retain a reason and separate history.
- Closing a batch requires pending attendance to be resolved. A Dev Admin must reopen a closed batch with a reason.
