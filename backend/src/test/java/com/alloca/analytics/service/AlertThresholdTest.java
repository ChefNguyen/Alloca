package com.alloca.analytics.service;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import com.alloca.analytics.repository.AlertRepository;
import com.alloca.auth.repository.UserRepository;
import com.alloca.booking.domain.Booking;
import com.alloca.booking.repository.BookingRepository;
import com.alloca.notification.service.NotificationService;
import com.alloca.resource.domain.Resource;
import com.alloca.resource.domain.ResourceSchedule;
import com.alloca.resource.domain.ResourceStatus;
import com.alloca.resource.repository.ResourceRepository;
import com.alloca.resource.repository.ResourceScheduleRepository;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;

class AlertThresholdTest {
    @Test
    void comparesUnroundedRatioToThreshold() {
        var resources = mock(ResourceRepository.class);
        var schedules = mock(ResourceScheduleRepository.class);
        var bookings = mock(BookingRepository.class);
        var alerts = mock(AlertRepository.class);
        var users = mock(UserRepository.class);
        var worker = new AlertEvaluationWorker(resources, schedules, bookings, alerts, users, mock(NotificationService.class));
        UUID id = UUID.randomUUID();
        var resource = new Resource(id, ResourceStatus.AVAILABLE);
        resource.setUtilizationThreshold(new BigDecimal("33.33"));
        LocalDate monday = LocalDate.of(2026, 10, 5);
        Instant start = monday.atTime(9, 0).atZone(AnalyticsService.BUSINESS_ZONE).toInstant();
        var booking = new Booking(UUID.randomUUID(), resource, null, null, start, start.plusSeconds(1800), null, start);
        when(resources.findByIdForUpdate(id)).thenReturn(Optional.of(resource));
        when(schedules.findByResourceIdIn(List.of(id))).thenReturn(List.of(new ResourceSchedule(UUID.randomUUID(), id, DayOfWeek.MONDAY, LocalTime.of(9, 0), LocalTime.of(10, 30))));
        when(bookings.findBookingsIntersectingPeriod(any(), any(), any(), any())).thenReturn(List.of(booking));
        when(alerts.findByResourceIdAndAlertTypeAndStatusIn(any(), any(), any())).thenReturn(Optional.empty());
        worker.evaluate(id, monday.plusDays(7), start.plusSeconds(604800));
        verify(alerts).save(any());
    }
}
