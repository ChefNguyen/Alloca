-- Run in one transaction against the development database after dev-seed.sql.
-- The caller owns commit/rollback. Existing bookings and custom floor maps are preserved.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '35s';
SELECT pg_advisory_xact_lock(925046, 2);

CREATE TEMP TABLE demo_team (team, member, manager, department)
ON COMMIT DROP AS
SELECT pairs.team, employee.id, manager.id, employee.department_id
FROM (VALUES (1, 'Engineering'), (2, 'Marketing'), (3, 'Sales')) pairs(team, department)
JOIN users employee ON employee.username = 'employee' || pairs.team
JOIN users manager ON manager.username = 'manager' || pairs.team
JOIN departments d ON d.id = employee.department_id AND d.name = pairs.department
WHERE employee.role = 'EMPLOYEE' AND manager.role = 'MANAGER'
  AND employee.is_active AND manager.is_active
  AND employee.email LIKE '%@alloca.test' AND manager.email LIKE '%@alloca.test'
  AND employee.department_id = manager.department_id
  AND employee.id = ('a0000000-0000-7000-8000-' || lpad((2 * pairs.team + 1)::text, 12, '0'))::uuid
  AND manager.id = ('a0000000-0000-7000-8000-' || lpad((2 * pairs.team)::text, 12, '0'))::uuid;

DO $$
BEGIN
    IF (SELECT count(*) FROM demo_team) <> 3 OR NOT EXISTS (
        SELECT 1 FROM users WHERE id = 'a0000000-0000-7000-8000-000000000001'
          AND username = 'admin' AND email LIKE '%@alloca.test' AND role = 'ADMIN' AND is_active
    ) THEN
        RAISE EXCEPTION 'Expected the Alloca development account inventory';
    END IF;
END $$;

CREATE TEMP TABLE demo_clock ON COMMIT DROP AS
SELECT (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS today;

CREATE TEMP TABLE demo_zone (id uuid PRIMARY KEY, name text, floor text, building text) ON COMMIT DROP;
INSERT INTO demo_zone VALUES
    ('bca110ca-0000-4000-8000-000000000101', 'Studio Wing', 'Level 2', 'Harbor Campus'),
    ('bca110ca-0000-4000-8000-000000000102', 'Collaboration Hub', 'Level 4', 'Harbor Campus'),
    ('bca110ca-0000-4000-8000-000000000103', 'Client Center', 'Level 1', 'Cedar Annex'),
    ('bca110ca-0000-4000-8000-000000000104', 'Project Loft', 'Level 2', 'Cedar Annex');

INSERT INTO zones (id, name, floor, building)
SELECT id, name, floor, building FROM demo_zone ON CONFLICT (id) DO NOTHING;

CREATE TEMP TABLE demo_space (
    number int PRIMARY KEY, zone int, team int, name text, type text, capacity int,
    threshold int, status text, description text
) ON COMMIT DROP;
INSERT INTO demo_space VALUES
    (1, 101, 1, 'Atlas Workshop', 'ROOM', 12, 70, 'AVAILABLE', 'Workshop room with two whiteboards and a wireless display.'),
    (2, 101, 2, 'Juniper Studio', 'ROOM', 8, 85, 'AVAILABLE', 'Video-enabled room for creative reviews and rehearsals.'),
    (3, 101, 3, 'Signal Huddle Room', 'ROOM', 4, 85, 'AVAILABLE', 'Quiet room with a meeting display and speakerphone.'),
    (4, 102, 1, 'Orbit Conference Room', 'ROOM', 18, 85, 'AVAILABLE', 'Hybrid conference room with a camera and ceiling microphones.'),
    (5, 102, 2, 'Canopy Studio', 'ROOM', 10, 70, 'AVAILABLE', 'Open workshop room with movable tables and pinboards.'),
    (6, 102, 3, 'Meadow Meeting Room', 'ROOM', 6, 85, 'AVAILABLE', 'Small meeting room with a wall display.'),
    (7, 103, 3, 'Compass Briefing Room', 'ROOM', 16, 70, 'AVAILABLE', 'Presentation room near reception with a video wall.'),
    (8, 103, 1, 'Sparrow Meeting Room', 'ROOM', 5, 85, 'AVAILABLE', 'Quiet room for interviews and one-to-one meetings.'),
    (9, 103, 2, 'Horizon Screening Room', 'ROOM', 14, 85, 'SUSPENDED', 'Unavailable while the projection system is being serviced.'),
    (10, 104, 1, 'Foundry Project Room', 'ROOM', 10, 85, 'AVAILABLE', 'Project room with a large table and writable walls.'),
    (11, 104, 2, 'Paperplane Meeting Room', 'ROOM', 6, 85, 'AVAILABLE', 'Warm, quiet room for content planning and reviews.'),
    (12, 104, 3, 'Northstar Boardroom', 'ROOM', 20, 85, 'AVAILABLE', 'Boardroom with dual displays and accessible seating.'),
    (13, 104, 1, 'Loft Focus Desk', 'DESK', 1, 85, 'AVAILABLE', 'Sit-stand desk with a monitor and USB-C dock.'),
    (14, 102, 2, 'Window Focus Desk', 'DESK', 1, 85, 'AVAILABLE', 'Dedicated desk beside the collaboration area.'),
    (15, 101, 2, 'Podcast Recording Kit', 'EQUIPMENT', 1, 85, 'AVAILABLE', 'Two microphones, a recorder, and desktop stands.'),
    (16, 103, 3, 'Portable Demo Display', 'EQUIPMENT', 1, 85, 'AVAILABLE', 'Mobile display with wireless casting and HDMI.'),
    (17, 102, 1, 'Cedar Pairing Desk', 'DESK', 2, 70, 'AVAILABLE', 'Height-adjustable bench with dual monitors, two USB-C docks, and power outlets.'),
    (18, 102, 2, 'Storyboard Room', 'ROOM', 8, 85, 'AVAILABLE', 'Creative review room with cork walls, a large display, and adjustable lighting.'),
    (19, 103, 3, 'Harbor Client Suite', 'ROOM', 10, 80, 'AVAILABLE', 'Step-free client meeting room with a conference camera, whiteboard, and speakerphone.'),
    (20, 103, 1, 'Hybrid Meeting Kit', 'EQUIPMENT', 1, 80, 'AVAILABLE', 'Portable 4K camera, USB speakerphone, and HDMI adapters. Collect from reception.'),
    (21, 104, 2, 'Loft Editing Desk', 'DESK', 1, 85, 'AVAILABLE', 'Quiet editing station with a color-calibrated display and USB-C charging.'),
    (22, 104, 3, 'Skyline Training Room', 'ROOM', 24, 80, 'AVAILABLE', 'Flexible classroom with movable tables, dual displays, and an accessible aisle.');

CREATE TEMP TABLE demo_resource ON COMMIT DROP AS
SELECT s.*, t.member, t.manager, t.department,
       ('bca110ca-0000-4000-8000-' || lpad((1000 + s.number)::text, 12, '0'))::uuid AS id,
       ('bca110ca-0000-4000-8000-' || lpad(s.zone::text, 12, '0'))::uuid AS zone_id
FROM demo_space s JOIN demo_team t USING (team);

INSERT INTO resources (id, name, type, capacity, status, description, zone_id, department_id, utilization_threshold)
SELECT id, name, type, capacity, status, description, zone_id, department, threshold
FROM demo_resource
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM demo_zone f JOIN zones z USING (id)
        WHERE (z.name, z.floor, z.building) IS DISTINCT FROM (f.name, f.floor, f.building)
    ) OR EXISTS (
        SELECT 1 FROM demo_resource f JOIN resources r USING (id)
        WHERE (r.name, r.type, r.zone_id, r.department_id, r.status, r.utilization_threshold)
          IS DISTINCT FROM (f.name, f.type, f.zone_id, f.department, f.status, f.threshold)
    ) THEN
        RAISE EXCEPTION 'Unexpected record with a report demo fixture ID';
    END IF;
END $$;

-- Use the same resource locks as the live booking service.
DO $$
BEGIN
    PERFORM r.id FROM resources r JOIN demo_resource f USING (id) ORDER BY r.id FOR UPDATE OF r;
END $$;

-- Link the bundled plan only if Studio Wing does not already have a map.
UPDATE zones z
SET floor_map_url = '/demo-maps/studio-wing.png', floor_map_width = 960, floor_map_height = 590
FROM demo_zone f
WHERE z.id = f.id AND f.name = 'Studio Wing' AND z.floor_map_url IS NULL AND z.deleted_at IS NULL;

UPDATE resources r
SET map_x = marker.x, map_y = marker.y, map_width = marker.width, map_height = marker.height
FROM demo_resource f
JOIN zones z ON z.id = f.zone_id AND z.floor_map_url = '/demo-maps/studio-wing.png'
    AND z.floor_map_width = 960 AND z.floor_map_height = 590 AND z.deleted_at IS NULL
JOIN (VALUES (1, 86, 156, 281, 151), (2, 395, 156, 227, 151),
             (3, 649, 156, 226, 151), (15, 653, 429, 216, 42)) AS marker(number, x, y, width, height)
    ON marker.number = f.number
WHERE r.id = f.id AND r.map_x IS NULL;

INSERT INTO resource_schedules (id, resource_id, day_of_week, start_time, end_time)
SELECT gen_random_uuid(), f.id, weekday, TIME '08:00', TIME '18:00'
FROM demo_resource f CROSS JOIN generate_series(1, 7) weekday
WHERE f.status = 'AVAILABLE'
  AND NOT EXISTS (SELECT 1 FROM resource_schedules s WHERE s.resource_id = f.id AND s.day_of_week = weekday)
ON CONFLICT (resource_id, day_of_week, start_time, end_time) DO NOTHING;

CREATE TEMP TABLE demo_candidate ON COMMIT DROP AS
WITH slots AS (
    SELECT r.*, series.day_offset, c.today + series.day_offset AS day,
           block.slot, block.starts_at, block.full_day_start,
           mod(abs(series.day_offset * 73 + r.number * 19 + block.slot * 29), 101) AS score,
           r.type = 'ROOM' AND r.threshold = 70 AND series.day_offset BETWEEN -14 AND 7 AS busy_room,
           r.number = 2 AND series.day_offset BETWEEN 0 AND 6 AS full_day
    FROM demo_resource r
    CROSS JOIN demo_clock c
    CROSS JOIN generate_series(-88, 10) series(day_offset)
    CROSS JOIN (VALUES (1, TIME '08:30', TIME '08:00'), (2, TIME '10:30', TIME '10:30'),
                       (3, TIME '13:30', TIME '13:00'), (4, TIME '15:30', TIME '15:30'))
        AS block(slot, starts_at, full_day_start)
    WHERE r.status = 'AVAILABLE'
), chosen AS (
    SELECT *,
           (day + CASE WHEN full_day THEN full_day_start WHEN busy_room THEN starts_at
                       ELSE starts_at + make_interval(mins => 30 * mod(score, 2)) END)
               AT TIME ZONE 'Asia/Ho_Chi_Minh' AS start_at,
           CASE WHEN full_day THEN 150 WHEN busy_room THEN 120 ELSE 30 * (1 + mod(score, 3)) END AS minutes,
           CASE WHEN team = 1 THEN (ARRAY['Architecture review', 'Sprint planning', 'Release readiness',
                     'Platform pairing', 'Product walkthrough', 'Incident follow-up'])[1 + mod(score, 6)]
                WHEN team = 2 THEN (ARRAY['Campaign kickoff', 'Creative critique', 'Content planning',
                     'Launch rehearsal', 'Editorial sync', 'Brand workshop'])[1 + mod(score, 6)]
                ELSE (ARRAY['Client discovery', 'Renewal planning', 'Quarterly account review',
                     'Partner enablement', 'Pipeline review', 'Proposal walkthrough'])[1 + mod(score, 6)]
           END AS purpose
    FROM slots
    -- Juniper fills the day; Atlas leaves some gaps; Signal stays free for walk-up bookings.
    WHERE NOT (number = 3 AND day_offset BETWEEN 0 AND 6) AND (full_day OR busy_room OR score < CASE
        WHEN day_offset BETWEEN 0 AND 2 THEN 48
        WHEN day_offset < 0 AND extract(isodow FROM day) IN (6, 7) THEN 9
        WHEN day_offset BETWEEN -30 AND -1 THEN 23
        ELSE 15
    END)
), timed AS (
    SELECT *, start_at + make_interval(mins => minutes) AS end_at
    FROM chosen
)
SELECT ('bca110ca-0001-4000-8000-' || lpad(
           ((day - DATE '2020-01-01') * 10000 + number * 10 + slot)::text, 12, '0'))::uuid AS booking_id,
       id AS resource_id, name, purpose,
       CASE WHEN mod(score + number, 13) = 0 THEN 'a0000000-0000-7000-8000-000000000001'::uuid
            WHEN mod(score + slot, 5) = 0 THEN manager ELSE member END AS owner,
       manager, start_at, end_at, LEAST(start_at, now()) - INTERVAL '2 days 3 hours' AS created_at,
       CASE WHEN NOT (busy_room OR full_day) AND mod(score + number + slot, 9) = 0 THEN 'CANCELLED'
            WHEN end_at <= now() THEN 'COMPLETED' ELSE 'CONFIRMED' END AS status
FROM timed;

CREATE TEMP TABLE demo_added (id uuid PRIMARY KEY) ON COMMIT DROP;
WITH added AS (
    INSERT INTO bookings (id, resource_id, user_id, created_by, start_time, end_time,
                          status, purpose, created_at, updated_at, cancelled_by, cancel_reason)
    SELECT f.booking_id, f.resource_id, f.owner,
           CASE WHEN mod(extract(minute FROM f.start_at)::int + extract(day FROM f.start_at)::int, 4) = 0
                AND f.owner <> 'a0000000-0000-7000-8000-000000000001'
                THEN f.manager ELSE f.owner END,
           f.start_at, f.end_at, f.status, f.purpose, f.created_at,
           CASE f.status WHEN 'COMPLETED' THEN f.end_at WHEN 'CANCELLED' THEN LEAST(f.start_at, now()) - INTERVAL '1 day'
                ELSE f.created_at END,
           CASE WHEN f.status = 'CANCELLED' THEN f.owner END,
           CASE WHEN f.status = 'CANCELLED' THEN 'The meeting moved to a different time.' END
    FROM demo_candidate f
    WHERE EXISTS (
        SELECT 1 FROM resource_schedules s
        WHERE s.resource_id = f.resource_id
          AND s.day_of_week = extract(isodow FROM f.start_at AT TIME ZONE 'Asia/Ho_Chi_Minh')
          AND s.start_time <= (f.start_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::time
          AND s.end_time >= (f.end_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::time
    ) AND (f.status = 'CANCELLED' OR NOT EXISTS (
        SELECT 1 FROM bookings b
        WHERE b.resource_id = f.resource_id AND b.status <> 'CANCELLED'
          AND b.start_time < f.end_at AND b.end_time > f.start_at
    ))
    ON CONFLICT (id) DO NOTHING
    RETURNING id
)
INSERT INTO demo_added SELECT id FROM added;

-- Attendees display in reservation details without enqueueing real invitations.
INSERT INTO booking_attendees (booking_id, email, delivery_enabled)
SELECT b.id, guest.email, false
FROM bookings b JOIN demo_added a USING (id) JOIN demo_resource r ON r.id = b.resource_id
CROSS JOIN LATERAL (VALUES
    ((ARRAY['platform.review@alloca.test', 'creative.review@alloca.test', 'client.success@alloca.test'])[r.team]),
    (CASE WHEN r.capacity >= 8 THEN 'project.coordinator@alloca.test' END)
) AS guest(email)
WHERE r.type = 'ROOM' AND guest.email IS NOT NULL;

INSERT INTO booking_status_history (id, booking_id, old_status, new_status, changed_by, reason, changed_at)
SELECT gen_random_uuid(), b.id, NULL, 'CONFIRMED', b.created_by, NULL, b.created_at
FROM bookings b JOIN demo_added a USING (id)
UNION ALL
SELECT gen_random_uuid(), b.id, 'CONFIRMED', b.status, b.cancelled_by, b.cancel_reason, b.updated_at
FROM bookings b JOIN demo_added a USING (id)
WHERE b.status <> 'CONFIRMED';

WITH recent AS (
    SELECT b.*, r.name AS resource_name,
           row_number() OVER (PARTITION BY b.user_id ORDER BY b.updated_at DESC, b.id) AS rank
    FROM bookings b JOIN demo_added a USING (id) JOIN demo_resource r ON r.id = b.resource_id
    WHERE b.updated_at <= now()
)
INSERT INTO notifications (id, user_id, booking_id, event_type, dedup_key, title, message, is_read, created_at)
SELECT gen_random_uuid(), user_id, id,
       CASE status WHEN 'CANCELLED' THEN 'BOOKING_CANCELLED' ELSE 'BOOKING_CONFIRMED' END,
       'report-demo:booking:' || id,
       CASE status WHEN 'CANCELLED' THEN 'Reservation cancelled' ELSE 'Reservation confirmed' END,
       purpose || ' · ' || resource_name || ' · ' ||
           to_char(start_time AT TIME ZONE 'Asia/Ho_Chi_Minh', 'FMDD Mon, HH24:MI'),
       rank > 3,
       CASE status WHEN 'CANCELLED' THEN updated_at ELSE created_at END
FROM recent WHERE rank <= 7
ON CONFLICT (dedup_key) DO NOTHING;

WITH usage AS (
    SELECT f.id, f.name, f.threshold, f.manager, c.today,
           sum(extract(epoch FROM (b.end_time - b.start_time)) / 60)::int AS booked_minutes
    FROM demo_resource f CROSS JOIN demo_clock c
    JOIN bookings b ON b.resource_id = f.id AND b.status IN ('CONFIRMED', 'COMPLETED')
      AND b.start_time >= ((c.today - 7)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
      AND b.start_time < (c.today::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
    WHERE f.threshold = 70
    GROUP BY f.id, f.name, f.threshold, f.manager, c.today
), episodes AS (
    INSERT INTO alerts (id, resource_id, alert_type, period_start_local, period_end_local, dedup_key,
                        threshold_percent, actual_percent, booked_minutes, available_minutes, status, triggered_at)
    SELECT gen_random_uuid(), u.id, 'HIGH_UTILIZATION', u.today - 7, u.today,
           'report-demo:utilization:' || u.id || ':' || u.today, u.threshold,
           round(u.booked_minutes * 100.0 / 4200, 2), u.booked_minutes, 4200, 'OPEN',
           (u.today + TIME '00:05') AT TIME ZONE 'Asia/Ho_Chi_Minh'
    FROM usage u
    WHERE u.booked_minutes * 100 > u.threshold * 4200
    ON CONFLICT DO NOTHING
    RETURNING id, resource_id, actual_percent, triggered_at
)
INSERT INTO notifications (id, user_id, alert_id, event_type, dedup_key, title, message, created_at)
SELECT gen_random_uuid(), r.manager, a.id, 'UTILIZATION_ALERT',
       'report-demo:alert:' || a.id, 'Capacity alert',
       r.name || ' reached ' || a.actual_percent || '% of operating time in the last seven days.',
       a.triggered_at
FROM episodes a JOIN demo_resource r ON r.id = a.resource_id;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM bookings b JOIN demo_added a USING (id)
        WHERE NOT EXISTS (
            SELECT 1 FROM resource_schedules s
            WHERE s.resource_id = b.resource_id
              AND s.day_of_week = extract(isodow FROM b.start_time AT TIME ZONE 'Asia/Ho_Chi_Minh')
              AND s.start_time <= (b.start_time AT TIME ZONE 'Asia/Ho_Chi_Minh')::time
              AND s.end_time >= (b.end_time AT TIME ZONE 'Asia/Ho_Chi_Minh')::time
        ) OR (b.status <> 'CANCELLED' AND EXISTS (
            SELECT 1 FROM bookings other
            WHERE other.resource_id = b.resource_id AND other.id <> b.id AND other.status <> 'CANCELLED'
              AND other.start_time < b.end_time AND other.end_time > b.start_time
        ))
    ) THEN
        RAISE EXCEPTION 'Invalid demo reservation overlap or operating window';
    END IF;
END $$;

SELECT status, count(*) FROM bookings JOIN demo_added USING (id) GROUP BY status ORDER BY status;
