package com.alloca.notification.service;

import com.alloca.common.dto.PageResponse;
import com.alloca.common.exception.ApiException;
import com.alloca.common.exception.ErrorCode;
import com.alloca.notification.domain.Notification;
import com.alloca.notification.domain.NotificationType;
import com.alloca.notification.dto.NotificationResponse;
import com.alloca.notification.repository.NotificationRepository;
import java.time.Clock;
import java.util.Set;
import java.util.UUID;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class NotificationQueryService {
    private static final Set<String> SORT_FIELDS = Set.of("createdAt", "id", "readAt", "type");
    private final NotificationRepository notifications;
    private final Clock clock;

    public NotificationQueryService(NotificationRepository notifications, Clock clock) {
        this.notifications = notifications;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public PageResponse<NotificationResponse> list(UUID userId, Boolean read, NotificationType type,
                                                    int page, int size, String sort) {
        if (page < 0) throw ApiException.invalidField("page", "must be at least 0");
        if (size < 1 || size > 100) throw ApiException.invalidField("size", "must be between 1 and 100");
        String[] parts = (sort == null ? "createdAt,desc" : sort).split(",", -1);
        if (parts.length != 2 || !SORT_FIELDS.contains(parts[0])
                || !(parts[1].equalsIgnoreCase("asc") || parts[1].equalsIgnoreCase("desc"))) {
            throw ApiException.invalidField("sort", "Invalid notification sort");
        }
        String field = parts[0].equals("type") ? "eventType" : parts[0];
        Sort ordering = Sort.by(Sort.Direction.fromString(parts[1]), field);
        if (!field.equals("id")) ordering = ordering.and(Sort.by("id"));
        Specification<Notification> scope = (root, query, cb) -> {
            var predicate = cb.equal(root.get("userId"), userId);
            if (read != null) predicate = cb.and(predicate, cb.equal(root.get("read"), read));
            if (type != null) predicate = cb.and(predicate, cb.equal(root.get("eventType"), type));
            return predicate;
        };
        return PageResponse.of(notifications.findAll(scope, PageRequest.of(page, size, ordering)), NotificationResponse::from);
    }

    @Transactional
    public NotificationResponse markRead(UUID userId, UUID notificationId) {
        notifications.markRead(notificationId, userId, clock.instant());
        return NotificationResponse.from(notifications.findByIdAndUserId(notificationId, userId)
                .orElseThrow(() -> ApiException.notFound(ErrorCode.NOTIFICATION_NOT_FOUND, "Notification not found")));
    }

    @Transactional
    public void markAllRead(UUID userId) {
        notifications.markAllRead(userId, clock.instant());
    }
}
