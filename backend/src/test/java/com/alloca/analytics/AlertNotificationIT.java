package com.alloca.analytics;

import static org.assertj.core.api.Assertions.assertThat;

import com.alloca.analytics.service.AlertEvaluationWorker;
import com.alloca.analytics.service.AnalyticsService;
import com.alloca.analytics.domain.AlertStatus;
import com.alloca.auth.domain.Role;
import com.alloca.auth.security.UserPrincipal;
import org.springframework.data.domain.PageRequest;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.annotation.DirtiesContext;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@SpringBootTest(properties = {"spring.config.location=classpath:booking-integration-test.properties",
        "JWT_SECRET=alert-notification-test-secret-at-least-32-bytes", "alloca.reminders.enabled=false"})
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
@Testcontainers
@Timeout(90)
class AlertNotificationIT {
    @Container @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");
    @Autowired AlertEvaluationWorker worker;
    @Autowired AnalyticsService analytics;
    @Autowired JdbcTemplate jdbc;
    private static final LocalDate DAY = LocalDate.of(2030, 6, 17);
    private static final Instant NOW = Instant.parse("2030-06-16T17:05:00Z");
    private UUID resource;
    private UUID manager;
    private UUID admin;

    @BeforeEach
    void seed() {
        jdbc.execute("truncate notifications, notification_outbox, alerts, booking_status_history, bookings, resource_schedules, resources, zones, users, departments cascade");
        UUID dept = UUID.randomUUID();
        UUID zone = UUID.randomUUID();
        resource = UUID.randomUUID(); manager = UUID.randomUUID(); admin = UUID.randomUUID();
        jdbc.update("insert into departments(id,name) values (?,?)", dept, "Test department");
        jdbc.update("insert into zones(id,name,floor,building) values (?,?,?,?)", zone, "Test zone", "1", "Test");
        jdbc.update("insert into users(id,username,email,password_hash,full_name,role,department_id) values (?,?,?,?,?,?,?)",
                manager, "manager", "manager@example.invalid", "unused", "Manager", "MANAGER", dept);
        jdbc.update("insert into users(id,username,email,password_hash,full_name,role) values (?,?,?,?,?,?)",
                admin, "admin", "admin@example.invalid", "unused", "Admin", "ADMIN");
        jdbc.update("insert into resources(id,name,type,capacity,status,zone_id,department_id) values (?,?,?,?,?,?,?)",
                resource, "Room", "ROOM", 5, "AVAILABLE", zone, dept);
        jdbc.update("insert into resource_schedules(id,resource_id,day_of_week,start_time,end_time) values (?,?,1,'09:00','10:00')",
                UUID.randomUUID(), resource);
        jdbc.update("insert into bookings(id,resource_id,user_id,created_by,start_time,end_time) values (?,?,?,?,'2030-06-10T02:00:00Z','2030-06-10T03:00:00Z')",
                UUID.randomUUID(), resource, manager, manager);
    }

    @Test
    void acknowledgmentSurvivesReloadAndResolution() {
        Instant triggered = Instant.now().minusSeconds(600);
        worker.evaluate(resource, DAY, triggered);
        UUID id = jdbc.queryForObject("select id from alerts", UUID.class);
        var principal = new UserPrincipal(admin, "admin", Role.ADMIN, null);
        var acknowledged = analytics.acknowledgeAlert(principal, id);
        assertThat(acknowledged.acknowledgedAt()).isAfter(triggered.plusSeconds(500));
        jdbc.update("update bookings set status='CANCELLED'");
        worker.evaluate(resource, DAY, Instant.now());

        var resolved = analytics.listAlerts(principal, AlertStatus.RESOLVED, resource, null, PageRequest.of(0, 10))
                .items().get(0);
        assertThat(resolved.acknowledgedBy()).isEqualTo(admin);
        assertThat(resolved.acknowledgedAt()).isEqualTo(acknowledged.acknowledgedAt());
        assertThat(resolved.resolvedAt()).isAfterOrEqualTo(resolved.acknowledgedAt());
    }

    @Test
    void legacyAcknowledgmentWithUnknownTimeDoesNotInventTimestamp() {
        worker.evaluate(resource, DAY, NOW);
        jdbc.update("update alerts set status='ACKNOWLEDGED', acknowledged_by=?", admin);
        var principal = new UserPrincipal(admin, "admin", Role.ADMIN, null);
        var alert = analytics.listAlerts(principal, AlertStatus.ACKNOWLEDGED, resource, null, PageRequest.of(0, 10))
                .items().get(0);
        assertThat(alert.acknowledgedBy()).isEqualTo(admin);
        assertThat(alert.acknowledgedAt()).isNull();
    }

    @Test
    void concurrentEvaluationsCreateOneEpisodeAndOneNotification() throws Exception {
        CyclicBarrier barrier = new CyclicBarrier(2);
        var pool = Executors.newFixedThreadPool(2);
        try {
            Callable<Void> evaluate = () -> { barrier.await(10, TimeUnit.SECONDS); worker.evaluate(resource, DAY, NOW); return null; };
            for (var future : pool.invokeAll(List.of(evaluate, evaluate))) future.get(30, TimeUnit.SECONDS);
        } finally { pool.shutdownNow(); }
        assertThat(count("alerts")).isEqualTo(1);
        assertThat(count("notifications")).isEqualTo(1);
        assertThat(jdbc.queryForObject("select user_id from notifications", UUID.class)).isEqualTo(manager);
    }

    @Test
    void recoveryAndRebreachInSamePeriodStartsNewEpisodeWithoutPeriodKeyCollision() {
        worker.evaluate(resource, DAY, NOW);
        jdbc.update("update bookings set status='CANCELLED'");
        worker.evaluate(resource, DAY, NOW.plusSeconds(60));
        assertThat(jdbc.queryForObject("select status from alerts", String.class)).isEqualTo("RESOLVED");
        jdbc.update("update bookings set status='CONFIRMED'");
        worker.evaluate(resource, DAY, NOW.plusSeconds(120));
        worker.evaluate(resource, DAY, NOW.plusSeconds(180));
        assertThat(count("alerts")).isEqualTo(2);
        assertThat(count("notifications")).isEqualTo(2);
        assertThat(jdbc.queryForObject("select count(*) from alerts where status='OPEN'", Integer.class)).isEqualTo(1);
    }

    @Test
    void sharedResourceNotifiesAdminAndMissingManagerDoesNotBroadcast() {
        jdbc.update("update users set is_active=false where id=?", manager);
        worker.evaluate(resource, DAY, NOW);
        assertThat(count("alerts")).isEqualTo(1);
        assertThat(count("notifications")).isZero();
        jdbc.update("update alerts set status='RESOLVED'");
        jdbc.update("update resources set department_id=null");
        worker.evaluate(resource, DAY, NOW);
        assertThat(jdbc.queryForObject("select user_id from notifications", UUID.class)).isEqualTo(admin);
    }

    @Test
    void notificationFailureRollsBackEpisodeAndRetryCanSucceed() {
        jdbc.execute("create function reject_test_notification() returns trigger language plpgsql as $$ begin raise exception 'test failure'; end $$");
        jdbc.execute("create trigger reject_test_notification before insert on notifications for each row execute function reject_test_notification()");
        try {
            org.assertj.core.api.Assertions.assertThatThrownBy(() -> worker.evaluate(resource, DAY, NOW))
                    .isInstanceOf(RuntimeException.class);
            assertThat(count("alerts")).isZero();
            assertThat(count("notifications")).isZero();
        } finally {
            jdbc.execute("drop trigger reject_test_notification on notifications");
            jdbc.execute("drop function reject_test_notification()");
        }
        worker.evaluate(resource, DAY, NOW);
        assertThat(count("alerts")).isEqualTo(1);
        assertThat(count("notifications")).isEqualTo(1);
    }

    private int count(String table) { return jdbc.queryForObject("select count(*) from " + table, Integer.class); }
}
