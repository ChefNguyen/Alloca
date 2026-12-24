package com.alloca.idempotency.service;

import com.alloca.booking.dto.BookingCancelRequest;
import com.alloca.booking.dto.BookingCreateRequest;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.HexFormat;
import java.util.UUID;

/**
 * Produces deterministic SHA-256 canonical fingerprints for idempotent booking operations.
 *
 * <p>Fields are canonicalized before hashing so semantically identical requests produce the same
 * digest (e.g. {@code userId = null} vs {@code userId = actorId}, equivalent UTC instants, and
 * trimmed optional text where blank equals {@code null}).
 */
public final class IdempotencyHasher {

    public static final String OP_CREATE_BOOKING = "POST /api/v1/bookings";
    public static final String OP_CANCEL_BOOKING = "POST /api/v1/bookings/{id}/cancel";

    private IdempotencyHasher() {
    }

    public static String forCreateBooking(UUID actorId, BookingCreateRequest request) {
        UUID effectiveUserId = request.userId() != null ? request.userId() : actorId;
        String original = sha256(
                "create-booking-v1",
                formatUuid(request.resourceId()),
                formatUuid(effectiveUserId),
                formatInstant(request.startTime()),
                formatInstant(request.endTime()),
                normalizeText(request.purpose())
        );
        // Preserve retries for requests created before guest lists were supported.
        return request.attendees().isEmpty() ? original
                : sha256("create-booking-guests-v1", original, sha256(request.attendees().toArray(String[]::new)));
    }

    public static String forCancelBooking(UUID bookingId, BookingCancelRequest request) {
        String reason = request == null ? null : normalizeText(request.reason());
        return sha256(
                "cancel-booking-v1",
                formatUuid(bookingId),
                reason
        );
    }

    static String normalizeText(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private static String formatUuid(UUID value) {
        return value == null ? null : value.toString();
    }

    private static String formatInstant(Instant value) {
        return value == null ? null : value.toString();
    }

    /**
     * Length-prefixed encoding guarantees unambiguous boundaries even if text fields contain
     * delimiters, colons, or newlines.
     */
    private static String sha256(String... fields) {
        StringBuilder canonical = new StringBuilder();
        for (int i = 0; i < fields.length; i++) {
            if (i > 0) {
                canonical.append('|');
            }
            String field = fields[i];
            if (field == null) {
                canonical.append('-');
            } else {
                canonical.append('+').append(field.length()).append(':').append(field);
            }
        }
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(canonical.toString().getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 MessageDigest is unavailable", ex);
        }
    }
}

