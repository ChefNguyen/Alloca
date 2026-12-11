package com.alloca.notification.dto;

import com.alloca.notification.domain.Notification;
import com.alloca.notification.domain.NotificationType;
import java.time.Instant;
import java.util.UUID;

public record NotificationResponse(UUID id, NotificationType type, String title, String message,
                                   UUID bookingId, UUID alertId, boolean isRead, Instant readAt, Instant createdAt) {
    public static NotificationResponse from(Notification notification) {
        return new NotificationResponse(notification.getId(), notification.getEventType(), notification.getTitle(),
                notification.getMessage(), notification.getBookingId(), notification.getAlertId(),
                notification.isRead(), notification.getReadAt(), notification.getCreatedAt());
    }
}
