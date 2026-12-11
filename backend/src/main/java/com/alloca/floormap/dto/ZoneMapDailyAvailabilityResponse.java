package com.alloca.floormap.dto;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** OpenAPI {@code ZoneMapDailyAvailability}. */
public record ZoneMapDailyAvailabilityResponse(
        UUID zoneId,
        LocalDate date,
        String timezone,
        List<ZoneMapAvailabilityMarkerResponse> markers) {
}
