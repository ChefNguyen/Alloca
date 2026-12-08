CREATE INDEX idx_bookings_pending_reminders ON bookings (start_time, id)
    WHERE status = 'CONFIRMED' AND reminder_sent_at IS NULL;
