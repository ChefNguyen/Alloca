package com.alloca.booking;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.alloca.auth.domain.Department;
import com.alloca.auth.domain.Role;
import com.alloca.auth.domain.User;
import com.alloca.auth.repository.DepartmentRepository;
import com.alloca.auth.repository.UserRepository;
import com.alloca.auth.security.JwtService;
import com.alloca.idempotency.service.IdempotencyKeyCleanupJob;
import com.alloca.idempotency.service.IdempotencyService;
import com.alloca.resource.domain.Resource;
import com.alloca.resource.domain.ResourceSchedule;
import com.alloca.resource.domain.ResourceStatus;
import com.alloca.resource.domain.ResourceType;
import com.alloca.resource.domain.Zone;
import com.alloca.resource.repository.ResourceRepository;
import com.alloca.resource.repository.ResourceScheduleRepository;
import com.alloca.resource.repository.ZoneRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.IntFunction;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * Real PostgreSQL integration tests verifying single-transaction HTTP Idempotency-Key semantics
 * alongside pessimistic resource locking and overlap validation.
 */
@SpringBootTest(properties = {
        "spring.config.location=classpath:booking-integration-test.properties",
        "JWT_SECRET=booking-integration-test-secret-at-least-32-bytes",
        "spring.datasource.hikari.maximum-pool-size=16",
        "alloca.idempotency.cleanup.enabled=true",
        "logging.level.root=WARN"
})
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
@Testcontainers
@Import(BookingIdempotencyIT.TestClockConfiguration.class)
@Timeout(90)
class BookingIdempotencyIT {

    private static final ZoneId ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final Instant NOW = Instant.parse("2030-06-10T00:00:00Z");

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @TestConfiguration
    static class TestClockConfiguration {
        @Bean
        @Primary
        MutableClock idempotencyTestClock() {
            return new MutableClock();
        }
    }

    static final class MutableClock extends Clock {
        private final AtomicReference<Instant> value = new AtomicReference<>(NOW);
        void set(Instant now) { value.set(now); }
        @Override public ZoneId getZone() { return ZONE; }
        @Override public Clock withZone(ZoneId zone) { return Clock.fixed(instant(), zone); }
        @Override public Instant instant() { return value.get(); }
    }

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired UserRepository users;
    @Autowired DepartmentRepository departments;
    @Autowired ZoneRepository zones;
    @Autowired ResourceRepository resources;
    @Autowired ResourceScheduleRepository schedules;
    @Autowired JwtService jwt;
    @Autowired JdbcTemplate jdbc;
    @Autowired IdempotencyKeyCleanupJob cleanupJob;
    @Autowired MutableClock clock;

    private User alice;
    private User bob;
    private Resource resource;
    private String aliceToken;
    private String bobToken;

    @BeforeEach
    void setUp() {
        clock.set(NOW);
        jdbc.execute("truncate idempotency_keys, notifications, notification_outbox, booking_status_history, bookings, resource_schedules, resources, zones, users, departments cascade");
        Department dept = departments.save(new Department(UUID.randomUUID(), "Engineering"));
        alice = users.save(new User(UUID.randomUUID(), "alice", "alice@test.invalid", "unused", "Alice", Role.EMPLOYEE, dept));
        bob = users.save(new User(UUID.randomUUID(), "bob", "bob@test.invalid", "unused", "Bob", Role.EMPLOYEE, dept));
        Zone zone = zones.save(new Zone(UUID.randomUUID(), "North", "1", "HQ"));
        resource = new Resource(UUID.randomUUID(), ResourceStatus.AVAILABLE);
        resource.setName("Room A");
        resource.setType(ResourceType.ROOM);
        resource.setCapacity(8);
        resource.setZone(zone);
        resource.setDepartment(dept);
        resource = resources.save(resource);
        schedules.save(new ResourceSchedule(UUID.randomUUID(), resource.getId(), DayOfWeek.MONDAY,
                LocalTime.of(8, 0), LocalTime.of(17, 0)));
        schedules.save(new ResourceSchedule(UUID.randomUUID(), resource.getId(), DayOfWeek.TUESDAY,
                LocalTime.of(8, 0), LocalTime.of(17, 0)));
        aliceToken = jwt.generateAccessToken(alice);
        bobToken = jwt.generateAccessToken(bob);
    }

    private long count(String table) {
        Long value = jdbc.queryForObject("select count(*) from " + table, Long.class);
        return value == null ? 0L : value;
    }

    private String bookingJson(UUID userId, String startIso, String endIso, String purpose) {
        String userField = userId == null ? "" : "\"userId\":\"" + userId + "\",";
        String purposeField = purpose == null ? "" : ",\"purpose\":\"" + purpose + "\"";
        return "{\"resourceId\":\"" + resource.getId() + "\"," + userField
                + "\"startTime\":\"" + startIso + "\",\"endTime\":\"" + endIso + "\"" + purposeField + "}";
    }

    private <T> List<T> concurrently(int total, IntFunction<Callable<T>> operation) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(total);
        CountDownLatch ready = new CountDownLatch(total);
        CountDownLatch start = new CountDownLatch(1);
        try {
            List<Future<T>> futures = new ArrayList<>();
            for (int i = 0; i < total; i++) {
                Callable<T> task = operation.apply(i);
                futures.add(pool.submit(() -> {
                    ready.countDown();
                    if (!start.await(15, TimeUnit.SECONDS)) {
                        throw new AssertionError("Start barrier timed out");
                    }
                    return task.call();
                }));
            }
            assertThat(ready.await(15, TimeUnit.SECONDS)).isTrue();
            start.countDown();
            List<T> results = new ArrayList<>();
            for (Future<T> future : futures) {
                results.add(future.get(45, TimeUnit.SECONDS));
            }
            return results;
        } finally {
            start.countDown();
            pool.shutdownNow();
            assertThat(pool.awaitTermination(10, TimeUnit.SECONDS)).isTrue();
        }
    }

    @Test
    void sequentialRetryWithCanonicalEquivalentPayloadReplaysByteForByteSnapshot() throws Exception {
        String key = UUID.randomUUID().toString();
        String firstBody = bookingJson(null, "2030-06-10T02:00:00Z", "2030-06-10T03:00:00Z", "  Sprint Sync  ");
        String retryBody = bookingJson(alice.getId(), "2030-06-10T09:00:00+07:00", "2030-06-10T10:00:00+07:00", "Sprint Sync");

        MockHttpServletResponse first = mvc.perform(post("/api/v1/bookings")
                        .header("Authorization", "Bearer " + aliceToken)
                        .header(IdempotencyService.HEADER_NAME, key)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(firstBody))
                .andExpect(status().isCreated())
                .andExpect(header().doesNotExist(IdempotencyService.REPLAYED_HEADER_NAME))
                .andReturn().getResponse();

        MockHttpServletResponse replay = mvc.perform(post("/api/v1/bookings")
                        .header("Authorization", "Bearer " + aliceToken)
                        .header(IdempotencyService.HEADER_NAME, key)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(retryBody))
                .andExpect(status().isCreated())
                .andExpect(header().string(IdempotencyService.REPLAYED_HEADER_NAME, "true"))
                .andExpect(header().string("Location", first.getHeader("Location")))
                .andReturn().getResponse();

        assertThat(replay.getContentAsString()).isEqualTo(first.getContentAsString());
        assertThat(count("bookings")).isEqualTo(1);
        assertThat(count("booking_status_history")).isEqualTo(1);
        assertThat(count("notifications")).isEqualTo(1);
        assertThat(count("idempotency_keys")).isEqualTo(1);
    }

    @Test
    void replayPreservesOriginalConfirmedSnapshotEvenAfterBookingIsCancelled() throws Exception {
        String createKey = "create-snapshot-key";
        String body = bookingJson(null, "2030-06-10T02:00:00Z", "2030-06-10T03:00:00Z", "Review");

        MockHttpServletResponse created = mvc.perform(post("/api/v1/bookings")
                        .header("Authorization", "Bearer " + aliceToken)
                        .header(IdempotencyService.HEADER_NAME, createKey)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andReturn().getResponse();
        String bookingId = mapper.readTree(created.getContentAsString()).get("id").asText();

        mvc.perform(post("/api/v1/bookings/{id}/cancel", bookingId)
                        .header("Authorization", "Bearer " + aliceToken))
                .andExpect(status().isNoContent());

        mvc.perform(post("/api/v1/bookings")
                        .header("Authorization", "Bearer " + aliceToken)
                        .header(IdempotencyService.HEADER_NAME, createKey)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andExpect(header().string(IdempotencyService.REPLAYED_HEADER_NAME, "true"))
                .andExpect(jsonPath("$.id").value(bookingId))
                .andExpect(jsonPath("$.status").value("CONFIRMED"));
    }

    @Test
    void tenConcurrentRequestsWithSameIdempotencyKeyCreateExactlyOneBookingAndReplayNine() throws Exception {
        String key = UUID.randomUUID().toString();
        String body = bookingJson(null, "2030-06-10T02:00:00Z", "2030-06-10T03:00:00Z", "Concurrent retry");

        List<MockHttpServletResponse> responses = concurrently(10, i -> () -> mvc.perform(post("/api/v1/bookings")
                        .header("Authorization", "Bearer " + aliceToken)
                        .header(IdempotencyService.HEADER_NAME, key)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andReturn().getResponse());

        assertThat(responses).allSatisfy(r -> assertThat(r.getStatus()).isEqualTo(201));
        assertThat(responses).filteredOn(r -> r.getHeader(IdempotencyService.REPLAYED_HEADER_NAME) == null).hasSize(1);
        assertThat(responses).filteredOn(r -> "true".equals(r.getHeader(IdempotencyService.REPLAYED_HEADER_NAME))).hasSize(9);

        List<String> ids = new ArrayList<>();
        for (MockHttpServletResponse r : responses) {
            JsonNode node = mapper.readTree(r.getContentAsString());
            ids.add(node.get("id").asText());
        }
        assertThat(ids).containsOnly(ids.get(0));
        assertThat(count("bookings")).isEqualTo(1);
        assertThat(count("booking_status_history")).isEqualTo(1);
        assertThat(count("notifications")).isEqualTo(1);
    }

    @Test
    void twoUsersWithDifferentKeysOnSameSlotStillEnforcePessimisticLockAndOverlapConflict() throws Exception {
        String body = bookingJson(null, "2030-06-10T02:00:00Z", "2030-06-10T03:00:00Z", "Contended slot");

        List<Integer> statuses = concurrently(2, i -> () -> mvc.perform(post("/api/v1/bookings")
                        .header("Authorization", "Bearer " + (i == 0 ? aliceToken : bobToken))
                        .header(IdempotencyService.HEADER_NAME, UUID.randomUUID().toString())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andReturn().getResponse().getStatus());

        assertThat(statuses).containsExactlyInAnyOrder(201, 409);
        assertThat(count("bookings")).isEqualTo(1);
        assertThat(count("idempotency_keys")).isEqualTo(1);
    }

    @Test
    void keysAreIsolatedPerActorAndPerOperation() throws Exception {
        String sharedKey = "shared-client-key-1";

        MockHttpServletResponse aliceRes = mvc.perform(post("/api/v1/bookings")
                        .header("Authorization", "Bearer " + aliceToken)
                        .header(IdempotencyService.HEADER_NAME, sharedKey)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(bookingJson(null, "2030-06-10T02:00:00Z", "2030-06-10T03:00:00Z", "Alice")))
                .andExpect(status().isCreated())
                .andReturn().getResponse();
        String aliceBookingId = mapper.readTree(aliceRes.getContentAsString()).get("id").asText();

        mvc.perform(post("/api/v1/bookings")
                        .header("Authorization", "Bearer " + bobToken)
                        .header(IdempotencyService.HEADER_NAME, sharedKey)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(bookingJson(null, "2030-06-10T03:00:00Z", "2030-06-10T04:00:00Z", "Bob")))
                .andExpect(status().isCreated())
                .andExpect(header().doesNotExist(IdempotencyService.REPLAYED_HEADER_NAME));

        // Same user can also use the same key string for a different operation (cancel) independently.
        mvc.perform(post("/api/v1/bookings/{id}/cancel", aliceBookingId)
                        .header("Authorization", "Bearer " + aliceToken)
                        .header(IdempotencyService.HEADER_NAME, sharedKey))
                .andExpect(status().isNoContent())
                .andExpect(header().doesNotExist(IdempotencyService.REPLAYED_HEADER_NAME));

        assertThat(count("bookings")).isEqualTo(2);
        assertThat(count("idempotency_keys")).isEqualTo(3);
    }

    @Test
    void reusingKeyWithDifferentPayloadReturns422UnprocessableEntity() throws Exception {
        String key = "reused-key";

        mvc.perform(post("/api/v1/bookings")
                        .header("Authorization", "Bearer " + aliceToken)
                        .header(IdempotencyService.HEADER_NAME, key)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(bookingJson(null, "2030-06-10T02:00:00Z", "2030-06-10T03:00:00Z", "Slot 1")))
                .andExpect(status().isCreated());

        mvc.perform(post("/api/v1/bookings")
                        .header("Authorization", "Bearer " + aliceToken)
                        .header(IdempotencyService.HEADER_NAME, key)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(bookingJson(null, "2030-06-10T03:00:00Z", "2030-06-10T04:00:00Z", "Slot 2")))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("IDEMPOTENCY_KEY_REUSED"));

        assertThat(count("bookings")).isEqualTo(1);
    }

    @Test
    void failedRequestRollsBackIdempotencyRowSoSameKeySucceedsOnceSlotIsFree() throws Exception {
        MockHttpServletResponse blocking = mvc.perform(post("/api/v1/bookings")
                        .header("Authorization", "Bearer " + bobToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(bookingJson(null, "2030-06-10T02:00:00Z", "2030-06-10T03:00:00Z", "Bob holds slot")))
                .andExpect(status().isCreated())
                .andReturn().getResponse();
        String blockingId = mapper.readTree(blocking.getContentAsString()).get("id").asText();

        String aliceKey = "retry-after-conflict";
        String aliceBody = bookingJson(null, "2030-06-10T02:00:00Z", "2030-06-10T03:00:00Z", "Alice wants slot");

        mvc.perform(post("/api/v1/bookings")
                        .header("Authorization", "Bearer " + aliceToken)
                        .header(IdempotencyService.HEADER_NAME, aliceKey)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(aliceBody))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("BOOKING_TIME_CONFLICT"));

        assertThat(count("idempotency_keys")).isZero();

        mvc.perform(post("/api/v1/bookings/{id}/cancel", blockingId)
                        .header("Authorization", "Bearer " + bobToken))
                .andExpect(status().isNoContent());

        mvc.perform(post("/api/v1/bookings")
                        .header("Authorization", "Bearer " + aliceToken)
                        .header(IdempotencyService.HEADER_NAME, aliceKey)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(aliceBody))
                .andExpect(status().isCreated())
                .andExpect(header().doesNotExist(IdempotencyService.REPLAYED_HEADER_NAME));
    }

    @Test
    void cancelRetryWithSameKeyReplays204WithoutDuplicateAuditOrNotification() throws Exception {
        MockHttpServletResponse created = mvc.perform(post("/api/v1/bookings")
                        .header("Authorization", "Bearer " + aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(bookingJson(null, "2030-06-10T02:00:00Z", "2030-06-10T03:00:00Z", "To cancel")))
                .andExpect(status().isCreated())
                .andReturn().getResponse();
        String bookingId = mapper.readTree(created.getContentAsString()).get("id").asText();

        String cancelKey = "cancel-idemp-1";
        mvc.perform(post("/api/v1/bookings/{id}/cancel", bookingId)
                        .header("Authorization", "Bearer " + aliceToken)
                        .header(IdempotencyService.HEADER_NAME, cancelKey)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"  Changed plans  \"}"))
                .andExpect(status().isNoContent())
                .andExpect(header().doesNotExist(IdempotencyService.REPLAYED_HEADER_NAME));

        mvc.perform(post("/api/v1/bookings/{id}/cancel", bookingId)
                        .header("Authorization", "Bearer " + aliceToken)
                        .header(IdempotencyService.HEADER_NAME, cancelKey)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"Changed plans\"}"))
                .andExpect(status().isNoContent())
                .andExpect(header().string(IdempotencyService.REPLAYED_HEADER_NAME, "true"));

        // Different reason with same key -> 422
        mvc.perform(post("/api/v1/bookings/{id}/cancel", bookingId)
                        .header("Authorization", "Bearer " + aliceToken)
                        .header(IdempotencyService.HEADER_NAME, cancelKey)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"Other reason\"}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("IDEMPOTENCY_KEY_REUSED"));

        assertThat(count("booking_status_history")).isEqualTo(2);
        assertThat(count("notifications")).isEqualTo(2);
    }

    @Test
    void expiredKeyIsReclaimedLazilyAndPurgedByCleanupJob() throws Exception {
        String key = "expiring-key";
        mvc.perform(post("/api/v1/bookings")
                        .header("Authorization", "Bearer " + aliceToken)
                        .header(IdempotencyService.HEADER_NAME, key)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(bookingJson(null, "2030-06-10T02:00:00Z", "2030-06-10T03:00:00Z", "Day 1")))
                .andExpect(status().isCreated());

        // Advance clock past 24h TTL; reusing key for a new Tuesday booking succeeds cleanly (no 422).
        clock.set(NOW.plus(Duration.ofHours(25)));
        mvc.perform(post("/api/v1/bookings")
                        .header("Authorization", "Bearer " + aliceToken)
                        .header(IdempotencyService.HEADER_NAME, key)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(bookingJson(null, "2030-06-11T02:00:00Z", "2030-06-11T03:00:00Z", "Day 2")))
                .andExpect(status().isCreated())
                .andExpect(header().doesNotExist(IdempotencyService.REPLAYED_HEADER_NAME));

        assertThat(count("bookings")).isEqualTo(2);
        assertThat(count("idempotency_keys")).isEqualTo(1);

        // Advance clock past the second key's TTL and verify cleanup job deletes it.
        clock.set(NOW.plus(Duration.ofHours(50)));
        assertThat(cleanupJob.purgeExpired()).isEqualTo(1);
        assertThat(count("idempotency_keys")).isZero();
    }
}
