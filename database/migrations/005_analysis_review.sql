ALTER TABLE analysis_runs ADD COLUMN waived_at timestamptz;
ALTER TABLE analysis_runs ADD COLUMN waived_by uuid REFERENCES app_users;
ALTER TABLE analysis_runs ADD COLUMN waiver_reason text;
