ALTER TABLE import_rows DROP CONSTRAINT import_rows_decision_check;
ALTER TABLE import_rows ADD CONSTRAINT import_rows_decision_check CHECK(decision IN ('pending','accept','skip','link'));
ALTER TABLE import_rows ADD COLUMN linked_attendee_id uuid REFERENCES attendees;
