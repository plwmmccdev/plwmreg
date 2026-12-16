-- Run only in the dedicated REG database as the migration owner.
-- Provision the login separately using a generated secret in the hosting secret store.
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='reg_runtime') THEN
  CREATE ROLE reg_runtime NOLOGIN NOCREATEDB NOCREATEROLE NOREPLICATION;
 END IF;
END $$;
GRANT USAGE ON SCHEMA public TO reg_runtime;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY[
 'app_users','login_attempts','retreats','batches','churches','districts','cell_groups','batch_churches','fee_rules',
 'submissions','attendees','import_rows','analysis_runs','review_decisions','attendance_events','lodging_areas',
 'lodging_assignments','payment_entries','vouchers','production_jobs','production_items','production_events',
 'removal_logs','audit_logs','report_snapshots','submission_attendees','submission_missing','scheduled_report_runs','system_settings'
 ] LOOP
  EXECUTE format('GRANT SELECT,INSERT ON public.%I TO reg_runtime',t);
  IF t IN ('app_users','login_attempts','retreats','batches','churches','districts','cell_groups','batch_churches','fee_rules','submissions','attendees','import_rows','analysis_runs','lodging_areas','lodging_assignments','payment_entries','vouchers','production_items','scheduled_report_runs','system_settings') THEN
   EXECUTE format('GRANT UPDATE ON public.%I TO reg_runtime',t);
  END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=t AND policyname='reg_server') THEN
   EXECUTE format('CREATE POLICY reg_server ON public.%I TO reg_runtime USING (true) WITH CHECK (true)',t);
  END IF;
 END LOOP;
END $$;
REVOKE UPDATE ON public.audit_logs FROM reg_runtime;
GRANT DELETE ON public.login_attempts TO reg_runtime;
