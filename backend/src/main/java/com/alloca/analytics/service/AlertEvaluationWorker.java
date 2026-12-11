package com.alloca.analytics.service;

import com.alloca.analytics.domain.Alert;
import com.alloca.analytics.domain.AlertStatus;
import com.alloca.analytics.repository.AlertRepository;
import com.alloca.auth.domain.Role;
import com.alloca.auth.domain.User;
import com.alloca.auth.repository.UserRepository;
import com.alloca.booking.domain.BookingStatus;
import com.alloca.booking.repository.BookingRepository;
import com.alloca.notification.service.NotificationService;
import com.alloca.resource.domain.Resource;
import com.alloca.resource.domain.ResourceStatus;
import com.alloca.resource.dto.ResourceResponse;
import com.alloca.resource.repository.ResourceRepository;
import com.alloca.resource.repository.ResourceScheduleRepository;
import com.github.f4b6a3.uuid.UuidCreator;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/** Serializes alert episodes with resource mutations and competing job executions. */
@Service
@RequiredArgsConstructor
public class AlertEvaluationWorker {
    private final ResourceRepository resources;
    private final ResourceScheduleRepository schedules;
    private final BookingRepository bookings;
    private final AlertRepository alerts;
    private final UserRepository users;
    private final NotificationService notifications;

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void evaluate(UUID resourceId, LocalDate date, Instant now) {
        Resource resource = resources.findByIdForUpdate(resourceId).orElse(null);
        if (resource == null) return;
        var active = alerts.findByResourceIdAndAlertTypeAndStatusIn(resourceId, "HIGH_UTILIZATION",
                List.of(AlertStatus.OPEN, AlertStatus.ACKNOWLEDGED));
        if (resource.getStatus() != ResourceStatus.AVAILABLE) {
            active.ifPresent(alert -> alert.resolve("RESOURCE_UNAVAILABLE", now));
            return;
        }
        LocalDate from = date.minusDays(7);
        Instant fromUtc = from.atStartOfDay(AnalyticsService.BUSINESS_ZONE).toInstant();
        Instant toUtc = date.atStartOfDay(AnalyticsService.BUSINESS_ZONE).toInstant();
        int available = AnalyticsService.calculateOperatingMinutes(
                schedules.findByResourceIdIn(List.of(resourceId)), from, date);
        if (available == 0) return;
        int booked = AnalyticsService.calculateScheduledMinutes(bookings.findBookingsIntersectingPeriod(
                List.of(resourceId), List.of(BookingStatus.CONFIRMED, BookingStatus.COMPLETED), fromUtc, toUtc), fromUtc, toUtc);
        double rawPercent = booked * 100.0 / available;
        BigDecimal percent = BigDecimal.valueOf(Math.round(rawPercent * 100.0) / 100.0)
                .setScale(2, RoundingMode.HALF_UP);
        BigDecimal threshold = resource.getUtilizationThreshold() != null
                ? resource.getUtilizationThreshold() : ResourceResponse.DEFAULT_UTILIZATION_THRESHOLD;
        if (BigDecimal.valueOf(booked).multiply(BigDecimal.valueOf(100))
                .compareTo(threshold.multiply(BigDecimal.valueOf(available))) <= 0) {
            active.ifPresent(alert -> alert.resolve("RATE_NORMALIZED", now));
            return;
        }
        if (active.isPresent()) {
            active.get().updateMetrics(percent, booked, available, from, date);
            return;
        }
        UUID id = UuidCreator.getTimeOrderedEpoch();
        Alert alert = new Alert(id, resource, from, date, "HIGH_UTILIZATION:" + resourceId + ":" + id,
                threshold, percent, booked, available, now);
        alerts.save(alert);
        List<User> recipients = resource.getDepartment() == null
                ? users.findByRoleAndIsActiveTrue(Role.ADMIN)
                : users.findByDepartment_IdAndRoleAndIsActiveTrue(resource.getDepartment().getId(), Role.MANAGER);
        for (User recipient : recipients) {
            notifications.dispatchUtilizationAlert(id, recipient.getId(), resource.getName(), percent, now);
        }
    }
}
