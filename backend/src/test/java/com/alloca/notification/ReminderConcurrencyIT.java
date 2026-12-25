package com.alloca.notification;

import static org.assertj.core.api.Assertions.assertThat;
import com.alloca.notification.service.ReminderWorker;
import com.alloca.booking.service.BookingService;
import com.alloca.auth.security.UserPrincipal;
import com.alloca.auth.domain.Role;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import java.util.concurrent.CountDownLatch;
import com.alloca.notification.service.NotificationDeliveryJob;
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
import org.junit.jupiter.api.Timeout;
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

@SpringBootTest(properties={"spring.config.location=classpath:booking-integration-test.properties", "JWT_SECRET=reminder-integration-test-secret-at-least-32-bytes", "alloca.reminders.enabled=false"})
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
@Testcontainers @Import(ReminderConcurrencyIT.FixedClock.class) @Timeout(90)
class ReminderConcurrencyIT {
    static final Instant NOW = Instant.parse("2030-06-10T00:45:00Z");
    @Container @ServiceConnection static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");
    @TestConfiguration static class FixedClock { @Bean @Primary Clock testClock() { return Clock.fixed(NOW, ZoneOffset.UTC); } }
    @Autowired JdbcTemplate jdbc;
    @Autowired ReminderWorker worker;
    @Autowired BookingService bookingService;
    @Autowired PlatformTransactionManager transactions;
    UUID booking, owner, resource;
    @BeforeEach void setup() {
        jdbc.execute("truncate notifications, notification_outbox, alerts, booking_status_history, bookings, resource_schedules, resources, zones, users, departments cascade");
        UUID user=UUID.randomUUID(), zone=UUID.randomUUID(); resource=UUID.randomUUID(); owner=user; booking=UUID.randomUUID();
        jdbc.update("insert into users(id,username,email,password_hash,full_name,role) values (?,?,?,?,?,?)",user,"owner","owner@example.invalid","hash","Owner","EMPLOYEE");
        jdbc.update("insert into zones(id,name,floor,building) values (?,?,?,?)",zone,"Zone","1","Building");
        jdbc.update("insert into resources(id,name,type,capacity,status,zone_id) values (?,?,?,?,?,?)",resource,"Room","ROOM",2,"AVAILABLE",zone);
        jdbc.update("insert into bookings(id,resource_id,user_id,created_by,start_time,end_time,created_at,updated_at) values (?,?,?,?,?,?,?,?)",booking,resource,user,user,java.sql.Timestamp.from(NOW.plusSeconds(900)),java.sql.Timestamp.from(NOW.plusSeconds(2700)),java.sql.Timestamp.from(NOW.minusSeconds(60)),java.sql.Timestamp.from(NOW.minusSeconds(60)));
        jdbc.update("insert into app_settings(singleton_id,reminder_lead_minutes) values (1,15) on conflict(singleton_id) do update set reminder_lead_minutes=15,updated_by=null");
    }
    @Test void scheduledAndStartupScansAreIdempotent() {
        NotificationDeliveryJob job = new NotificationDeliveryJob(jdbc, worker, Clock.fixed(NOW, ZoneOffset.UTC));
        job.onStartup(); job.runScheduled();
        assertThat(jdbc.queryForObject("select count(*) from notifications where event_type='BOOKING_REMINDER'", Integer.class)).isEqualTo(1);
        assertThat(jdbc.queryForObject("select reminder_sent_at from bookings where id=?", java.sql.Timestamp.class, booking).toInstant()).isEqualTo(NOW);
    }
    @Test void failedReminderInsertRollsBackAndCanRetry() {
        jdbc.execute("create function reject_reminder_test() returns trigger language plpgsql as $$ begin raise exception 'test failure'; end $$");
        jdbc.execute("create trigger reject_reminder_test before insert on notifications for each row execute function reject_reminder_test()");
        try {
            org.assertj.core.api.Assertions.assertThatThrownBy(() -> worker.process(booking)).isInstanceOf(RuntimeException.class);
            assertThat(jdbc.queryForObject("select count(*) from notifications", Integer.class)).isZero();
            assertThat(jdbc.queryForObject("select reminder_sent_at from bookings where id=?", java.sql.Timestamp.class, booking)).isNull();
        } finally {
            jdbc.execute("drop trigger reject_reminder_test on notifications");
            jdbc.execute("drop function reject_reminder_test()");
        }
        worker.process(booking);
        assertThat(jdbc.queryForObject("select count(*) from notifications", Integer.class)).isEqualTo(1);
    }
    @Test void cancellationCommittedBeforeReminderLockPreventsReminder() throws Exception {
        CountDownLatch cancelled = new CountDownLatch(1), release = new CountDownLatch(1);
        var pool = Executors.newFixedThreadPool(2);
        try {
            var cancel = pool.submit(() -> new TransactionTemplate(transactions).execute(status -> {
                bookingService.cancelBooking(booking, null, new UserPrincipal(owner, "owner", Role.EMPLOYEE, null));
                cancelled.countDown();
                try { if (!release.await(10, TimeUnit.SECONDS)) throw new IllegalStateException("timeout"); }
                catch (InterruptedException ex) { Thread.currentThread().interrupt(); throw new IllegalStateException(ex); }
                return null;
            }));
            assertThat(cancelled.await(10, TimeUnit.SECONDS)).isTrue();
            var reminder = pool.submit(() -> worker.process(booking));
            release.countDown();
            cancel.get(20, TimeUnit.SECONDS); reminder.get(20, TimeUnit.SECONDS);
            assertThat(jdbc.queryForObject("select status from bookings where id=?", String.class, booking)).isEqualTo("CANCELLED");
            assertThat(jdbc.queryForObject("select count(*) from notifications where event_type='BOOKING_REMINDER'", Integer.class)).isZero();
            assertThat(jdbc.queryForObject("select reminder_sent_at from bookings where id=?", java.sql.Timestamp.class, booking)).isNull();
        } finally { release.countDown(); pool.shutdownNow(); }
    }
    @Test void concurrentWorkersCreateOneReminder() throws Exception {
        CyclicBarrier barrier = new CyclicBarrier(2); var pool = Executors.newFixedThreadPool(2);
        try {
            Callable<Void> run = () -> { barrier.await(10,TimeUnit.SECONDS); worker.process(booking); return null; };
            for (var future : pool.invokeAll(List.of(run,run))) future.get(30,TimeUnit.SECONDS);
        } finally { pool.shutdownNow(); }
        assertThat(jdbc.queryForObject("select count(*) from notifications where event_type='BOOKING_REMINDER'",Integer.class)).isEqualTo(1);
        assertThat(jdbc.queryForObject("select reminder_sent_at from bookings where id=?",java.sql.Timestamp.class,booking).toInstant()).isEqualTo(NOW);
    }
}
