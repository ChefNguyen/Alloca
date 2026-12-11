package com.alloca.booking.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import com.alloca.booking.domain.Booking;
import com.alloca.booking.domain.BookingStatus;
import com.alloca.booking.domain.BookingStatusHistory;
import com.alloca.booking.repository.BookingRepository;
import com.alloca.booking.repository.BookingStatusHistoryRepository;
import com.alloca.resource.domain.Resource;
import com.alloca.resource.domain.ResourceStatus;
import com.alloca.resource.repository.ResourceRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class BookingCompletionWorkerTest {
    private final BookingRepository bookings = mock(BookingRepository.class);
    private final BookingStatusHistoryRepository history = mock(BookingStatusHistoryRepository.class);
    private final ResourceRepository resources = mock(ResourceRepository.class);
    private final Instant now = Instant.parse("2026-12-09T00:00:00Z");
    private final BookingCompletionWorker worker = new BookingCompletionWorker(bookings, history, resources, Clock.fixed(now, ZoneOffset.UTC));

    @Test
    void completesAtEndTimeAndIsIdempotent() {
        Booking booking = booking(now);
        worker.process(booking.getId());
        worker.process(booking.getId());
        assertThat(booking.getStatus()).isEqualTo(BookingStatus.COMPLETED);
        assertThat(booking.getUpdatedAt()).isEqualTo(now);
        var captured = ArgumentCaptor.forClass(BookingStatusHistory.class);
        verify(history).save(captured.capture());
        assertThat(captured.getValue().getChangedBy()).isNull();
        assertThat(captured.getValue().getOldStatus()).isEqualTo(BookingStatus.CONFIRMED);
        assertThat(captured.getValue().getNewStatus()).isEqualTo(BookingStatus.COMPLETED);
    }

    @Test
    void ignoresFutureAndCancelledBookings() {
        Booking future = booking(now.plusSeconds(1));
        worker.process(future.getId());
        Booking cancelled = booking(now.minusSeconds(1));
        cancelled.setStatus(BookingStatus.CANCELLED);
        worker.process(cancelled.getId());
        verify(history, never()).save(any());
        assertThat(future.getStatus()).isEqualTo(BookingStatus.CONFIRMED);
        assertThat(cancelled.getStatus()).isEqualTo(BookingStatus.CANCELLED);
    }

    private Booking booking(Instant end) {
        var resource = new Resource(UUID.randomUUID(), ResourceStatus.AVAILABLE);
        var booking = new Booking(UUID.randomUUID(), resource, null, null, end.minusSeconds(1800), end, null, now);
        when(bookings.findResourceIdById(booking.getId())).thenReturn(Optional.of(resource.getId()));
        when(resources.findByIdForUpdate(resource.getId())).thenReturn(Optional.of(resource));
        when(bookings.findByIdForUpdate(booking.getId())).thenReturn(Optional.of(booking));
        return booking;
    }
}
