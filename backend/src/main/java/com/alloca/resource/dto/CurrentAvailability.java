package com.alloca.resource.dto;

import java.util.UUID;

/** Current directory state, without booking or owner details. */
public record CurrentAvailability(UUID resourceId, String state) {}
