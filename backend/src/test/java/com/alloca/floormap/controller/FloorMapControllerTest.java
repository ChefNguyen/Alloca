package com.alloca.floormap.controller;

import static com.alloca.support.WebSecurityTestSupport.admin;
import static com.alloca.support.WebSecurityTestSupport.employee;
import static com.alloca.support.WebSecurityTestSupport.passThrough;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.alloca.auth.security.JwtAuthenticationEntryPoint;
import com.alloca.auth.security.JwtAuthenticationFilter;
import com.alloca.auth.security.RestAccessDeniedHandler;
import com.alloca.config.SecurityConfig;
import com.alloca.floormap.dto.DailyMarkerAvailability;
import com.alloca.floormap.dto.ZoneMapAvailabilityMarkerResponse;
import com.alloca.floormap.dto.ZoneMapDailyAvailabilityResponse;
import com.alloca.floormap.dto.ZoneMapIntervalAvailabilityMarkerResponse;
import com.alloca.floormap.dto.ZoneMapIntervalAvailabilityResponse;
import com.alloca.floormap.service.FloorMapService;
import com.alloca.floormap.service.FloorMapStorage;
import com.alloca.resource.domain.ResourceStatus;
import com.alloca.resource.dto.MapPosition;
import com.alloca.resource.dto.ZoneResponse;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(FloorMapController.class)
@Import({SecurityConfig.class, JwtAuthenticationEntryPoint.class, RestAccessDeniedHandler.class})
class FloorMapControllerTest {

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private FloorMapService floorMapService;

    @MockitoBean
    private JwtAuthenticationFilter jwtAuthenticationFilter;

    @BeforeEach
    void setUp() throws Exception {
        passThrough(jwtAuthenticationFilter);
    }

    @Test
    void adminCanUploadMultipartFloorMap() throws Exception {
        UUID zoneId = UUID.randomUUID();
        MockMultipartFile file = new MockMultipartFile("file", "map.png", "image/png", new byte[] {1, 2, 3});
        ZoneResponse response = new ZoneResponse(zoneId, "West Wing", "Level 3", "Tower A",
                "/api/v1/zones/" + zoneId + "/floor-map/image/test.png", 1024, 768);
        when(floorMapService.uploadFloorMap(eq(zoneId), any())).thenReturn(response);

        mvc.perform(multipart(HttpMethod.PUT, "/api/v1/zones/{zoneId}/floor-map", zoneId)
                        .file(file)
                        .with(admin()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.floorMapWidth").value(1024))
                .andExpect(jsonPath("$.floorMapHeight").value(768));
    }

    @Test
    void adminCanUploadBinaryPngFloorMap() throws Exception {
        UUID zoneId = UUID.randomUUID();
        ZoneResponse response = new ZoneResponse(zoneId, "West Wing", "Level 3", "Tower A",
                "https://cdn.alloca.test/map.png", 800, 600);
        when(floorMapService.uploadFloorMap(eq(zoneId), any())).thenReturn(response);

        mvc.perform(put("/api/v1/zones/{zoneId}/floor-map", zoneId)
                        .with(admin())
                        .contentType(MediaType.IMAGE_PNG)
                        .content(new byte[] {1, 2, 3}))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.floorMapUrl").value("https://cdn.alloca.test/map.png"));
    }

    @Test
    void employeeCannotUploadOrDeleteFloorMap() throws Exception {
        UUID zoneId = UUID.randomUUID();
        MockMultipartFile file = new MockMultipartFile("file", "map.png", "image/png", new byte[] {1, 2});

        mvc.perform(multipart(HttpMethod.PUT, "/api/v1/zones/{zoneId}/floor-map", zoneId)
                        .file(file)
                        .with(employee()))
                .andExpect(status().isForbidden());

        mvc.perform(delete("/api/v1/zones/{zoneId}/floor-map", zoneId)
                        .with(employee()))
                .andExpect(status().isForbidden());
    }

    @Test
    void adminCanDeleteFloorMap() throws Exception {
        UUID zoneId = UUID.randomUUID();
        mvc.perform(delete("/api/v1/zones/{zoneId}/floor-map", zoneId).with(admin()))
                .andExpect(status().isNoContent());
        verify(floorMapService).deleteFloorMap(zoneId);
    }

    @Test
    void localFloorMapImageCanBeFetchedWithoutBearerHeader() throws Exception {
        UUID zoneId = UUID.randomUUID();
        byte[] bytes = new byte[] {9, 8, 7};
        when(floorMapService.loadLocalImage(zoneId, "sample.png"))
                .thenReturn(Optional.of(new FloorMapStorage.StoredImage(bytes, "image/png")));

        mvc.perform(get("/api/v1/zones/{zoneId}/floor-map/image/sample.png", zoneId))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.IMAGE_PNG))
                .andExpect(content().bytes(bytes));
    }

    @Test
    void employeeCanFetchDailyAndIntervalMapAvailability() throws Exception {
        UUID zoneId = UUID.randomUUID();
        UUID resId = UUID.randomUUID();
        LocalDate date = LocalDate.of(2026, 12, 3);
        MapPosition pos = new MapPosition(10, 20, 100, 80);

        when(floorMapService.getDailyAvailability(zoneId, date)).thenReturn(
                new ZoneMapDailyAvailabilityResponse(
                        zoneId,
                        date,
                        "Asia/Ho_Chi_Minh",
                        List.of(new ZoneMapAvailabilityMarkerResponse(
                                resId, ResourceStatus.AVAILABLE, pos, DailyMarkerAvailability.AVAILABLE))));

        mvc.perform(get("/api/v1/zones/{zoneId}/map-availability", zoneId)
                        .with(employee())
                        .param("date", "2026-12-03"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.timezone").value("Asia/Ho_Chi_Minh"))
                .andExpect(jsonPath("$.markers[0].availability").value("AVAILABLE"));

        Instant start = Instant.parse("2026-12-03T02:00:00Z");
        Instant end = Instant.parse("2026-12-03T03:00:00Z");
        when(floorMapService.checkIntervalAvailability(zoneId, start, end)).thenReturn(
                new ZoneMapIntervalAvailabilityResponse(
                        zoneId,
                        "Asia/Ho_Chi_Minh",
                        start,
                        end,
                        List.of(new ZoneMapIntervalAvailabilityMarkerResponse(
                                resId, ResourceStatus.AVAILABLE, pos, true))));

        mvc.perform(get("/api/v1/zones/{zoneId}/map-availability/check", zoneId)
                        .with(employee())
                        .param("startTime", start.toString())
                        .param("endTime", end.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.markers[0].available").value(true));
    }
}
