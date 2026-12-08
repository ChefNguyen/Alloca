package com.alloca.booking.service;

import com.alloca.booking.domain.BookingStatus;
import com.alloca.booking.domain.BookingStatusHistory;
import com.alloca.booking.repository.BookingRepository;
import com.alloca.booking.repository.BookingStatusHistoryRepository;
import com.alloca.resource.repository.ResourceRepository;
import com.github.f4b6a3.uuid.UuidCreator;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class BookingCompletionWorker {
    private final BookingRepository bookings;
    private final BookingStatusHistoryRepository history;
    private final ResourceRepository resources;
    private final Clock clock;

    public BookingCompletionWorker(BookingRepository bookings, BookingStatusHistoryRepository history,
                                   ResourceRepository resources, Clock clock) {
        this.bookings = bookings;
        this.history = history;
        this.resources = resources;
        this.clock = clock;
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void process(UUID bookingId) {
        UUID resourceId = bookings.findResourceIdById(bookingId).orElse(null);
        if (resourceId == null || resources.findByIdForUpdate(resourceId).isEmpty()) return;
        var booking = bookings.findByIdForUpdate(bookingId).orElse(null);
        Instant now = clock.instant();
        if (booking == null || booking.getStatus() != BookingStatus.CONFIRMED || booking.getEndTime().isAfter(now)) return;
        booking.setStatus(BookingStatus.COMPLETED);
        booking.setUpdatedAt(now);
        bookings.save(booking);
        history.save(new BookingStatusHistory(UuidCreator.getTimeOrderedEpoch(), booking,
                BookingStatus.CONFIRMED, BookingStatus.COMPLETED, null, null, now));
    }
}
