-- Covering indexes for Analytics trends and Notification Bell list queries.
create index if not exists idx_bookings_resource_start_status
    on bookings (resource_id, start_time, status);

create index if not exists idx_notifications_user_created_at
    on notifications (user_id, created_at desc, id asc);
