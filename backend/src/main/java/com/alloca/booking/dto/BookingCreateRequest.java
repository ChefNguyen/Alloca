package com.alloca.booking.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import java.util.List;
import java.util.Locale;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.UUID;

/**
 * Payload for {@code POST /api/v1/bookings}.
 */
public record BookingCreateRequest(
        @NotNull(message = "resourceId must not be null")
        UUID resourceId,

        UUID userId,

        @NotNull(message = "startTime must not be null")
        Instant startTime,

        @NotNull(message = "endTime must not be null")
        Instant endTime,

        @Size(max = 500, message = "purpose must not exceed 500 characters")
        String purpose,

        @Size(max = 50)
        List<@NotBlank @Size(max = 254) @Email
                @Pattern(regexp = "^[^\\s@,;<>]+@[^\\s@,;<>]+\\.[^\\s@,;<>]+$") String> attendees
) {
    public BookingCreateRequest {
        attendees = attendees == null ? List.of() : attendees.stream()
                .map(address -> address == null ? "" : address.strip().toLowerCase(Locale.ROOT))
                .sorted().toList();
    }

    public BookingCreateRequest(UUID resourceId, UUID userId, Instant startTime, Instant endTime, String purpose) {
        this(resourceId, userId, startTime, endTime, purpose, List.of());
    }
}

