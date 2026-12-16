ALTER TABLE submissions ADD COLUMN revises_id uuid REFERENCES submissions;
ALTER TABLE import_rows ADD COLUMN update_linked boolean NOT NULL DEFAULT false;
CREATE TABLE submission_attendees (
 submission_id uuid NOT NULL REFERENCES submissions, attendee_id uuid NOT NULL REFERENCES attendees,
 PRIMARY KEY(submission_id,attendee_id)
);
CREATE TABLE submission_missing (
 submission_id uuid NOT NULL REFERENCES submissions, attendee_id uuid NOT NULL REFERENCES attendees,
 decision text NOT NULL DEFAULT 'pending' CHECK(decision IN ('pending','retain','remove')),
 reason text, reviewed_by uuid REFERENCES app_users, PRIMARY KEY(submission_id,attendee_id)
);
ALTER TABLE attendees ADD COLUMN requested_lodging text;
