package com.alloca.idempotency.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.alloca.booking.dto.BookingCancelRequest;
import com.alloca.booking.dto.BookingCreateRequest;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class IdempotencyHasherTest {

    private final UUID actorId = UUID.fromString("01933f10-0000-7000-8000-000000000001");
    private final UUID resourceId = UUID.fromString("01933f10-0000-7000-8000-000000000002");
    private final UUID otherUserId = UUID.fromString("01933f10-0000-7000-8000-000000000003");
    private final UUID bookingId = UUID.fromString("01933f10-0000-7000-8000-000000000004");

    @Test
    void considersGuestMembershipButIgnoresOrderAndCase() {
        var start = Instant.EPOCH;
        var end = start.plusSeconds(3600);
        var first = new BookingCreateRequest(resourceId, null, start, end, null,
                java.util.List.of("a@example.test", "B@example.test"));
        var replay = new BookingCreateRequest(resourceId, null, start, end, null,
                java.util.List.of(" b@example.test ", "a@example.test"));
        var other = new BookingCreateRequest(resourceId, null, start, end, null, java.util.List.of("a@example.test"));
        assertThat(IdempotencyHasher.forCreateBooking(actorId, first))
                .isEqualTo(IdempotencyHasher.forCreateBooking(actorId, replay))
                .isNotEqualTo(IdempotencyHasher.forCreateBooking(actorId, other));
    }

    @Test
    @DisplayName("Create hash treats omitted userId identically to explicit self userId")
    void createHashNormalizesNullUserIdToActorId() {
        Instant start = Instant.parse("2030-06-10T02:00:00Z");
        Instant end = Instant.parse("2030-06-10T03:00:00Z");

        String omitted = IdempotencyHasher.forCreateBooking(
                actorId, new BookingCreateRequest(resourceId, null, start, end, "Sync"));
        String explicitSelf = IdempotencyHasher.forCreateBooking(
                actorId, new BookingCreateRequest(resourceId, actorId, start, end, "Sync"));

        assertThat(omitted).hasSize(64).isEqualTo(explicitSelf);
    }

    @Test
    @DisplayName("Create hash normalizes equivalent instants with different offsets and trimmed/blank purpose")
    void createHashNormalizesInstantsAndPurpose() {
        Instant startUtc = Instant.parse("2030-06-10T02:00:00Z");
        Instant startPlus7 = OffsetDateTime.parse("2030-06-10T09:00:00+07:00").toInstant();
        Instant endUtc = Instant.parse("2030-06-10T03:00:00Z");

        String trimmed = IdempotencyHasher.forCreateBooking(
                actorId, new BookingCreateRequest(resourceId, null, startUtc, endUtc, "  Sprint review  "));
        String clean = IdempotencyHasher.forCreateBooking(
                actorId, new BookingCreateRequest(resourceId, actorId, startPlus7, endUtc, "Sprint review"));

        assertThat(trimmed).isEqualTo(clean);

        String nullPurpose = IdempotencyHasher.forCreateBooking(
                actorId, new BookingCreateRequest(resourceId, null, startUtc, endUtc, null));
        String blankPurpose = IdempotencyHasher.forCreateBooking(
                actorId, new BookingCreateRequest(resourceId, null, startUtc, endUtc, "   "));

        assertThat(nullPurpose).isEqualTo(blankPurpose).isNotEqualTo(clean);
    }

    @Test
    @DisplayName("Create hash changes when any business field differs")
    void createHashDiffersWhenBusinessFieldChanges() {
        Instant start = Instant.parse("2030-06-10T02:00:00Z");
        Instant end = Instant.parse("2030-06-10T03:00:00Z");

        String base = IdempotencyHasher.forCreateBooking(
                actorId, new BookingCreateRequest(resourceId, null, start, end, "Review"));
        String differentTargetUser = IdempotencyHasher.forCreateBooking(
                actorId, new BookingCreateRequest(resourceId, otherUserId, start, end, "Review"));
        String differentEnd = IdempotencyHasher.forCreateBooking(
                actorId, new BookingCreateRequest(resourceId, null, start, end.plusSeconds(1800), "Review"));
        String differentPurpose = IdempotencyHasher.forCreateBooking(
                actorId, new BookingCreateRequest(resourceId, null, start, end, "Planning"));

        assertThat(base)
                .isNotEqualTo(differentTargetUser)
                .isNotEqualTo(differentEnd)
                .isNotEqualTo(differentPurpose);
    }

    @Test
    @DisplayName("Cancel hash normalizes null body, null reason, and blank reason equally and distinguishes bookingId")
    void cancelHashNormalizesReasonAndIncludesBookingId() {
        String nullBody = IdempotencyHasher.forCancelBooking(bookingId, null);
        String nullReason = IdempotencyHasher.forCancelBooking(bookingId, new BookingCancelRequest(null));
        String blankReason = IdempotencyHasher.forCancelBooking(bookingId, new BookingCancelRequest("   "));

        assertThat(nullBody).hasSize(64).isEqualTo(nullReason).isEqualTo(blankReason);

        String trimmedReason = IdempotencyHasher.forCancelBooking(bookingId, new BookingCancelRequest("  Changed plans "));
        String cleanReason = IdempotencyHasher.forCancelBooking(bookingId, new BookingCancelRequest("Changed plans"));
        assertThat(trimmedReason).isEqualTo(cleanReason).isNotEqualTo(nullBody);

        String differentBooking = IdempotencyHasher.forCancelBooking(UUID.randomUUID(), new BookingCancelRequest("Changed plans"));
        assertThat(differentBooking).isNotEqualTo(cleanReason);
    }
}

