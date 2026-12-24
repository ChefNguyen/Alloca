package com.alloca.booking.controller;

import com.alloca.auth.security.UserPrincipal;
import com.alloca.booking.dto.BookingCancelRequest;
import com.alloca.booking.dto.BookingCreateRequest;
import com.alloca.booking.dto.BookingResponse;
import com.alloca.booking.dto.ResourceAvailabilityResponse;
import com.alloca.booking.service.BookingService;
import com.alloca.common.exception.ApiException;
import com.alloca.common.exception.ErrorCode;
import com.alloca.idempotency.dto.IdempotentResult;
import com.alloca.idempotency.service.IdempotencyHasher;
import com.alloca.idempotency.service.IdempotencyService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.enums.ParameterIn;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.net.URI;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * HTTP boundary for availability, booking creation, cancellation and history.
 */
@Tag(name = "Bookings", description = "Resource booking creation, cancellation, lookup, and status history")
@RestController
@RequestMapping("/api/v1")
public class BookingController {

    private final BookingService bookingService;
    private final IdempotencyService idempotencyService;

    public BookingController(BookingService bookingService, IdempotencyService idempotencyService) {
        this.bookingService = bookingService;
        this.idempotencyService = idempotencyService;
    }

    /**
     * ALC-34: Lấy slot trống của tài nguyên theo ngày.
     * Path: GET /api/v1/resources/{resourceId}/availability?date=YYYY-MM-DD
     */
    @Operation(summary = "Get resource availability slots", tags = {"Resources"}, description = "Returns operating windows, free slots and confirmed reservation time ranges for a business date. Available to employees, managers and admins. Reservation ranges contain timestamps only.")
    @GetMapping("/resources/{resourceId}/availability")
    public ResourceAvailabilityResponse getResourceAvailability(
            @PathVariable UUID resourceId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @RequestParam(required = false, defaultValue = "30") Integer slotMinutes
    ) {
        return bookingService.getResourceAvailability(resourceId, date, slotMinutes);
    }

    /**
     * ALC-35: Tạo booking với kiểm tra xung đột thời gian và hỗ trợ tùy chọn Idempotency-Key.
     * Path: POST /api/v1/bookings
     */
    @Operation(
            summary = "Create booking",
            description = "Creates a confirmed booking after locking and overlap validation. Optional room guests count toward capacity with the owner. "
                    + "Supports an optional Idempotency-Key header (24h TTL) to safely replay committed responses."
    )
    @PostMapping("/bookings")
    public ResponseEntity<BookingResponse> createBooking(
            @Valid @RequestBody BookingCreateRequest request,
            @Parameter(
                    in = ParameterIn.HEADER,
                    name = IdempotencyService.HEADER_NAME,
                    description = "Optional idempotency key (1-128 chars matching [A-Za-z0-9._:-]) for safe retries within 24 hours"
            )
            @RequestHeader(name = IdempotencyService.HEADER_NAME, required = false) String idempotencyKey,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        if (idempotencyKey == null) {
            BookingResponse response = bookingService.createBooking(request, principal);
            URI location = URI.create("/api/v1/bookings/" + response.id());
            return ResponseEntity.created(location).body(response);
        }
        if (principal == null) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.ACCESS_DENIED, "Authentication required");
        }
        String requestHash = IdempotencyHasher.forCreateBooking(principal.getId(), request);
        IdempotentResult<BookingResponse> result = idempotencyService.execute(
                principal.getId(),
                IdempotencyHasher.OP_CREATE_BOOKING,
                idempotencyKey,
                requestHash,
                BookingResponse.class,
                () -> {
                    BookingResponse created = bookingService.createBooking(request, principal);
                    return new IdempotencyService.ActionOutcome<>(
                            HttpStatus.CREATED.value(),
                            "/api/v1/bookings/" + created.id(),
                            created
                    );
                }
        );
        ResponseEntity.BodyBuilder builder = ResponseEntity.status(result.status());
        if (result.location() != null) {
            builder.location(URI.create(result.location()));
        }
        if (result.replayed()) {
            builder.header(IdempotencyService.REPLAYED_HEADER_NAME, "true");
        }
        return builder.body(result.body());
    }

    /**
     * ALC-38, ALC-39, ALC-40: Hủy booking trước giờ bắt đầu.
     * Áp dụng phân quyền: Owner (ALC-38), Manager cùng phòng ban (ALC-39), Admin (ALC-40).
     * Path: POST /api/v1/bookings/{bookingId}/cancel
     */
    @Operation(
            summary = "Cancel booking",
            description = "Cancels a confirmed booking before start time. Allowed for owner, department MANAGER, or ADMIN. "
                    + "Supports an optional Idempotency-Key header (24h TTL) for safe retries."
    )
    @PostMapping("/bookings/{bookingId}/cancel")
    public ResponseEntity<Void> cancelBooking(
            @PathVariable UUID bookingId,
            @Valid @RequestBody(required = false) BookingCancelRequest request,
            @Parameter(
                    in = ParameterIn.HEADER,
                    name = IdempotencyService.HEADER_NAME,
                    description = "Optional idempotency key (1-128 chars matching [A-Za-z0-9._:-]) for safe retries within 24 hours"
            )
            @RequestHeader(name = IdempotencyService.HEADER_NAME, required = false) String idempotencyKey,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        if (idempotencyKey == null) {
            bookingService.cancelBooking(bookingId, request, principal);
            return ResponseEntity.noContent().build();
        }
        if (principal == null) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.ACCESS_DENIED, "Authentication required");
        }
        String requestHash = IdempotencyHasher.forCancelBooking(bookingId, request);
        IdempotentResult<Void> result = idempotencyService.execute(
                principal.getId(),
                IdempotencyHasher.OP_CANCEL_BOOKING,
                idempotencyKey,
                requestHash,
                Void.class,
                () -> {
                    bookingService.cancelBooking(bookingId, request, principal);
                    return new IdempotencyService.ActionOutcome<>(HttpStatus.NO_CONTENT.value(), null, null);
                }
        );
        ResponseEntity.BodyBuilder builder = ResponseEntity.status(result.status());
        if (result.replayed()) {
            builder.header(IdempotencyService.REPLAYED_HEADER_NAME, "true");
        }
        return builder.build();
    }
}
