package com.alloca.notification.service;

import com.alloca.booking.domain.Booking;
import com.alloca.booking.domain.BookingStatus;
import com.alloca.booking.repository.BookingRepository;
import com.alloca.resource.repository.ResourceRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ReminderWorker {
    private final BookingRepository bookings;
    private final ResourceRepository resources;
    private final NotificationService notifications;
    private final NotificationSettingsService settings;
    private final Clock clock;

    public ReminderWorker(BookingRepository bookings, ResourceRepository resources, NotificationService notifications,
                          NotificationSettingsService settings, Clock clock) {
        this.bookings = bookings;
        this.resources = resources;
        this.notifications = notifications;
        this.settings = settings;
        this.clock = clock;
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void process(UUID bookingId) {
        UUID resourceId = bookings.findResourceIdById(bookingId).orElse(null);
        if (resourceId == null || resources.findByIdForUpdate(resourceId).isEmpty()) return;
        Booking booking = bookings.findByIdForUpdate(bookingId).orElse(null);
        if (booking == null || booking.getStatus() != BookingStatus.CONFIRMED || booking.getReminderSentAt() != null) return;
        Instant now = clock.instant();
        Instant due = booking.getStartTime().minus(Duration.ofMinutes(settings.getReminderMinutes()));
        if (booking.getCreatedAt().isAfter(due) || now.isBefore(due) || !now.isBefore(booking.getStartTime())
                || now.isAfter(due.plus(Duration.ofMinutes(5)))) return;
        if (notifications.remindBooking(booking, now)) {
            booking.setReminderSentAt(now);
            bookings.save(booking);
        }
    }
}
