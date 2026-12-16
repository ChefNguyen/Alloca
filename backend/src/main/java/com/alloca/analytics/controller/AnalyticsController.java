package com.alloca.analytics.controller;

import com.alloca.analytics.domain.AlertStatus;
import com.alloca.analytics.dto.AlertResponse;
import com.alloca.analytics.dto.BookingTrendReportResponse;
import com.alloca.analytics.dto.UtilizationReportResponse;
import com.alloca.analytics.service.AnalyticsService;
import com.alloca.auth.security.UserPrincipal;
import com.alloca.common.dto.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.time.LocalDate;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * HTTP boundary for utilization reports, booking trends, and alerts.
 *
 * <p>Implements ALC-48 (utilization endpoints), ALC-49 (booking trends),
 * ALC-50 (alert evaluation and acknowledge), and ALC-52 (department scope).
 */
@Tag(name = "Analytics", description = "Resource utilization reports, booking trends, and threshold alerts")
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class AnalyticsController {

    private final AnalyticsService analyticsService;

    @Operation(summary = "Get resource utilization report", description = "Requires MANAGER or ADMIN role. MANAGER is scoped to their department.")
    @GetMapping({"/analytics/utilization", "/reports/utilization"})
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN')")
    public ResponseEntity<UtilizationReportResponse> getUtilization(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam("from") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam("to") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(name = "resourceId", required = false) UUID resourceId,
            @RequestParam(name = "departmentId", required = false) UUID departmentId) {
        UtilizationReportResponse report =
                analyticsService.getUtilizationReport(principal, from, to, resourceId, departmentId);
        return ResponseEntity.ok(report);
    }

    @Operation(
            summary = "Export resource utilization report as CSV",
            description = "Requires MANAGER or ADMIN role. MANAGER is scoped to their department.")
    @GetMapping(
            value = {"/analytics/utilization/export", "/reports/utilization/export"},
            produces = "text/csv;charset=UTF-8")
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN')")
    public ResponseEntity<byte[]> exportUtilizationCsv(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam("from") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam("to") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(name = "resourceId", required = false) UUID resourceId,
            @RequestParam(name = "departmentId", required = false) UUID departmentId) {
        byte[] csvBytes = analyticsService.exportUtilizationCsv(principal, from, to, resourceId, departmentId);
        String filename = "utilization-report-" + from + "-to-" + to + ".csv";
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType("text/csv;charset=UTF-8"));
        headers.setContentDisposition(ContentDisposition.attachment().filename(filename).build());
        return ResponseEntity.ok().headers(headers).body(csvBytes);
    }

    @Operation(summary = "Get booking trends", description = "Requires MANAGER or ADMIN role.")
    @GetMapping("/analytics/trends")
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN')")
    public ResponseEntity<BookingTrendReportResponse> getBookingTrends(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam("from") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam("to") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(name = "resourceId", required = false) UUID resourceId,
            @RequestParam(name = "departmentId", required = false) UUID departmentId) {
        BookingTrendReportResponse trends =
                analyticsService.getBookingTrends(principal, from, to, resourceId, departmentId);
        return ResponseEntity.ok(trends);
    }

    @Operation(summary = "List utilization alerts", tags = {"Alerts"}, description = "Requires MANAGER or ADMIN role.")
    @GetMapping({"/alerts", "/alerts/utilization"})
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN')")
    public ResponseEntity<PageResponse<AlertResponse>> getAlerts(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(name = "status", required = false) AlertStatus status,
            @RequestParam(name = "resourceId", required = false) UUID resourceId,
            @RequestParam(name = "departmentId", required = false) UUID departmentId,
            @RequestParam(name = "page", defaultValue = "0") @Min(0) int page,
            @RequestParam(name = "size", defaultValue = "20") @Min(1) @Max(100) int size) {
        Pageable pageable = PageRequest.of(page, size, Sort.by(Sort.Direction.DESC, "triggeredAt", "id"));
        PageResponse<AlertResponse> alerts =
                analyticsService.listAlerts(principal, status, resourceId, departmentId, pageable);
        return ResponseEntity.ok(alerts);
    }

    @Operation(summary = "Acknowledge utilization alert", tags = {"Alerts"}, description = "Requires MANAGER or ADMIN role.")
    @RequestMapping(
            value = "/alerts/{alertId}/acknowledge",
            method = {RequestMethod.POST, RequestMethod.PATCH})
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN')")
    public ResponseEntity<AlertResponse> acknowledgeAlert(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable("alertId") UUID alertId) {
        AlertResponse response = analyticsService.acknowledgeAlert(principal, alertId);
        return ResponseEntity.ok(response);
    }
}
