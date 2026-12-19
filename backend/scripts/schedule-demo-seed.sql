-- Run as a single transaction. Renames known Tower A fixtures in place and adds one always-testable room.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '20s';

CREATE TEMP TABLE schedule_demo_names (
    old_name text PRIMARY KEY,
    new_name text NOT NULL,
    zone_name text NOT NULL,
    resource_type text NOT NULL
) ON COMMIT DROP;

INSERT INTO schedule_demo_names VALUES
    ('Bàn làm việc A1', 'Focus Desk A1', 'No Map Zone', 'DESK'),
    ('Bàn làm việc A2', 'Focus Desk A2', 'No Map Zone', 'DESK'),
    ('Bộ trình chiếu', 'Presentation Kit', 'No Map Zone', 'EQUIPMENT'),
    ('Phòng họp Mây', 'Cloud Meeting Room', 'West Wing', 'ROOM'),
    ('Phòng họp Sen', 'Lotus Meeting Room', 'West Wing', 'ROOM'),
    ('Phòng họp Tre', 'Bamboo Meeting Room', 'West Wing', 'ROOM');

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM schedule_demo_names AS fixture
        WHERE 1 <> (
            SELECT count(*) FROM resources AS r JOIN zones AS z ON z.id = r.zone_id
            WHERE z.building = 'Tower A' AND z.name = fixture.zone_name
              AND r.type = fixture.resource_type AND r.name IN (fixture.old_name, fixture.new_name)
        )
    ) OR 1 <> (SELECT count(*) FROM zones WHERE building = 'Tower A' AND name = 'West Wing') THEN
        RAISE EXCEPTION 'Unexpected Tower A fixture inventory; seed stopped';
    END IF;
END $$;

UPDATE resources AS r
SET name = fixture.new_name
FROM schedule_demo_names AS fixture, zones AS z
WHERE r.zone_id = z.id AND z.building = 'Tower A' AND z.name = fixture.zone_name
  AND r.type = fixture.resource_type AND r.name = fixture.old_name;

INSERT INTO resources (id, name, type, capacity, status, description, zone_id, utilization_threshold)
SELECT 'a110ca00-0000-4000-8000-000000000901', 'Schedule Demo Room', 'ROOM', 6, 'AVAILABLE',
       'Demo meeting room for testing reservations from Schedule.', id, 80
FROM zones WHERE building = 'Tower A' AND name = 'West Wing'
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM resources AS r JOIN zones AS z ON z.id = r.zone_id
        WHERE r.id = 'a110ca00-0000-4000-8000-000000000901' AND r.name = 'Schedule Demo Room'
          AND r.type = 'ROOM' AND r.status = 'AVAILABLE' AND z.building = 'Tower A' AND z.name = 'West Wing'
    ) THEN
        RAISE EXCEPTION 'Unexpected schedule demo room record; seed stopped';
    END IF;
END $$;

INSERT INTO resource_schedules (id, resource_id, day_of_week, start_time, end_time)
SELECT gen_random_uuid(), 'a110ca00-0000-4000-8000-000000000901', weekday, TIME '08:00', TIME '18:00'
FROM generate_series(1, 7) AS weekdays(weekday)
WHERE NOT EXISTS (
    SELECT 1 FROM resource_schedules AS existing
    WHERE existing.resource_id = 'a110ca00-0000-4000-8000-000000000901' AND existing.day_of_week = weekday
)
ON CONFLICT (resource_id, day_of_week, start_time, end_time) DO NOTHING;
