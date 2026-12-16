package com.alloca.floormap.service;

import com.alloca.booking.domain.AvailabilityCalculator;
import com.alloca.booking.domain.Booking;
import com.alloca.booking.domain.BookingStatus;
import com.alloca.booking.domain.BookingTimeRules;
import com.alloca.booking.domain.TimeSlot;
import com.alloca.booking.repository.BookingRepository;
import com.alloca.common.exception.ApiException;
import com.alloca.common.exception.ErrorCode;
import com.alloca.floormap.domain.FloorMapImageValidator;
import com.alloca.floormap.domain.ValidatedFloorMapImage;
import com.alloca.floormap.dto.DailyMarkerAvailability;
import com.alloca.floormap.dto.ZoneMapAvailabilityMarkerResponse;
import com.alloca.floormap.dto.ZoneMapDailyAvailabilityResponse;
import com.alloca.floormap.dto.ZoneMapIntervalAvailabilityMarkerResponse;
import com.alloca.floormap.dto.ZoneMapIntervalAvailabilityResponse;
import com.alloca.resource.domain.OperatingSchedule;
import com.alloca.resource.domain.Resource;
import com.alloca.resource.domain.ResourceSchedule;
import com.alloca.resource.domain.ResourceStatus;
import com.alloca.resource.domain.ScheduleWindow;
import com.alloca.resource.domain.Zone;
import com.alloca.resource.dto.MapPosition;
import com.alloca.resource.dto.ZoneResponse;
import com.alloca.resource.repository.ResourceRepository;
import com.alloca.resource.repository.ResourceScheduleRepository;
import com.alloca.resource.repository.ZoneRepository;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Application service for two-dimensional floor maps (ALC-54 upload/replacement and ALC-56 two-stage availability).
 */
@Service
public class FloorMapService {

    private static final Duration SLOT_DURATION = Duration.ofMinutes(30);
    private static final int BOOKING_HORIZON_DAYS = 30;

    private final ZoneRepository zoneRepository;
    private final ResourceRepository resourceRepository;
    private final ResourceScheduleRepository scheduleRepository;
    private final BookingRepository bookingRepository;
    private final FloorMapStorage floorMapStorage;
    private final Clock clock;
    private final ZoneId businessZone;

    public FloorMapService(
            ZoneRepository zoneRepository,
            ResourceRepository resourceRepository,
            ResourceScheduleRepository scheduleRepository,
            BookingRepository bookingRepository,
            FloorMapStorage floorMapStorage,
            Clock clock,
            ZoneId businessZone) {
        this.zoneRepository = zoneRepository;
        this.resourceRepository = resourceRepository;
        this.scheduleRepository = scheduleRepository;
        this.bookingRepository = bookingRepository;
        this.floorMapStorage = floorMapStorage;
        this.clock = clock;
        this.businessZone = businessZone;
    }

    /**
     * Validates PNG/JPEG content and dimensions, ensures existing mapped resources still fit inside
     * replacement dimensions, uploads to durable storage, and updates the zone's floor map fields.
     */
    @Transactional
    public ZoneResponse uploadFloorMap(UUID zoneId, byte[] bytes) {
        Zone zone = lockActiveZone(zoneId);
        ValidatedFloorMapImage image = FloorMapImageValidator.validate(bytes);

        List<Resource> zoneResources = resourceRepository.findByZone_IdAndStatusNot(zoneId, ResourceStatus.DELETED);
        List<UUID> outOfBoundsIds = zoneResources.stream()
                .filter(Resource::hasMapPosition)
                .filter(r -> (long) r.getMapX() + r.getMapWidth() > image.width()
                        || (long) r.getMapY() + r.getMapHeight() > image.height())
                .map(Resource::getId)
                .toList();

        if (!outOfBoundsIds.isEmpty()) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    ErrorCode.ZONE_IN_USE,
                    "Replacement floor map (" + image.width() + "x" + image.height() + " px) leaves "
                            + outOfBoundsIds.size()
                            + " mapped resource(s) outside image boundaries. Clear or reposition them first.",
                    null,
                    Map.of("outOfBoundsResourceIds", outOfBoundsIds));
        }

        String previousUrl = zone.getFloorMapUrl();
        String newUrl = floorMapStorage.store(zoneId, image.extension(), image.contentType(), image.bytes());
        zone.updateFloorMap(newUrl, image.width(), image.height());
        Zone saved = zoneRepository.save(zone);

        if (previousUrl != null && !previousUrl.equals(newUrl)) {
            floorMapStorage.delete(previousUrl);
        }
        return ZoneResponse.from(saved);
    }

    /** Removes the zone's floor map image and clears map positions of non-deleted resources in that zone. */
    @Transactional
    public void deleteFloorMap(UUID zoneId) {
        Zone zone = lockActiveZone(zoneId);
        String previousUrl = zone.getFloorMapUrl();

        List<Resource> zoneResources = resourceRepository.findByZone_IdAndStatusNot(zoneId, ResourceStatus.DELETED);
        for (Resource resource : zoneResources) {
            if (resource.hasMapPosition()) {
                resource.clearMapPosition();
                resourceRepository.save(resource);
            }
        }

        zone.clearFloorMap();
        zoneRepository.save(zone);
        if (previousUrl != null) {
            floorMapStorage.delete(previousUrl);
        }
    }

    @Transactional(readOnly = true)
    public Optional<FloorMapStorage.StoredImage> loadLocalImage(UUID zoneId, String filename) {
        return floorMapStorage.loadLocal(zoneId, filename);
    }

    /**
     * Stage 1 (ALC-56): Day-level availability markers for all non-deleted mapped resources in a zone.
     *
     * <p>Closed days or days whose valid slots are already in the past never return AVAILABLE (green).
     * Suspended resources return UNAVAILABLE_SUSPENDED (gray); DELETED resources are omitted.
     */
    @Transactional(readOnly = true)
    public ZoneMapDailyAvailabilityResponse getDailyAvailability(UUID zoneId, LocalDate date) {
        if (date == null) {
            throw ApiException.invalidField("date", "Parameter 'date' is required");
        }
        requireActiveZone(zoneId);

        List<Resource> mappedResources = mappedNonDeletedResources(zoneId);
        if (mappedResources.isEmpty()) {
            return new ZoneMapDailyAvailabilityResponse(zoneId, date, businessZone.getId(), List.of());
        }

        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, businessZone);
        LocalDate maxHorizon = today.plusDays(BOOKING_HORIZON_DAYS);
        Instant latestStart = now.plus(Duration.ofDays(BOOKING_HORIZON_DAYS));

        List<UUID> availableIds = mappedResources.stream()
                .filter(r -> r.getStatus() == ResourceStatus.AVAILABLE)
                .map(Resource::getId)
                .toList();

        Instant dayStart = date.atStartOfDay(businessZone).toInstant();
        Instant dayEnd = date.plusDays(1).atStartOfDay(businessZone).toInstant();
        Map<UUID, List<ResourceSchedule>> schedulesByResource = loadSchedulesByResource(availableIds);
        Map<UUID, List<TimeSlot>> confirmedByResource = loadConfirmedSlotsByResource(availableIds, dayStart, dayEnd);

        List<ZoneMapAvailabilityMarkerResponse> markers = new ArrayList<>(mappedResources.size());
        for (Resource resource : mappedResources) {
            DailyMarkerAvailability availability = evaluateDailyAvailability(
                    resource,
                    date,
                    today,
                    maxHorizon,
                    now,
                    latestStart,
                    schedulesByResource.getOrDefault(resource.getId(), List.of()),
                    confirmedByResource.getOrDefault(resource.getId(), List.of()));
            markers.add(new ZoneMapAvailabilityMarkerResponse(
                    resource.getId(),
                    resource.getStatus(),
                    toMapPosition(resource),
                    availability));
        }

        return new ZoneMapDailyAvailabilityResponse(zoneId, date, businessZone.getId(), markers);
    }

    /**
     * Stage 2 (ALC-56): Binary availability check across all non-deleted mapped resources for an exact interval.
     * Enforces the same 30-minute grid, 30m–8h duration, same local day, future, and 30-day rules as booking creation.
     */
    @Transactional(readOnly = true)
    public ZoneMapIntervalAvailabilityResponse checkIntervalAvailability(
            UUID zoneId, Instant startTime, Instant endTime) {
        if (startTime == null) {
            throw ApiException.invalidField("startTime", "Parameter 'startTime' is required");
        }
        if (endTime == null) {
            throw ApiException.invalidField("endTime", "Parameter 'endTime' is required");
        }
        if (!startTime.isBefore(endTime)) {
            throw ApiException.invalidField("endTime", "startTime must be before endTime");
        }

        Instant now = clock.instant();
        TimeSlot requestedSlot = new TimeSlot(startTime, endTime);
        if (!BookingTimeRules.isOnGrid(requestedSlot, businessZone)) {
            throw ApiException.invalidField(
                    "startTime", "Start and end time must align to 30-minute intervals (:00 or :30)");
        }
        if (!BookingTimeRules.hasValidDuration(requestedSlot)) {
            throw ApiException.invalidField("endTime", "Duration must be between 30 minutes and 8 hours");
        }
        if (!LocalDate.ofInstant(startTime, businessZone).equals(LocalDate.ofInstant(endTime, businessZone))) {
            throw ApiException.invalidField("endTime", "Interval must start and end on the same business day");
        }
        if (!startTime.isAfter(now)) {
            throw ApiException.invalidField("startTime", "Interval start time must be in the future");
        }
        if (startTime.isAfter(now.plus(Duration.ofDays(BOOKING_HORIZON_DAYS)))) {
            throw ApiException.invalidField("startTime", "Interval cannot be more than 30 days in advance");
        }

        requireActiveZone(zoneId);
        List<Resource> mappedResources = mappedNonDeletedResources(zoneId);
        if (mappedResources.isEmpty()) {
            return new ZoneMapIntervalAvailabilityResponse(
                    zoneId, businessZone.getId(), startTime, endTime, List.of());
        }

        List<UUID> availableIds = mappedResources.stream()
                .filter(r -> r.getStatus() == ResourceStatus.AVAILABLE)
                .map(Resource::getId)
                .toList();
        Map<UUID, List<ResourceSchedule>> schedulesByResource = loadSchedulesByResource(availableIds);
        Map<UUID, List<TimeSlot>> confirmedByResource = loadConfirmedSlotsByResource(availableIds, startTime, endTime);

        List<ZoneMapIntervalAvailabilityMarkerResponse> markers = new ArrayList<>(mappedResources.size());
        for (Resource resource : mappedResources) {
            boolean bookable = false;
            if (resource.getStatus() == ResourceStatus.AVAILABLE) {
                OperatingSchedule schedule = toOperatingSchedule(
                        schedulesByResource.getOrDefault(resource.getId(), List.of()));
                List<TimeSlot> overlapping = confirmedByResource.getOrDefault(resource.getId(), List.of());
                bookable = schedule.allows(startTime, endTime)
                        && overlapping.stream().noneMatch(requestedSlot::overlaps);
            }
            markers.add(new ZoneMapIntervalAvailabilityMarkerResponse(
                    resource.getId(),
                    resource.getStatus(),
                    toMapPosition(resource),
                    bookable));
        }

        return new ZoneMapIntervalAvailabilityResponse(
                zoneId, businessZone.getId(), startTime, endTime, markers);
    }

    private DailyMarkerAvailability evaluateDailyAvailability(
            Resource resource,
            LocalDate date,
            LocalDate today,
            LocalDate maxHorizon,
            Instant now,
            Instant latestStart,
            List<ResourceSchedule> schedules,
            List<TimeSlot> confirmedSlots) {
        if (resource.getStatus() == ResourceStatus.SUSPENDED) {
            return DailyMarkerAvailability.UNAVAILABLE_SUSPENDED;
        }
        if (date.isBefore(today) || date.isAfter(maxHorizon) || schedules.isEmpty()) {
            return DailyMarkerAvailability.UNAVAILABLE;
        }

        OperatingSchedule operatingSchedule = toOperatingSchedule(schedules);
        List<TimeSlot> candidateSlots = new ArrayList<>();
        for (ScheduleWindow merged : operatingSchedule.mergedWindows(date.getDayOfWeek())) {
            Instant windowStart = date.atTime(merged.start()).atZone(businessZone).toInstant();
            Instant windowEnd = date.atTime(merged.end()).atZone(businessZone).toInstant();
            Instant snappedStart = BookingTimeRules.snapForwardToGrid(windowStart, businessZone);
            if (snappedStart.isBefore(windowEnd)) {
                candidateSlots.addAll(
                        AvailabilityCalculator.splitIntoSlots(new TimeSlot(snappedStart, windowEnd), SLOT_DURATION));
            }
        }

        List<TimeSlot> futureSlots = candidateSlots.stream()
                .filter(slot -> slot.startTime().isAfter(now) && !slot.startTime().isAfter(latestStart))
                .toList();
        if (futureSlots.isEmpty()) {
            return DailyMarkerAvailability.UNAVAILABLE;
        }

        List<TimeSlot> freeSlots = AvailabilityCalculator.excludeBooked(futureSlots, confirmedSlots);
        if (freeSlots.isEmpty()) {
            return DailyMarkerAvailability.UNAVAILABLE;
        }
        if (freeSlots.size() == futureSlots.size()) {
            return DailyMarkerAvailability.AVAILABLE;
        }
        return DailyMarkerAvailability.PARTIALLY_AVAILABLE;
    }

    private OperatingSchedule toOperatingSchedule(List<ResourceSchedule> schedules) {
        List<ScheduleWindow> windows = schedules.stream()
                .map(s -> new ScheduleWindow(DayOfWeek.of(s.getDayOfWeek()), s.getStartTime(), s.getEndTime()))
                .toList();
        return new OperatingSchedule(windows, businessZone);
    }

    private Map<UUID, List<ResourceSchedule>> loadSchedulesByResource(List<UUID> resourceIds) {
        if (resourceIds.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<UUID, List<ResourceSchedule>> map = new HashMap<>();
        for (ResourceSchedule schedule : scheduleRepository.findByResourceIdIn(resourceIds)) {
            map.computeIfAbsent(schedule.getResourceId(), k -> new ArrayList<>()).add(schedule);
        }
        return map;
    }

    private Map<UUID, List<TimeSlot>> loadConfirmedSlotsByResource(
            List<UUID> resourceIds, Instant periodStart, Instant periodEnd) {
        if (resourceIds.isEmpty()) {
            return Collections.emptyMap();
        }
        List<Booking> bookings = bookingRepository.findBookingsIntersectingPeriod(
                resourceIds, Set.of(BookingStatus.CONFIRMED), periodStart, periodEnd);
        Map<UUID, List<TimeSlot>> map = new HashMap<>();
        for (Booking booking : bookings) {
            map.computeIfAbsent(booking.getResource().getId(), k -> new ArrayList<>())
                    .add(new TimeSlot(booking.getStartTime(), booking.getEndTime()));
        }
        return map;
    }

    private List<Resource> mappedNonDeletedResources(UUID zoneId) {
        return resourceRepository.findByZone_IdAndStatusNot(zoneId, ResourceStatus.DELETED).stream()
                .filter(Resource::hasMapPosition)
                .toList();
    }

    private static MapPosition toMapPosition(Resource resource) {
        return new MapPosition(
                resource.getMapX(), resource.getMapY(), resource.getMapWidth(), resource.getMapHeight());
    }

    private Zone requireActiveZone(UUID zoneId) {
        return zoneRepository.findById(zoneId)
                .filter(found -> !found.isDeleted())
                .orElseThrow(() -> ApiException.notFound(ErrorCode.ZONE_NOT_FOUND, "Zone not found: " + zoneId));
    }

    private Zone lockActiveZone(UUID zoneId) {
        return zoneRepository.findByIdForUpdate(zoneId)
                .filter(found -> !found.isDeleted())
                .orElseThrow(() -> ApiException.notFound(ErrorCode.ZONE_NOT_FOUND, "Zone not found: " + zoneId));
    }
}
