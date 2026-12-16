CREATE FUNCTION protect_audit_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'Audit history is append only';
END;
$$;
CREATE TRIGGER audit_history_immutable BEFORE UPDATE OR DELETE ON audit_logs
 FOR EACH ROW EXECUTE FUNCTION protect_audit_history();
ALTER TABLE report_snapshots ALTER COLUMN actor DROP NOT NULL;
