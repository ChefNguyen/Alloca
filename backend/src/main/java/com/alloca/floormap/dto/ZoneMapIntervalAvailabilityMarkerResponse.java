package com.alloca.floormap.dto;

import com.alloca.resource.domain.ResourceStatus;
import com.alloca.resource.dto.MapPosition;
import java.util.UUID;

/** OpenAPI {@code ZoneMapIntervalAvailabilityMarker}. */
public record ZoneMapIntervalAvailabilityMarkerResponse(
        UUID resourceId,
        ResourceStatus status,
        MapPosition mapPosition,
        boolean available) {
}
