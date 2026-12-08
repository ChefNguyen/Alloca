package com.alloca.notification.service;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Processes each reminder in its own transaction, including eligible startup catch-up. */
@Slf4j
@Component
@ConditionalOnProperty(name = "alloca.reminders.enabled", havingValue = "true", matchIfMissing = true)
public class NotificationDeliveryJob {
    private final JdbcTemplate jdbc;
    private final ReminderWorker worker;
    private final Clock clock;

    public NotificationDeliveryJob(JdbcTemplate jdbc, ReminderWorker worker, Clock clock) {
        this.jdbc = jdbc;
        this.worker = worker;
        this.clock = clock;
    }

    @Scheduled(fixedDelayString = "${alloca.reminders.interval-ms:60000}")
    public void runScheduled() { processCandidates(); }

    @EventListener(ApplicationReadyEvent.class)
    public void onStartup() { processCandidates(); }

    private void processCandidates() {
        Instant now = clock.instant();
        UUID lastId = new UUID(0, 0);
        while (true) {
            List<UUID> ids = jdbc.queryForList("""
                    select b.id from bookings b cross join app_settings s
                    where s.singleton_id=1 and b.status='CONFIRMED' and b.reminder_sent_at is null
                      and b.id > ? and b.start_time > ?
                      and b.start_time - s.reminder_lead_minutes * interval '1 minute' <= ?
                      and b.start_time - s.reminder_lead_minutes * interval '1 minute' >= cast(? as timestamptz) - interval '5 minutes'
                      and b.created_at <= b.start_time - s.reminder_lead_minutes * interval '1 minute'
                    order by b.id limit 100
                    """, UUID.class, lastId, java.sql.Timestamp.from(now), java.sql.Timestamp.from(now), java.sql.Timestamp.from(now));
            if (ids.isEmpty()) break;
            for (UUID id : ids) {
                try { worker.process(id); }
                catch (RuntimeException ex) { log.error("Reminder failed for booking {} ({})", id, ex.getClass().getSimpleName()); }
            }
            lastId = ids.get(ids.size() - 1);
            if (ids.size() < 100) break;
        }
    }
}
