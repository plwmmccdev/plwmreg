CREATE TABLE system_settings (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 organization_name text NOT NULL DEFAULT 'Manila Central Church',
 duplicate_threshold numeric(3,2) NOT NULL DEFAULT 0.32 CHECK(duplicate_threshold BETWEEN 0.05 AND 0.60),
 refresh_seconds integer NOT NULL DEFAULT 4 CHECK(refresh_seconds BETWEEN 4 AND 60),
 updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO system_settings(singleton) VALUES(true);
