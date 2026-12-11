package com.alloca.floormap.controller;

import com.alloca.common.exception.ApiException;
import com.alloca.common.exception.ErrorCode;
import com.alloca.floormap.dto.ZoneMapDailyAvailabilityResponse;
import com.alloca.floormap.dto.ZoneMapIntervalAvailabilityResponse;
import com.alloca.floormap.service.FloorMapService;
import com.alloca.floormap.service.FloorMapStorage;
import com.alloca.resource.dto.ZoneResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.io.IOException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/**
 * HTTP boundary for floor-map upload, removal, marker availability, and dev image serving.
 */
@Tag(name = "Floor Maps", description = "Floor map upload, removal, and two-stage marker availability")
@RestController
@RequestMapping("/api/v1/zones")
public class FloorMapController {

    private final FloorMapService floorMapService;

    public FloorMapController(FloorMapService floorMapService) {
        this.floorMapService = floorMapService;
    }

    @Operation(
            summary = "Upload or replace zone floor map (multipart)",
            description = "Requires ADMIN role. Accepts validated PNG/JPEG up to 10 MiB.")
    @PreAuthorize("hasRole('ADMIN')")
    @PutMapping(value = "/{zoneId}/floor-map", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ZoneResponse uploadFloorMapMultipart(
            @PathVariable UUID zoneId,
            @RequestPart("file") MultipartFile file) {
        try {
            return floorMapService.uploadFloorMap(zoneId, file.getBytes());
        } catch (IOException ex) {
            throw ApiException.invalidField("file", "Could not read uploaded floor map file");
        }
    }

    @Operation(
            summary = "Upload or replace zone floor map (binary)",
            description = "Requires ADMIN role. Accepts raw image/png or image/jpeg up to 10 MiB.")
    @PreAuthorize("hasRole('ADMIN')")
    @PutMapping(value = "/{zoneId}/floor-map", consumes = {MediaType.IMAGE_PNG_VALUE, MediaType.IMAGE_JPEG_VALUE})
    public ZoneResponse uploadFloorMapBinary(
            @PathVariable UUID zoneId,
            @RequestBody byte[] bytes) {
        return floorMapService.uploadFloorMap(zoneId, bytes);
    }

    @Operation(
            summary = "Delete zone floor map",
            description = "Requires ADMIN role. Removes the floor map and clears marker positions in the zone.")
    @PreAuthorize("hasRole('ADMIN')")
    @DeleteMapping("/{zoneId}/floor-map")
    public ResponseEntity<Void> deleteFloorMap(@PathVariable UUID zoneId) {
        floorMapService.deleteFloorMap(zoneId);
        return ResponseEntity.noContent().build();
    }

    @Operation(
            summary = "Get daily map marker availability",
            description = "Requires EMPLOYEE, MANAGER, or ADMIN role. Stage 1 day-level marker overview in Asia/Ho_Chi_Minh.")
    @PreAuthorize("hasAnyRole('EMPLOYEE', 'MANAGER', 'ADMIN')")
    @GetMapping("/{zoneId}/map-availability")
    public ZoneMapDailyAvailabilityResponse getDailyAvailability(
            @PathVariable UUID zoneId,
            @RequestParam("date") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        return floorMapService.getDailyAvailability(zoneId, date);
    }

    @Operation(
            summary = "Check interval map marker availability",
            description = "Requires EMPLOYEE, MANAGER, or ADMIN role. Stage 2 binary availability check for a 30-minute aligned window.")
    @PreAuthorize("hasAnyRole('EMPLOYEE', 'MANAGER', 'ADMIN')")
    @GetMapping("/{zoneId}/map-availability/check")
    public ZoneMapIntervalAvailabilityResponse checkIntervalAvailability(
            @PathVariable UUID zoneId,
            @RequestParam("startTime") Instant startTime,
            @RequestParam("endTime") Instant endTime) {
        return floorMapService.checkIntervalAvailability(zoneId, startTime, endTime);
    }

    @Operation(
            summary = "Serve locally stored floor map image (dev fallback)",
            description = "Public endpoint used only for local-dev fallback when AWS S3 or R2 object storage is not active.")
    @SecurityRequirements
    @GetMapping("/{zoneId}/floor-map/image/{filename}")
    public ResponseEntity<byte[]> getLocalFloorMapImage(
            @PathVariable UUID zoneId,
            @PathVariable String filename) {
        FloorMapStorage.StoredImage stored = floorMapService.loadLocalImage(zoneId, filename)
                .orElseThrow(() -> new ApiException(
                        HttpStatus.NOT_FOUND, ErrorCode.ZONE_NOT_FOUND, "Floor map image not found"));
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(stored.contentType()))
                .cacheControl(CacheControl.noCache())
                .body(stored.bytes());
    }
}
