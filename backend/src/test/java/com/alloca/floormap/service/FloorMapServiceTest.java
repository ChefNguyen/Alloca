package com.alloca.floormap.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.alloca.auth.domain.Role;
import com.alloca.auth.domain.User;
import com.alloca.booking.domain.Booking;
import com.alloca.booking.domain.BookingStatus;
import com.alloca.booking.repository.BookingRepository;
import com.alloca.common.exception.ApiException;
import com.alloca.common.exception.ErrorCode;
import com.alloca.floormap.dto.DailyMarkerAvailability;
import com.alloca.floormap.dto.ZoneMapDailyAvailabilityResponse;
import com.alloca.floormap.dto.ZoneMapIntervalAvailabilityResponse;
import com.alloca.resource.domain.Resource;
import com.alloca.resource.domain.ResourceSchedule;
import com.alloca.resource.domain.ResourceStatus;
import com.alloca.resource.domain.ResourceType;
import com.alloca.resource.domain.Zone;
import com.alloca.resource.dto.ZoneResponse;
import com.alloca.resource.repository.ResourceRepository;
import com.alloca.resource.repository.ResourceScheduleRepository;
import com.alloca.resource.repository.ZoneRepository;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

@ExtendWith(MockitoExtension.class)
class FloorMapServiceTest {

    private static final ZoneId BUSINESS_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    // 2026-12-02 10:15 UTC+7
    private static final Instant FIXED_NOW = LocalDate.of(2026, 12, 2)
            .atTime(10, 15)
            .atZone(BUSINESS_ZONE)
            .toInstant();

    @Mock
    private ZoneRepository zoneRepository;

    @Mock
    private ResourceRepository resourceRepository;

    @Mock
    private ResourceScheduleRepository scheduleRepository;

    @Mock
    private BookingRepository bookingRepository;

    @Mock
    private FloorMapStorage floorMapStorage;

    private FloorMapService floorMapService;
    private UUID zoneId;
    private Zone zone;

    @BeforeEach
    void setUp() {
        Clock clock = Clock.fixed(FIXED_NOW, BUSINESS_ZONE);
        floorMapService = new FloorMapService(
                zoneRepository,
                resourceRepository,
                scheduleRepository,
                bookingRepository,
                floorMapStorage,
                clock,
                BUSINESS_ZONE);
        zoneId = UUID.randomUUID();
        zone = new Zone(zoneId, "West Wing", "Level 3", "Tower A");
    }

    private byte[] pngBytes(int w, int h) throws Exception {
        BufferedImage img = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(img, "png", out);
        return out.toByteArray();
    }

    private Resource mappedResource(String name, ResourceStatus status, int x, int y) {
        Resource r = new Resource(UUID.randomUUID(), status);
        r.setName(name);
        r.setType(ResourceType.ROOM);
        r.setCapacity(6);
        r.setZone(zone);
        r.placeOnMap(x, y, 100, 80);
        return r;
    }

    @Test
    void uploadFloorMapStoresImageAndSavesDimensions() throws Exception {
        byte[] bytes = pngBytes(1000, 600);
        when(zoneRepository.findByIdForUpdate(zoneId)).thenReturn(Optional.of(zone));
        when(resourceRepository.findByZone_IdAndStatusNot(zoneId, ResourceStatus.DELETED)).thenReturn(List.of());
        when(floorMapStorage.store(eq(zoneId), eq("png"), eq("image/png"), any()))
                .thenReturn("https://cdn.alloca.test/zones/" + zoneId + "/map.png");
        when(zoneRepository.save(any(Zone.class))).thenAnswer(inv -> inv.getArgument(0));

        ZoneResponse res = floorMapService.uploadFloorMap(zoneId, bytes);

        assertThat(res.floorMapUrl()).isEqualTo("https://cdn.alloca.test/zones/" + zoneId + "/map.png");
        assertThat(res.floorMapWidth()).isEqualTo(1000);
        assertThat(res.floorMapHeight()).isEqualTo(600);
    }

    @Test
    void replacementRejectsOverflowingLegacyMarkerBeforeUploading() throws Exception {
        Resource room = mappedResource("Boardroom", ResourceStatus.AVAILABLE, 10, Integer.MAX_VALUE);
        when(zoneRepository.findByIdForUpdate(zoneId)).thenReturn(Optional.of(zone));
        when(resourceRepository.findByZone_IdAndStatusNot(zoneId, ResourceStatus.DELETED)).thenReturn(List.of(room));
        byte[] replacement = pngBytes(800, 600);

        assertThatThrownBy(() -> floorMapService.uploadFloorMap(zoneId, replacement))
                .isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.getStatus()).isEqualTo(HttpStatus.CONFLICT));
        verifyNoInteractions(floorMapStorage);
    }

    @Test
    void uploadSmallerReplacementRejectsWith409WhenMarkersFallOutsideBounds() throws Exception {
        zone.updateFloorMap("https://cdn.alloca.test/old.png", 1200, 800);
        Resource room = mappedResource("Boardroom", ResourceStatus.AVAILABLE, 900, 500);
        room.placeOnMap(900, 500, 200, 150);

        byte[] smaller = pngBytes(800, 600);
        when(zoneRepository.findByIdForUpdate(zoneId)).thenReturn(Optional.of(zone));
        when(resourceRepository.findByZone_IdAndStatusNot(zoneId, ResourceStatus.DELETED)).thenReturn(List.of(room));

        assertThatThrownBy(() -> floorMapService.uploadFloorMap(zoneId, smaller))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException api = (ApiException) ex;
                    assertThat(api.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(api.getCode()).isEqualTo(ErrorCode.ZONE_IN_USE);
                    assertThat(api.getDetails()).containsKey("outOfBoundsResourceIds");
                });
        verifyNoInteractions(floorMapStorage);
    }

    @Test
    void deleteFloorMapClearsZoneAndResourcePositions() {
        zone.updateFloorMap("https://cdn.alloca.test/old.png", 1200, 800);
        Resource desk = mappedResource("Desk 1", ResourceStatus.AVAILABLE, 100, 100);

        when(zoneRepository.findByIdForUpdate(zoneId)).thenReturn(Optional.of(zone));
        when(resourceRepository.findByZone_IdAndStatusNot(zoneId, ResourceStatus.DELETED)).thenReturn(List.of(desk));

        floorMapService.deleteFloorMap(zoneId);

        assertThat(zone.hasFloorMap()).isFalse();
        assertThat(desk.hasMapPosition()).isFalse();
        verify(floorMapStorage).delete("https://cdn.alloca.test/old.png");
    }

    @Test
    void dailyAvailabilityClassifiesGreenYellowRedSuspendedAndHidesUnmapped() {
        LocalDate tomorrow = LocalDate.of(2026, 12, 3); // Thursday = dayOfWeek 4
        Resource greenRoom = mappedResource("Green Room", ResourceStatus.AVAILABLE, 10, 10);
        Resource yellowRoom = mappedResource("Yellow Room", ResourceStatus.AVAILABLE, 150, 10);
        Resource redRoom = mappedResource("Red Room", ResourceStatus.AVAILABLE, 300, 10);
        Resource suspendedRoom = mappedResource("Suspended Room", ResourceStatus.SUSPENDED, 450, 10);
        Resource unmappedRoom = new Resource(UUID.randomUUID(), ResourceStatus.AVAILABLE);

        when(zoneRepository.findById(zoneId)).thenReturn(Optional.of(zone));
        when(resourceRepository.findByZone_IdAndStatusNot(zoneId, ResourceStatus.DELETED))
                .thenReturn(List.of(greenRoom, yellowRoom, redRoom, suspendedRoom, unmappedRoom));

        when(scheduleRepository.findByResourceIdIn(any())).thenReturn(List.of(
                new ResourceSchedule(UUID.randomUUID(), greenRoom.getId(), DayOfWeek.THURSDAY, LocalTime.of(9, 0), LocalTime.of(11, 0)),
                new ResourceSchedule(UUID.randomUUID(), yellowRoom.getId(), DayOfWeek.THURSDAY, LocalTime.of(9, 0), LocalTime.of(11, 0)),
                new ResourceSchedule(UUID.randomUUID(), redRoom.getId(), DayOfWeek.THURSDAY, LocalTime.of(9, 0), LocalTime.of(10, 0))));

        User owner = new User(UUID.randomUUID(), "u1", "u1@test.com", "pw", "User 1", Role.EMPLOYEE, null);
        Instant t9 = tomorrow.atTime(9, 0).atZone(BUSINESS_ZONE).toInstant();
        Instant t10 = tomorrow.atTime(10, 0).atZone(BUSINESS_ZONE).toInstant();
        Booking partialBooking = new Booking(UUID.randomUUID(), yellowRoom, owner, owner, t9, t10, "Meeting");
        Booking fullBooking = new Booking(UUID.randomUUID(), redRoom, owner, owner, t9, t10, "All morning");

        when(bookingRepository.findBookingsIntersectingPeriod(any(), any(), any(), any()))
                .thenReturn(List.of(partialBooking, fullBooking));

        ZoneMapDailyAvailabilityResponse res = floorMapService.getDailyAvailability(zoneId, tomorrow);

        assertThat(res.timezone()).isEqualTo("Asia/Ho_Chi_Minh");
        assertThat(res.markers()).hasSize(4);
        assertThat(res.markers())
                .filteredOn(m -> m.resourceId().equals(greenRoom.getId()))
                .singleElement()
                .satisfies(m -> assertThat(m.availability()).isEqualTo(DailyMarkerAvailability.AVAILABLE));
        assertThat(res.markers())
                .filteredOn(m -> m.resourceId().equals(yellowRoom.getId()))
                .singleElement()
                .satisfies(m -> assertThat(m.availability()).isEqualTo(DailyMarkerAvailability.PARTIALLY_AVAILABLE));
        assertThat(res.markers())
                .filteredOn(m -> m.resourceId().equals(redRoom.getId()))
                .singleElement()
                .satisfies(m -> assertThat(m.availability()).isEqualTo(DailyMarkerAvailability.UNAVAILABLE));
        assertThat(res.markers())
                .filteredOn(m -> m.resourceId().equals(suspendedRoom.getId()))
                .singleElement()
                .satisfies(m -> assertThat(m.availability()).isEqualTo(DailyMarkerAvailability.UNAVAILABLE_SUSPENDED));
    }

    @Test
    void dailyAvailabilityTodayWithOnlyPastSlotsIsNeverGreen() {
        LocalDate today = LocalDate.of(2026, 12, 2); // FIXED_NOW is 10:15 local
        Resource earlyRoom = mappedResource("Early Room", ResourceStatus.AVAILABLE, 10, 10);

        when(zoneRepository.findById(zoneId)).thenReturn(Optional.of(zone));
        when(resourceRepository.findByZone_IdAndStatusNot(zoneId, ResourceStatus.DELETED))
                .thenReturn(List.of(earlyRoom));
        when(scheduleRepository.findByResourceIdIn(any())).thenReturn(List.of(
                new ResourceSchedule(UUID.randomUUID(), earlyRoom.getId(), DayOfWeek.WEDNESDAY, LocalTime.of(8, 0), LocalTime.of(10, 0))));
        when(bookingRepository.findBookingsIntersectingPeriod(any(), any(), any(), any())).thenReturn(List.of());

        ZoneMapDailyAvailabilityResponse res = floorMapService.getDailyAvailability(zoneId, today);

        assertThat(res.markers()).singleElement()
                .satisfies(m -> assertThat(m.availability()).isEqualTo(DailyMarkerAvailability.UNAVAILABLE));
    }

    @Test
    void intervalAvailabilityReturnsBinaryAvailableOrUnavailable() {
        LocalDate tomorrow = LocalDate.of(2026, 12, 3);
        Instant start = tomorrow.atTime(9, 0).atZone(BUSINESS_ZONE).toInstant();
        Instant end = tomorrow.atTime(10, 0).atZone(BUSINESS_ZONE).toInstant();

        Resource freeRoom = mappedResource("Free", ResourceStatus.AVAILABLE, 10, 10);
        Resource bookedRoom = mappedResource("Booked", ResourceStatus.AVAILABLE, 150, 10);
        Resource outOfHoursRoom = mappedResource("Afternoon Only", ResourceStatus.AVAILABLE, 300, 10);

        when(zoneRepository.findById(zoneId)).thenReturn(Optional.of(zone));
        when(resourceRepository.findByZone_IdAndStatusNot(zoneId, ResourceStatus.DELETED))
                .thenReturn(List.of(freeRoom, bookedRoom, outOfHoursRoom));
        when(scheduleRepository.findByResourceIdIn(any())).thenReturn(List.of(
                new ResourceSchedule(UUID.randomUUID(), freeRoom.getId(), DayOfWeek.THURSDAY, LocalTime.of(8, 0), LocalTime.of(18, 0)),
                new ResourceSchedule(UUID.randomUUID(), bookedRoom.getId(), DayOfWeek.THURSDAY, LocalTime.of(8, 0), LocalTime.of(18, 0)),
                new ResourceSchedule(UUID.randomUUID(), outOfHoursRoom.getId(), DayOfWeek.THURSDAY, LocalTime.of(13, 0), LocalTime.of(18, 0))));

        User owner = new User(UUID.randomUUID(), "u1", "u1@test.com", "pw", "User 1", Role.EMPLOYEE, null);
        Booking conflict = new Booking(
                UUID.randomUUID(),
                bookedRoom,
                owner,
                owner,
                tomorrow.atTime(9, 30).atZone(BUSINESS_ZONE).toInstant(),
                tomorrow.atTime(10, 30).atZone(BUSINESS_ZONE).toInstant(),
                "Overlap");
        when(bookingRepository.findBookingsIntersectingPeriod(any(), any(), any(), any())).thenReturn(List.of(conflict));

        ZoneMapIntervalAvailabilityResponse res = floorMapService.checkIntervalAvailability(zoneId, start, end);

        assertThat(res.markers())
                .filteredOn(m -> m.resourceId().equals(freeRoom.getId()))
                .singleElement()
                .satisfies(m -> assertThat(m.available()).isTrue());
        assertThat(res.markers())
                .filteredOn(m -> m.resourceId().equals(bookedRoom.getId()))
                .singleElement()
                .satisfies(m -> assertThat(m.available()).isFalse());
        assertThat(res.markers())
                .filteredOn(m -> m.resourceId().equals(outOfHoursRoom.getId()))
                .singleElement()
                .satisfies(m -> assertThat(m.available()).isFalse());
    }

    @Test
    void intervalAvailabilityRejectsOffGridTimesWith400() {
        LocalDate tomorrow = LocalDate.of(2026, 12, 3);
        Instant start = tomorrow.atTime(9, 15).atZone(BUSINESS_ZONE).toInstant();
        Instant end = tomorrow.atTime(10, 15).atZone(BUSINESS_ZONE).toInstant();

        assertThatThrownBy(() -> floorMapService.checkIntervalAvailability(zoneId, start, end))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> assertThat(((ApiException) ex).getStatus()).isEqualTo(HttpStatus.BAD_REQUEST));
    }
}
