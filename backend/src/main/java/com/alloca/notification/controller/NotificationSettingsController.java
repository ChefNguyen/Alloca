package com.alloca.notification.controller;

import com.alloca.auth.security.UserPrincipal;
import com.alloca.notification.dto.NotificationSettingsWriteRequest;
import com.alloca.notification.service.NotificationSettingsService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Notifications", description = "In-app notifications and reminder settings")
@RestController
@RequestMapping("/api/v1/system/settings")
@PreAuthorize("hasRole('ADMIN')")
public class NotificationSettingsController {
    private final NotificationSettingsService settings;
    public NotificationSettingsController(NotificationSettingsService settings) { this.settings = settings; }
    public record Response(int reminderMinutesBefore) {}
    @Operation(summary = "Get the reminder lead time", description = "Requires ADMIN role.")
    @GetMapping
    public Response get() { return new Response(settings.getReminderMinutes()); }
    @Operation(summary = "Update the reminder lead time", description = "Requires ADMIN role. Applies to bookings not yet reminded.")
    @PatchMapping
    public Response update(@AuthenticationPrincipal UserPrincipal principal,
                           @Valid @RequestBody NotificationSettingsWriteRequest request) {
        return new Response(settings.updateReminderMinutes(request.reminderMinutesBefore(), principal.getId()));
    }
}
