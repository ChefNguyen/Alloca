package com.alloca.notification.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

public record NotificationSettingsWriteRequest(@NotNull @Min(1) @Max(1440) Integer reminderMinutesBefore) {}
