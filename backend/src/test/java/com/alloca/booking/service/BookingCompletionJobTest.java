package com.alloca.booking.service;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

class BookingCompletionJobTest {
    @Test
    void startupAndScheduledScansProcessCandidates() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        BookingCompletionWorker worker = mock(BookingCompletionWorker.class);
        UUID id = UUID.randomUUID();
        when(jdbc.queryForList(any(String.class), eq(UUID.class), any(), any())).thenReturn(List.of(id));
        var job = new BookingCompletionJob(jdbc, worker, Clock.fixed(Instant.EPOCH, ZoneOffset.UTC));
        job.onStartup();
        job.runScheduled();
        verify(worker, times(2)).process(id);
    }
}
