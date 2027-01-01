package com.alloca.util;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.DriverManager;
import java.sql.Statement;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers
class WorkspaceDemoSeedIT {

    @Container
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @Test
    void seedCanBeRepeatedWithoutDuplicatingFixturesOrOverwritingACustomMap() throws Exception {
        Flyway.configure().dataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword())
                .load().migrate();

        Path scripts = Files.isDirectory(Path.of("scripts")) ? Path.of("scripts") : Path.of("backend/scripts");
        String basicSeed = Files.readString(scripts.resolve("dev-seed.sql"));
        String workspaceSeed = Files.readString(scripts.resolve("report-demo-seed.sql"));

        try (var connection = DriverManager.getConnection(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
             var statement = connection.createStatement()) {
            connection.setAutoCommit(false);
            statement.execute(basicSeed);
            statement.execute(workspaceSeed);
            connection.commit();

            assertThat(count(statement, """
                    SELECT count(*) FROM resources r JOIN zones z ON z.id = r.zone_id
                    WHERE z.floor_map_url = '/demo-maps/studio-wing.png'
                      AND r.map_x + r.map_width <= z.floor_map_width
                      AND r.map_y + r.map_height <= z.floor_map_height
                    """)).isEqualTo(4);
            assertThat(count(statement, """
                    SELECT count(*) FROM resources
                    WHERE description <> '' AND department_id IS NOT NULL AND utilization_threshold IS NOT NULL
                    """)).isEqualTo(22);
            assertThat(count(statement, """
                    SELECT count(*) FROM booking_attendees a
                    JOIN bookings b ON b.id = a.booking_id JOIN resources r ON r.id = b.resource_id
                    WHERE a.delivery_enabled OR a.email NOT LIKE '%@alloca.test' OR r.type <> 'ROOM'
                    """)).isZero();
            assertThat(count(statement, "SELECT count(*) FROM notification_outbox")).isZero();
            long bookings = count(statement, "SELECT count(*) FROM bookings");
            long attendees = count(statement, "SELECT count(*) FROM booking_attendees");
            assertThat(bookings).isPositive();
            assertThat(attendees).isPositive();

            statement.executeUpdate("""
                    UPDATE zones SET floor_map_url = '/custom-studio.png'
                    WHERE floor_map_url = '/demo-maps/studio-wing.png'
                    """);
            statement.execute(workspaceSeed);
            connection.commit();

            assertThat(count(statement, "SELECT count(*) FROM bookings")).isEqualTo(bookings);
            assertThat(count(statement, "SELECT count(*) FROM booking_attendees")).isEqualTo(attendees);
            assertThat(count(statement, "SELECT count(*) FROM zones WHERE floor_map_url = '/custom-studio.png'"))
                    .isEqualTo(1);
        }
    }

    private static long count(Statement statement, String query) throws Exception {
        try (var result = statement.executeQuery(query)) {
            result.next();
            return result.getLong(1);
        }
    }
}
