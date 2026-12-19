-- Run explicitly with psql after inspecting the target with rds-demo-inventory.sql.
-- Provide a different bcrypt cost-12 hash for each account through the environment.
-- The named demo accounts, departments and zones must be unused in the target.
\set ON_ERROR_STOP on
\getenv admin_hash ALLOCA_DEMO_ADMIN_HASH
\getenv engineering_manager_hash ALLOCA_DEMO_ENGINEERING_MANAGER_HASH
\getenv engineering_employee_hash ALLOCA_DEMO_ENGINEERING_EMPLOYEE_HASH
\getenv operations_manager_hash ALLOCA_DEMO_OPERATIONS_MANAGER_HASH
\getenv operations_employee_hash ALLOCA_DEMO_OPERATIONS_EMPLOYEE_HASH

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SELECT pg_advisory_xact_lock(925046, 1);

CREATE TEMP TABLE demo_accounts (
    username text PRIMARY KEY,
    full_name text NOT NULL,
    role text NOT NULL,
    department_name text,
    password_hash text NOT NULL UNIQUE CHECK (
        password_hash ~ '^\$2[aby]\$12\$[./A-Za-z0-9]{53}$'
    )
) ON COMMIT DROP;

INSERT INTO demo_accounts VALUES
    ('alloca_demo_admin', 'Minh An', 'ADMIN', NULL, :'admin_hash'),
    ('alloca_demo_eng_manager', 'Gia Huy', 'MANAGER', 'Alloca Demo · Kỹ thuật', :'engineering_manager_hash'),
    ('alloca_demo_eng_employee', 'Thảo Vy', 'EMPLOYEE', 'Alloca Demo · Kỹ thuật', :'engineering_employee_hash'),
    ('alloca_demo_ops_manager', 'Khánh Linh', 'MANAGER', 'Alloca Demo · Vận hành', :'operations_manager_hash'),
    ('alloca_demo_ops_employee', 'Hoàng Nam', 'EMPLOYEE', 'Alloca Demo · Vận hành', :'operations_employee_hash');

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM users
        JOIN demo_accounts ON users.username = demo_accounts.username
            OR users.email = demo_accounts.username || '@alloca.invalid'
    ) OR EXISTS (
        SELECT 1 FROM departments WHERE name IN ('Alloca Demo · Kỹ thuật', 'Alloca Demo · Vận hành')
    ) OR EXISTS (
        SELECT 1 FROM zones WHERE building = 'Alloca Demo Campus'
    ) THEN
        RAISE EXCEPTION 'Alloca demo identifiers already exist. No rows were added.';
    END IF;
END
$$;

INSERT INTO departments (id, name)
VALUES (gen_random_uuid(), 'Alloca Demo · Kỹ thuật'),
       (gen_random_uuid(), 'Alloca Demo · Vận hành');

INSERT INTO users (id, username, email, full_name, role, password_hash, department_id)
SELECT gen_random_uuid(), account.username, account.username || '@alloca.invalid',
       account.full_name, account.role, account.password_hash, department.id
FROM demo_accounts AS account
LEFT JOIN departments AS department ON department.name = account.department_name;

INSERT INTO zones (id, name, floor, building)
VALUES (gen_random_uuid(), 'Khu làm việc Lotus', 'Tầng 2', 'Alloca Demo Campus'),
       (gen_random_uuid(), 'Khu cộng tác Bamboo', 'Tầng 3', 'Alloca Demo Campus');

INSERT INTO resources (
    id, name, type, capacity, status, description, zone_id,
    utilization_threshold, map_x, map_y, map_width, map_height
)
SELECT gen_random_uuid(), fixture.name, fixture.type, fixture.capacity, 'AVAILABLE',
       fixture.description, zone.id, fixture.threshold, fixture.x, fixture.y,
       fixture.width, fixture.height
FROM (VALUES
    ('Khu làm việc Lotus', 'Lotus A · Focus Desk', 'DESK', 1,
     'Bàn yên tĩnh, có màn hình rời và ổ cắm riêng.', 75, 135, 235, 245, 170),
    ('Khu làm việc Lotus', 'Lotus B · Project Room', 'ROOM', 6,
     'Phòng họp nhóm có màn hình trình chiếu và bảng trắng.', 75, 450, 235, 305, 170),
    ('Khu làm việc Lotus', 'Lotus C · Boardroom', 'ROOM', 12,
     'Phòng họp lớn dành cho review và trình bày.', 80, 825, 235, 455, 170),
    ('Khu cộng tác Bamboo', 'Bamboo A · Workshop', 'ROOM', 10,
     'Không gian workshop với bàn ghép và bảng di động.', 80, 135, 235, 350, 170),
    ('Khu cộng tác Bamboo', 'Bamboo B · Design Desk', 'DESK', 1,
     'Bàn làm việc gần khu workshop.', 75, 555, 235, 270, 170),
    ('Khu cộng tác Bamboo', 'Bamboo C · Presentation Kit', 'EQUIPMENT', 1,
     'Bộ máy chiếu và cáp trình chiếu có thể đặt trước.', 70, 895, 235, 385, 170)
) AS fixture(zone_name, name, type, capacity, description, threshold, x, y, width, height)
JOIN zones AS zone ON zone.name = fixture.zone_name AND zone.building = 'Alloca Demo Campus';

INSERT INTO resource_schedules (id, resource_id, day_of_week, start_time, end_time)
SELECT gen_random_uuid(), resource.id, day, TIME '09:00', TIME '17:00'
FROM resources AS resource
JOIN zones AS zone ON zone.id = resource.zone_id AND zone.building = 'Alloca Demo Campus'
CROSS JOIN generate_series(1, 7) AS weekday(day);

WITH demo_slots AS (
    SELECT (current_timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')::date + calendar.offset_days AS booking_day,
           fixture.*
    FROM generate_series(1, 7) AS calendar(offset_days)
    CROSS JOIN (VALUES
        ('Lotus B · Project Room', 'alloca_demo_eng_employee', TIME '10:00', TIME '11:00', 'Lên kế hoạch sprint'),
        ('Lotus C · Boardroom', 'alloca_demo_ops_manager', TIME '09:00', TIME '13:00', 'Rà soát vận hành'),
        ('Lotus C · Boardroom', 'alloca_demo_ops_employee', TIME '13:00', TIME '17:00', 'Chuẩn bị trình bày')
    ) AS fixture(resource_name, owner_username, start_at, end_at, purpose)
), created AS (
    INSERT INTO bookings (id, resource_id, user_id, created_by, start_time, end_time, status, purpose)
    SELECT gen_random_uuid(), resource.id, owner.id, owner.id,
           (slot.booking_day + slot.start_at) AT TIME ZONE 'Asia/Ho_Chi_Minh',
           (slot.booking_day + slot.end_at) AT TIME ZONE 'Asia/Ho_Chi_Minh',
           'CONFIRMED', slot.purpose
    FROM demo_slots AS slot
    JOIN resources AS resource ON resource.name = slot.resource_name
    JOIN zones AS zone ON zone.id = resource.zone_id AND zone.building = 'Alloca Demo Campus'
    JOIN users AS owner ON owner.username = slot.owner_username
    RETURNING id, created_by
)
INSERT INTO booking_status_history (id, booking_id, new_status, changed_by)
SELECT gen_random_uuid(), id, 'CONFIRMED', created_by FROM created;

COMMIT;
