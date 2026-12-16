package com.alloca.notification.controller;

import com.alloca.auth.security.UserPrincipal;
import com.alloca.common.dto.PageResponse;
import com.alloca.notification.domain.NotificationType;
import com.alloca.notification.dto.NotificationResponse;
import com.alloca.notification.service.NotificationQueryService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Notifications", description = "In-app notifications and reminder settings")
@RestController
@RequestMapping("/api/v1/notifications")
public class NotificationController {
    private final NotificationQueryService notifications;

    public NotificationController(NotificationQueryService notifications) {
        this.notifications = notifications;
    }

    @Operation(summary = "List my notifications", description = "Returns only notifications for the authenticated user.")
    @GetMapping
    public PageResponse<NotificationResponse> list(@AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) Boolean read, @RequestParam(required = false) NotificationType type,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) String sort) {
        return notifications.list(principal.getId(), read, type, page, size, sort);
    }

    @Operation(summary = "Mark one of my notifications as read", description = "Only the recipient may mark it as read.")
    @PatchMapping("/{notificationId}/read")
    public NotificationResponse markRead(@AuthenticationPrincipal UserPrincipal principal, @PathVariable UUID notificationId) {
        return notifications.markRead(principal.getId(), notificationId);
    }

    @Operation(summary = "Mark all my notifications as read", description = "Applies only to the authenticated user.")
    @PatchMapping("/read-all")
    public ResponseEntity<Void> markAllRead(@AuthenticationPrincipal UserPrincipal principal) {
        notifications.markAllRead(principal.getId());
        return ResponseEntity.noContent().build();
    }
}
