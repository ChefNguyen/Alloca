package com.alloca.floormap.dto;

import com.alloca.resource.domain.ResourceStatus;
import com.alloca.resource.dto.MapPosition;
import java.util.UUID;

/** OpenAPI {@code ZoneMapAvailabilityMarker}. */
public record ZoneMapAvailabilityMarkerResponse(
        UUID resourceId,
        ResourceStatus status,
        MapPosition mapPosition,
        DailyMarkerAvailability availability) {
}
