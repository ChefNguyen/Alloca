BEGIN READ ONLY;

SELECT current_database() AS database, current_schema() AS schema;

SELECT 'users' AS table_name, count(*) AS rows FROM users
UNION ALL SELECT 'departments', count(*) FROM departments
UNION ALL SELECT 'zones', count(*) FROM zones
UNION ALL SELECT 'resources', count(*) FROM resources
UNION ALL SELECT 'resource_schedules', count(*) FROM resource_schedules
UNION ALL SELECT 'bookings', count(*) FROM bookings
ORDER BY table_name;

SELECT role, is_active, count(*) AS accounts
FROM users
GROUP BY role, is_active
ORDER BY role, is_active;

COMMIT;
