-- REG uses a server-side PostgreSQL connection. Browser Data API access is not required.
DO $$
DECLARE t text; r text;
BEGIN
 FOREACH t IN ARRAY ARRAY[
 'app_users','login_attempts','retreats','batches','churches','districts','cell_groups','batch_churches','fee_rules',
 'submissions','attendees','import_rows','analysis_runs','review_decisions','attendance_events','lodging_areas',
 'lodging_assignments','payment_entries','vouchers','production_jobs','production_items','production_events',
 'removal_logs','audit_logs','report_snapshots','submission_attendees','submission_missing','scheduled_report_runs',
 'system_settings','schema_migrations'
 ] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC',t);
  FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
   IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname=r) THEN
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %I',t,r);
   END IF;
  END LOOP;
 END LOOP;
END $$;
