package com.alloca.booking.controller;

import com.alloca.auth.security.UserPrincipal;
import com.alloca.booking.domain.BookingStatus;
import com.alloca.booking.dto.*;
import com.alloca.booking.service.BookingQueryService;
import com.alloca.common.dto.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@Tag(name = "Bookings", description = "Resource booking creation, cancellation, lookup, and status history")
@RestController
@RequestMapping("/api/v1/bookings")
public class BookingQueryController {
    private final BookingQueryService service;

    public BookingQueryController(BookingQueryService service) { this.service = service; }

    @Operation(summary = "List bookings", description = "Returns paginated bookings scoped by role (EMPLOYEE: own, MANAGER: owner department, ADMIN: all).")
    @GetMapping
    public PageResponse<BookingResponse> list(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "startTime,desc") String sort,
            @RequestParam(required = false) Instant from,
            @RequestParam(required = false) Instant to,
            @RequestParam(required = false) UUID resourceId,
            @RequestParam(required = false) UUID userId,
            @RequestParam(required = false) UUID departmentId,
            @RequestParam(required = false) BookingStatus status) {
        return service.list(principal, new BookingSearchFilter(from, to, resourceId, userId, departmentId, status), page, size, sort);
    }

    @Operation(summary = "Count bookings by status", description = "Uses the same owner and department permissions as the booking list, across all pages and statuses.")
    @GetMapping("/status-counts")
    public Map<BookingStatus, Long> statusCounts(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) Instant from,
            @RequestParam(required = false) Instant to,
            @RequestParam(required = false) UUID userId) {
        return service.statusCounts(principal, new BookingSearchFilter(from, to, null, userId, null, null));
    }

    @Operation(summary = "Get booking detail by ID", description = "Includes guest addresses only within the authorized booking scope.")
    @GetMapping("/{bookingId}")
    public BookingDetailResponse get(@PathVariable UUID bookingId, @AuthenticationPrincipal UserPrincipal principal) {
        return service.get(bookingId, principal);
    }

    @Operation(summary = "Get booking status history")
    @GetMapping("/{bookingId}/history")
    public List<BookingStatusHistoryResponse> history(@PathVariable UUID bookingId, @AuthenticationPrincipal UserPrincipal principal) {
        return service.history(bookingId, principal);
    }
}
