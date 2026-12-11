package com.alloca.booking.service;

import java.sql.Timestamp;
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

@Slf4j
@Component
@ConditionalOnProperty(name = "alloca.completion.enabled", havingValue = "true", matchIfMissing = true)
public class BookingCompletionJob {
    private final JdbcTemplate jdbc;
    private final BookingCompletionWorker worker;
    private final Clock clock;

    public BookingCompletionJob(JdbcTemplate jdbc, BookingCompletionWorker worker, Clock clock) {
        this.jdbc = jdbc;
        this.worker = worker;
        this.clock = clock;
    }

    @Scheduled(fixedDelayString = "${alloca.completion.interval-ms:60000}")
    public void runScheduled() { processCandidates(); }

    @EventListener(ApplicationReadyEvent.class)
    public void onStartup() { processCandidates(); }

    private void processCandidates() {
        Instant now = clock.instant();
        UUID lastId = new UUID(0, 0);
        while (true) {
            List<UUID> ids = jdbc.queryForList("""
                    select id from bookings where status = 'CONFIRMED' and end_time <= ? and id > ?
                    order by id limit 100
                    """, UUID.class, Timestamp.from(now), lastId);
            if (ids.isEmpty()) break;
            for (UUID id : ids) {
                try { worker.process(id); }
                catch (RuntimeException ex) { log.error("Completion failed for booking {} ({})", id, ex.getClass().getSimpleName()); }
            }
            lastId = ids.get(ids.size() - 1);
            if (ids.size() < 100) break;
        }
    }
}
