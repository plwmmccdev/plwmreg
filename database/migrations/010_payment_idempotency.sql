ALTER TABLE payment_entries ADD COLUMN operation_id uuid;
CREATE UNIQUE INDEX payment_operation_unique ON payment_entries(operation_id) WHERE operation_id IS NOT NULL;
ALTER TABLE payment_entries ADD COLUMN source_entry_id uuid REFERENCES payment_entries;
CREATE UNIQUE INDEX payment_allocation_source_unique ON payment_entries(source_entry_id) WHERE source_entry_id IS NOT NULL;
