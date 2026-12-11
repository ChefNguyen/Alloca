package com.alloca.notification.service;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import com.alloca.auth.domain.Role;
import com.alloca.auth.domain.User;
import com.alloca.booking.domain.Booking;
import com.alloca.booking.domain.BookingStatus;
import com.alloca.booking.repository.BookingRepository;
import com.alloca.resource.domain.Resource;
import com.alloca.resource.repository.ResourceRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class ReminderWorkerTest {
    private static final Instant START = Instant.parse("2030-06-10T01:00:00Z");
    private static final Instant DUE = START.minusSeconds(900);
    @Mock BookingRepository bookings;
    @Mock ResourceRepository resources;
    @Mock NotificationService notifications;
    @Mock NotificationSettingsService settings;
    @Mock Resource resource;
    private Booking booking;
    private UUID resourceId;
    @BeforeEach void setup() {
        resourceId = UUID.randomUUID();
        User owner = new User(UUID.randomUUID(), "owner", "owner@example.invalid", "hash", "Owner", Role.EMPLOYEE, null);
        booking = new Booking(UUID.randomUUID(), resource, owner, owner, START, START.plusSeconds(1800), "Test", DUE.minusSeconds(1));
    }
    private void run(Instant now) {
        when(bookings.findResourceIdById(booking.getId())).thenReturn(Optional.of(resourceId));
        when(resources.findByIdForUpdate(resourceId)).thenReturn(Optional.of(resource));
        when(bookings.findByIdForUpdate(booking.getId())).thenReturn(Optional.of(booking));
        new ReminderWorker(bookings, resources, notifications, settings, Clock.fixed(now, ZoneOffset.UTC)).process(booking.getId());
    }
    @Test void dueAndFiveMinutesLateAreEligible() {
        when(settings.getReminderMinutes()).thenReturn(15);
        when(notifications.remindBooking(any(), any())).thenReturn(true);
        run(DUE.plusSeconds(300));
        verify(notifications).remindBooking(booking, DUE.plusSeconds(300));
        verify(bookings).save(booking);
    }
    @Test void exactlyDueAndCreatedAtDueIsEligible() {
        booking.setCreatedAt(DUE);
        when(settings.getReminderMinutes()).thenReturn(15);
        when(notifications.remindBooking(any(), any())).thenReturn(true);
        run(DUE);
        verify(notifications).remindBooking(booking, DUE);
        verify(bookings).save(booking);
    }
    @Test void atStartDoesNotSend() {
        when(settings.getReminderMinutes()).thenReturn(15);
        run(START);
        verifyNoInteractions(notifications);
    }
    @Test void beforeDueDoesNotSend() {
        when(settings.getReminderMinutes()).thenReturn(15);
        run(DUE.minusSeconds(1));
        verifyNoInteractions(notifications);
    }
    @Test void alreadyRemindedDoesNotSendAgain() {
        booking.setReminderSentAt(DUE);
        run(DUE.plusSeconds(1));
        verifyNoInteractions(settings, notifications);
    }
    @Test void laterThanFiveMinutesIsNotEligible() {
        when(settings.getReminderMinutes()).thenReturn(15);
        run(DUE.plusSeconds(301));
        verifyNoInteractions(notifications);
        verify(bookings, never()).save(any());
    }
    @Test void bookingCreatedAfterDueIsNotEligible() {
        booking.setCreatedAt(DUE.plusSeconds(1));
        when(settings.getReminderMinutes()).thenReturn(15);
        run(DUE.plusSeconds(2));
        verifyNoInteractions(notifications);
    }
    @Test void cancelledBookingNeverSends() {
        booking.setStatus(BookingStatus.CANCELLED);
        run(DUE);
        verifyNoInteractions(settings, notifications);
    }
    @Test void inactiveRecipientDoesNotMarkSent() {
        when(settings.getReminderMinutes()).thenReturn(15);
        when(notifications.remindBooking(any(), any())).thenReturn(false);
        run(DUE);
        verify(bookings, never()).save(any());
    }
}
