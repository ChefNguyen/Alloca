-- Existing read notifications retain NULL: their original read time is unknown.
ALTER TABLE notifications ADD COLUMN read_at timestamptz;
