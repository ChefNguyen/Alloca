package com.alloca.booking;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.alloca.booking.service.BookingCompletionWorker;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.annotation.DirtiesContext;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@SpringBootTest(properties = {"spring.config.location=classpath:booking-integration-test.properties", "JWT_SECRET=completion-integration-test-secret-at-least-32-bytes", "alloca.completion.enabled=false", "alloca.reminders.enabled=false"})
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
@Testcontainers
@Import(BookingCompletionIT.FixedClock.class)
class BookingCompletionIT {
    static final Instant NOW = Instant.parse("2030-06-10T00:45:00Z");
    @Container @ServiceConnection static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");
    @TestConfiguration static class FixedClock { @Bean @Primary Clock testClock() { return Clock.fixed(NOW, ZoneOffset.UTC); } }
    @Autowired JdbcTemplate jdbc;
    @Autowired BookingCompletionWorker worker;
    UUID booking;

    @BeforeEach void setup() {
        jdbc.execute("truncate notifications, notification_outbox, alerts, booking_status_history, bookings, resource_schedules, resources, zones, users, departments cascade");
        UUID user = UUID.randomUUID(), zone = UUID.randomUUID(), resource = UUID.randomUUID();
        booking = UUID.randomUUID();
        jdbc.update("insert into users(id,username,email,password_hash,full_name,role) values (?,?,?,?,?,?)", user, "owner", "owner@example.invalid", "hash", "Owner", "EMPLOYEE");
        jdbc.update("insert into zones(id,name,floor,building) values (?,?,?,?)", zone, "Zone", "1", "Building");
        jdbc.update("insert into resources(id,name,type,capacity,status,zone_id) values (?,?,?,?,?,?)", resource, "Room", "ROOM", 2, "AVAILABLE", zone);
        jdbc.update("insert into bookings(id,resource_id,user_id,created_by,start_time,end_time,created_at,updated_at) values (?,?,?,?,?,?,?,?)", booking, resource, user, user, Timestamp.from(NOW.minusSeconds(3600)), Timestamp.from(NOW), Timestamp.from(NOW.minusSeconds(7200)), Timestamp.from(NOW.minusSeconds(7200)));
    }

    @Test void concurrentWorkersCreateOneHistoryEntry() throws Exception {
        var barrier = new CyclicBarrier(2);
        var pool = Executors.newFixedThreadPool(2);
        try {
            Callable<Void> task = () -> { barrier.await(10, TimeUnit.SECONDS); worker.process(booking); return null; };
            for (var result : pool.invokeAll(List.of(task, task))) result.get(30, TimeUnit.SECONDS);
        } finally { pool.shutdownNow(); }
        assertThat(jdbc.queryForObject("select status from bookings where id=?", String.class, booking)).isEqualTo("COMPLETED");
        assertThat(jdbc.queryForObject("select count(*) from booking_status_history where booking_id=? and changed_by is null and new_status='COMPLETED'", Integer.class, booking)).isEqualTo(1);
    }

    @Test void failedHistoryInsertRollsBackAndCanRetry() {
        jdbc.execute("create function reject_completion_test() returns trigger language plpgsql as $$ begin raise exception 'test failure'; end $$");
        jdbc.execute("create trigger reject_completion_test before insert on booking_status_history for each row execute function reject_completion_test()");
        try {
            assertThatThrownBy(() -> worker.process(booking)).isInstanceOf(RuntimeException.class);
            assertThat(jdbc.queryForObject("select status from bookings where id=?", String.class, booking)).isEqualTo("CONFIRMED");
        } finally {
            jdbc.execute("drop trigger reject_completion_test on booking_status_history");
            jdbc.execute("drop function reject_completion_test()");
        }
        worker.process(booking);
        assertThat(jdbc.queryForObject("select status from bookings where id=?", String.class, booking)).isEqualTo("COMPLETED");
    }
}
