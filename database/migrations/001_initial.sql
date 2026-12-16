CREATE TABLE app_users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, email text NOT NULL UNIQUE,
 password_hash text NOT NULL, role text NOT NULL CHECK(role IN ('dev','overall','encoding','receiving','payment','lodging','printing','prep','distribution')),
 active boolean NOT NULL DEFAULT true, session_version integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE login_attempts (email text PRIMARY KEY, failures integer NOT NULL DEFAULT 0, blocked_until timestamptz, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE retreats (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE);
CREATE TABLE batches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), retreat_id uuid NOT NULL REFERENCES retreats, year integer NOT NULL,
 number integer NOT NULL CHECK(number > 0), start_date date NOT NULL, end_date date NOT NULL CHECK(end_date >= start_date),
 capacity integer NOT NULL DEFAULT 3000 CHECK(capacity > 0), status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','open','preparation','live','reconciliation','closed','archived')),
 UNIQUE(retreat_id,year,number)
);
CREATE TABLE churches (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE, coordinator text, contact text);
CREATE TABLE districts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), church_id uuid NOT NULL REFERENCES churches, name text NOT NULL, UNIQUE(church_id,name));
CREATE TABLE cell_groups (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), district_id uuid NOT NULL REFERENCES districts, name text NOT NULL, UNIQUE(district_id,name));
CREATE TABLE batch_churches (batch_id uuid NOT NULL REFERENCES batches, church_id uuid NOT NULL REFERENCES churches, target integer NOT NULL DEFAULT 0 CHECK(target>=0), PRIMARY KEY(batch_id,church_id));
CREATE TABLE fee_rules (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), batch_id uuid NOT NULL REFERENCES batches, category text NOT NULL, membership text NOT NULL CHECK(membership IN ('Member','Newcomer')), registration numeric(12,2) NOT NULL CHECK(registration>=0), transport numeric(12,2) NOT NULL CHECK(transport>=0), UNIQUE(batch_id,category,membership));
CREATE TABLE submissions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), batch_id uuid NOT NULL REFERENCES batches, church_id uuid NOT NULL REFERENCES churches,
 filename text NOT NULL, fingerprint text NOT NULL, sheet text NOT NULL, state text NOT NULL DEFAULT 'review' CHECK(state IN ('review','committed','cancelled')),
 created_by uuid NOT NULL REFERENCES app_users, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(batch_id,church_id,fingerprint)
);
CREATE TABLE attendees (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), batch_id uuid NOT NULL REFERENCES batches, church_id uuid NOT NULL REFERENCES churches,
 cell_group_id uuid REFERENCES cell_groups, name text NOT NULL, gender text NOT NULL CHECK(gender IN ('Male','Female')),
 category text NOT NULL, membership text NOT NULL CHECK(membership IN ('Member','Newcomer')),
 lodging_pref text NOT NULL DEFAULT 'Lodging' CHECK(lodging_pref IN ('Lodging','Tent','Stay Out')),
 notes text, registration numeric(12,2) NOT NULL DEFAULT 0 CHECK(registration>=0), transport numeric(12,2) NOT NULL DEFAULT 0 CHECK(transport>=0),
 registration_source uuid REFERENCES submissions, source_row integer, walkin boolean NOT NULL DEFAULT false,
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','removed')),
 attendance text NOT NULL DEFAULT 'pending' CHECK(attendance IN ('pending','present','absent')),
 version integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(batch_id,church_id) REFERENCES batch_churches(batch_id,church_id)
);
CREATE INDEX attendees_batch_name ON attendees(batch_id,lower(name));
CREATE TABLE import_rows (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), submission_id uuid NOT NULL REFERENCES submissions, row_number integer NOT NULL,
 data jsonb NOT NULL, issues jsonb NOT NULL DEFAULT '[]', decision text NOT NULL DEFAULT 'pending' CHECK(decision IN ('pending','accept','skip')),
 UNIQUE(submission_id,row_number)
);
CREATE TABLE analysis_runs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), submission_id uuid NOT NULL REFERENCES submissions, provider text NOT NULL,
 state text NOT NULL, findings jsonb NOT NULL DEFAULT '[]', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE review_decisions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), row_id uuid NOT NULL REFERENCES import_rows, actor uuid NOT NULL REFERENCES app_users, decision text NOT NULL, reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE attendance_events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), attendee_id uuid NOT NULL REFERENCES attendees, state text NOT NULL, actor uuid NOT NULL REFERENCES app_users, reason text, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE lodging_areas (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), batch_id uuid NOT NULL REFERENCES batches, name text NOT NULL, type text NOT NULL CHECK(type IN ('Lodging','Tent')),
 gender text NOT NULL CHECK(gender IN ('Male','Female','Mixed')), capacity integer NOT NULL CHECK(capacity>0), active boolean NOT NULL DEFAULT true, UNIQUE(batch_id,name)
);
CREATE TABLE lodging_assignments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), attendee_id uuid NOT NULL REFERENCES attendees, area_id uuid NOT NULL REFERENCES lodging_areas,
 assigned_by uuid NOT NULL REFERENCES app_users, assigned_at timestamptz NOT NULL DEFAULT now(), ended_at timestamptz
);
CREATE UNIQUE INDEX one_active_lodging ON lodging_assignments(attendee_id) WHERE ended_at IS NULL;
CREATE INDEX active_area ON lodging_assignments(area_id) WHERE ended_at IS NULL;
CREATE TABLE payment_entries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), attendee_id uuid NOT NULL REFERENCES attendees,
 component text NOT NULL CHECK(component IN ('registration','transport','unallocated')),
 method text NOT NULL CHECK(method IN ('cash','bank','unspecified')), amount numeric(12,2) NOT NULL CHECK(amount>0),
 actor uuid NOT NULL REFERENCES app_users, reason text, reversed_at timestamptz, reversal_reason text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE vouchers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), attendee_id uuid NOT NULL REFERENCES attendees, type text NOT NULL CHECK(type IN ('HS','YAG','Other')),
 amount numeric(12,2) NOT NULL CHECK(amount>0), state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','confirmed','rejected')),
 actor uuid NOT NULL REFERENCES app_users, reviewed_by uuid REFERENCES app_users, reason text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE production_jobs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), batch_id uuid NOT NULL REFERENCES batches, actor uuid NOT NULL REFERENCES app_users, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE production_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), job_id uuid NOT NULL REFERENCES production_jobs, attendee_id uuid NOT NULL REFERENCES attendees,
 stage text NOT NULL DEFAULT 'exported' CHECK(stage IN ('exported','printed','prepared','released','cancelled')), reprint boolean NOT NULL DEFAULT false,
 reason text, updated_by uuid REFERENCES app_users, updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(job_id,attendee_id)
);
CREATE UNIQUE INDEX one_original_production ON production_items(attendee_id) WHERE NOT reprint AND stage <> 'cancelled';
CREATE TABLE production_events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), item_id uuid NOT NULL REFERENCES production_items, stage text NOT NULL, actor uuid NOT NULL REFERENCES app_users, reason text, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE removal_logs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), attendee_id uuid NOT NULL REFERENCES attendees, actor uuid NOT NULL REFERENCES app_users, reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE audit_logs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor uuid REFERENCES app_users, action text NOT NULL, entity text NOT NULL, record_id text, batch_id uuid REFERENCES batches, details jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX audit_batch_time ON audit_logs(batch_id,created_at DESC);
CREATE TABLE report_snapshots (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), batch_id uuid NOT NULL REFERENCES batches, kind text NOT NULL, data jsonb NOT NULL, actor uuid NOT NULL REFERENCES app_users, created_at timestamptz NOT NULL DEFAULT now());
