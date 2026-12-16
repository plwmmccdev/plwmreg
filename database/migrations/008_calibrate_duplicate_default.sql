ALTER TABLE system_settings ALTER COLUMN duplicate_threshold SET DEFAULT 0.20;
UPDATE system_settings SET duplicate_threshold=0.20 WHERE singleton AND duplicate_threshold=0.32;
