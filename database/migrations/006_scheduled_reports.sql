CREATE TABLE scheduled_report_runs (
 batch_id uuid NOT NULL REFERENCES batches, kind text NOT NULL, run_date date NOT NULL,
 snapshot_id uuid REFERENCES report_snapshots, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(batch_id,kind,run_date)
);
