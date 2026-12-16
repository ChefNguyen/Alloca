-- Older acknowledgments have no recorded time. Do not substitute the trigger time.
alter table alerts add column acknowledged_at timestamptz;
