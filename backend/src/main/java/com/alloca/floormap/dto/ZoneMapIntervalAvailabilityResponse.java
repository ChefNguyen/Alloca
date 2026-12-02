package com.alloca.floormap.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** OpenAPI {@code ZoneMapIntervalAvailability}. */
public record ZoneMapIntervalAvailabilityResponse(
        UUID zoneId,
        String timezone,
        Instant startTime,
        Instant endTime,
        List<ZoneMapIntervalAvailabilityMarkerResponse> markers) {
}
