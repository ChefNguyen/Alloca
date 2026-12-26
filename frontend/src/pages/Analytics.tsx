import { AnalyticsRanking, BookingStatusFigure, BookingTrendFigure, WeekdayFigure } from '@/components/analytics/AnalyticsFigures';
import { WorkspaceSelection } from '@/components/layout/WorkspaceSelection';
import { WorkspaceSelect } from '@/components/layout/WorkspaceFields';
import React, { useEffect, useMemo, useState } from 'react';
import { Download, Lock } from 'lucide-react';
import { useOutletContext } from 'react-router-dom';
import type { WorkspaceContext } from '@/components/layout/AppLayout';
import { AnimatedMetric, Reveal } from '@/components/layout/WorkspaceMotion';
import { useAuth } from '@/context/AuthContext';
import { analyticsCache } from '@/lib/analyticsCache';
import { collectPages } from '@/lib/collectPages';
import { businessDate, dateAfter } from '@/lib/bookingTime';
import { analyticsApi } from '@/services/analyticsApi';
import { listDepartments, listResources } from '@/services/resourceApi';
import {
  BookingTrendPoint,
  Department,
  Resource,
  UtilizationAlert,
  UtilizationMetric,
} from '@/types/api';

const reportDays = { '7d': 7, '30d': 30, '90d': 90 } as const;

export const Analytics: React.FC = () => {
  const { user, role } = useAuth();
  const { refreshRevision = 0 } = useOutletContext<Partial<WorkspaceContext> | null>() ?? {};
  const isAdmin = role === 'ADMIN';
  const isManager = role === 'MANAGER';

  const [reportPeriod, setReportPeriod] = useState<keyof typeof reportDays>('7d');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);
  const [selectedDeptId, setSelectedDeptId] = useState<string>(
    isManager && user?.department ? user.department.id : ''
  );
  const [selectedResourceId, setSelectedResourceId] = useState<string>('');

  const [revision, setRevision] = useState(0);
  const [report, setReport] = useState<{
    key: string; metrics: UtilizationMetric[]; points: BookingTrendPoint[]; error?: string;
  }>();
  const [alertReport, setAlertReport] = useState<{ key: string; items: UtilizationAlert[]; failed?: boolean }>();
  const [exporting, setExporting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Load department list for admin
  useEffect(() => {
    if (isAdmin) {
      listDepartments()
        .then((depts) => setDepartments(depts))
        .catch(() => {});
    }
  }, [isAdmin, refreshRevision]);

  // Load resources for dropdown (filtered by department if applicable)
  useEffect(() => {
    const deptId = isManager && user?.department ? user.department.id : selectedDeptId;
    let active = true;
    collectPages(page => listResources({ departmentId: deptId || undefined, page, size: 100 }), () => active)
      .then(items => {
        if (!active) return;
        if (isManager) {
          items = items.filter((r) => r.department?.id === user?.department?.id);
        }
        setResources(items);
      })
      .catch(() => { if (active) setResources([]); });
    return () => { active = false; };
  }, [isAdmin, isManager, user?.department, selectedDeptId, refreshRevision]);

  // Effective department ID for querying analytics API
  const effectiveDeptId = useMemo(() => {
    if (isManager) {
      return user?.department?.id || undefined;
    }
    return selectedDeptId || undefined;
  }, [isManager, user?.department, selectedDeptId]);

  const canLoad = isAdmin || (isManager && !!effectiveDeptId);
  const reportScopeKey = JSON.stringify([user?.id, role, effectiveDeptId, selectedResourceId, reportPeriod]);
  const alertScopeKey = JSON.stringify([user?.id, role, effectiveDeptId, selectedResourceId]);
  const reportKey = JSON.stringify([reportScopeKey, revision, refreshRevision]);
  const alertKey = JSON.stringify([alertScopeKey, revision, refreshRevision]);
  const cachedReport = revision === 0 && refreshRevision === 0 ? analyticsCache.getReport(reportScopeKey) : undefined;
  const cachedAlerts = revision === 0 && refreshRevision === 0 ? analyticsCache.getAlerts(alertScopeKey) : undefined;
  const activeReport = report?.key === reportKey ? report : undefined;
  const activeAlerts = alertReport?.key === alertKey ? alertReport : undefined;
  const rawMetrics = activeReport ? activeReport.metrics : cachedReport?.metrics;
  const rawPoints = activeReport ? activeReport.points : cachedReport?.points;
  const rawAlertItems = activeAlerts ? activeAlerts.items : cachedAlerts?.items;
  const hasReport = Boolean(activeReport || cachedReport);
  const hasAlerts = Boolean(activeAlerts || cachedAlerts);
  const metrics = useMemo(() => rawMetrics ?? [], [rawMetrics]);
  const trendPoints = rawPoints ?? [];
  const alerts = useMemo(() => rawAlertItems ?? [], [rawAlertItems]);
  const loading = canLoad && !hasReport;
  const alertsLoading = canLoad && !hasAlerts;
  const alertsUnavailable = activeAlerts?.failed;
  const error = activeReport?.error;
  const loadData = () => {
    setActionError(null);
    analyticsCache.invalidate();
    setRevision(value => value + 1);
  };

  useEffect(() => {
    if (!canLoad) return;
    if (revision === 0 && refreshRevision === 0) {
      const cached = analyticsCache.getReport(reportScopeKey);
      if (cached && analyticsCache.isReportFresh(cached)) return;
    }
    let active = true;
    const todayStr = businessDate();
    const fromStr = dateAfter(todayStr, -reportDays[reportPeriod]);
    const reportScope = {
      departmentId: effectiveDeptId,
      resourceId: selectedResourceId || undefined,
      from: fromStr,
      to: todayStr,
    };

    void Promise.all([
      analyticsApi.getUtilization(reportScope),
      analyticsApi.getBookingTrends(reportScope),
    ]).then(([utilization, trends]) => {
      if (!active) return;
      analyticsCache.setReport(reportScopeKey, utilization.metrics, trends.points);
      setReport({ key: reportKey, metrics: utilization.metrics, points: trends.points });
    }).catch((err: unknown) => {
      const error = err instanceof Error ? err.message : 'Failed to load analytics telemetry';
      if (active) setReport({ key: reportKey, metrics: [], points: [], error });
    });
    return () => { active = false; };
  }, [reportKey, reportScopeKey, canLoad, effectiveDeptId, reportPeriod, selectedResourceId, revision, refreshRevision]);

  // Alerts are independent of reportPeriod and paginate separately so they never block charts or refetch on period toggles.
  useEffect(() => {
    if (!canLoad) return;
    if (revision === 0 && refreshRevision === 0) {
      const cached = analyticsCache.getAlerts(alertScopeKey);
      if (cached && analyticsCache.isAlertsFresh(cached)) return;
    }
    let active = true;
    const scope = { departmentId: effectiveDeptId, resourceId: selectedResourceId || undefined };

    void collectPages(page => analyticsApi.getAlerts({ ...scope, page, size: 100 }), () => active)
      .then(items => {
        if (!active) return;
        analyticsCache.setAlerts(alertScopeKey, items);
        setAlertReport({ key: alertKey, items });
      })
      .catch(() => { if (active) setAlertReport({ key: alertKey, items: [], failed: true }); });
    return () => { active = false; };
  }, [alertKey, alertScopeKey, canLoad, effectiveDeptId, selectedResourceId, revision, refreshRevision]);

  // Acknowledge alert
  const handleAcknowledge = async (alertId: string) => {
    setActionError(null);
    try {
      const updated = await analyticsApi.acknowledgeAlert(alertId);
      setAlertReport(prev => {
        const baseItems = prev?.key === alertKey ? prev.items : (analyticsCache.getAlerts(alertScopeKey)?.items ?? []);
        const nextItems = baseItems.map(a => a.id === alertId
          ? { ...a, status: updated.status, acknowledgedAt: updated.acknowledgedAt }
          : a);
        analyticsCache.setAlerts(alertScopeKey, nextItems);
        return { key: alertKey, items: nextItems };
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to acknowledge alert';
      setActionError(msg);
    }
  };

  // Export scoped utilization report as CSV (ALC-53; Phase 1 excludes PDF)
  const handleExportCsv = async () => {
    if (isManager && !user?.department) return;
    setActionError(null);
    setExporting(true);
    try {
      const todayStr = businessDate();
      const fromStr = dateAfter(todayStr, -reportDays[reportPeriod]);
      const { blob, filename } = await analyticsApi.exportUtilizationCsv({
        from: fromStr,
        to: todayStr,
        departmentId: effectiveDeptId,
        resourceId: selectedResourceId || undefined,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to export CSV report';
      setActionError(msg);
    } finally {
      setExporting(false);
    }
  };

  // Compute KPI summaries
  const totalOperatingMinutes = useMemo(
    () => metrics.reduce((acc, m) => acc + m.operatingMinutes, 0),
    [metrics]
  );
  const totalScheduledMinutes = useMemo(
    () => metrics.reduce((acc, m) => acc + m.scheduledMinutes, 0),
    [metrics]
  );
  const overallBookedRatio = useMemo(() => {
    if (totalOperatingMinutes === 0) return null;
    return Math.round((totalScheduledMinutes * 100.0) / totalOperatingMinutes * 10) / 10;
  }, [totalOperatingMinutes, totalScheduledMinutes]);

  const totalBookedHours = useMemo(
    () => (totalScheduledMinutes / 60).toFixed(1),
    [totalScheduledMinutes]
  );

  const activeAlertsCount = useMemo(
    () => alerts.filter((a) => a.status === 'OPEN' || a.status === 'ACKNOWLEDGED').length,
    [alerts]
  );

  const peakDemandSpace = useMemo(() => {
    if (metrics.length === 0) return null;
    const sorted = [...metrics].sort((a, b) => (b.utilizationPercent || 0) - (a.utilizationPercent || 0));
    return sorted[0];
  }, [metrics]);

  return (
    <div className="workspace-page-stack workspace-analytics">
      <div className="analytics-toolbar">
        <WorkspaceSelection label="Report period" value={reportPeriod} onChange={period => {
          if (period === reportPeriod) return;
          setActionError(null);
          setReportPeriod(period);
        }}
          options={[
            { key: '7d', label: 'Last 7 days' },
            { key: '30d', label: 'Last 30 days' },
            { key: '90d', label: 'Last 90 days' },
          ]} />

      {/* Scope and Filter Controls (ALC-51, ALC-52) */}
      <div className="analytics-toolbar-fields">
        <div className="analytics-filter-fields">
          {/* Department Filter */}
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-[var(--ws-muted)]">
              Department:
            </label>
            {isAdmin ? (
              <WorkspaceSelect aria-label="Department"
                value={selectedDeptId}
                onChange={(e) => {
                  setActionError(null);
                  setSelectedDeptId(e.target.value);
                  setSelectedResourceId('');
                  setResources([]);
                }}
                className="px-3 py-1.5 bg-[var(--theme-input)] border border-[var(--theme-border)] rounded-[6px] text-xs font-medium text-[color:var(--theme-ink)] focus:outline-none focus:border-[#D97757]"
              >
                <option value="">All departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </WorkspaceSelect>
            ) : isManager && user?.department ? (
              <div className="analytics-scope-pill">
                <Lock size={12} strokeWidth={1.85} aria-hidden="true" />
                <span>{user.department.name}</span>
                <span className="analytics-scope-note">(Department scoped)</span>
              </div>
            ) : (
              <span className="text-xs text-[color:var(--theme-danger)] font-medium">No department assigned</span>
            )}
          </div>

          {/* Resource Filter */}
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-[var(--ws-muted)]">
              Space:
            </label>
            <WorkspaceSelect aria-label="Resource"
              value={selectedResourceId}
              onChange={e => { setActionError(null); setSelectedResourceId(e.target.value); }}
              className="px-3 py-1.5 bg-[var(--theme-input)] border border-[var(--theme-border)] rounded-[6px] text-xs font-medium text-[color:var(--theme-ink)] focus:outline-none focus:border-[#D97757]"
            >
              <option value="">All Spaces</option>
              {resources.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </WorkspaceSelect>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={loading || exporting || (isManager && !user?.department)}
            className="analytics-export-btn"
          >
            <Download size={13} strokeWidth={1.85} aria-hidden="true" />
            <span>{exporting ? 'Exporting CSV...' : 'Export CSV'}</span>
          </button>
        </div>
      </div>
      </div>

      {/* Error Banners */}
      {error && (
        <div
          role="alert"
          className="p-4 rounded-[6px] bg-[var(--theme-danger-wash)] border border-[#E05252]/30 text-[color:var(--theme-danger)] text-xs font-semibold flex items-center justify-between"
        >
          <span>{error}</span>
          <button onClick={loadData} className="underline text-[11px] cursor-pointer">
            Retry
          </button>
        </div>
      )}
      {actionError && (
        <div
          role="alert"
          className="p-3 rounded-[6px] bg-[var(--theme-danger-wash)] border border-[#E05252]/30 text-[color:var(--theme-danger)] text-xs font-semibold"
        >
          {actionError}
        </div>
      )}

      {/* Missing Department warning for Managers */}
      {isManager && !user?.department && (
        <div
          role="alert"
          className="p-6 rounded-[8px] bg-[var(--theme-warning-wash)] border border-[#E8A020]/40 text-[color:var(--theme-warning)] text-sm font-medium"
        >
          Your account is not assigned to a department. In accordance with department-scoping rules (ALC-52),
          managers can only view telemetry and alerts for spaces owned by their department. Please contact an administrator.
        </div>
      )}

      {/* KPI Stat Cards */}
      {loading && <p role="status" className="sr-only">Loading analytics</p>}
      <div className="analytics-kpis grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4" aria-busy={loading}>
        {loading ? Array.from({ length: 4 }, (_, index) => (
          <div key={index} aria-hidden="true" className="analytics-kpi bg-[var(--theme-card)] shadow-card">
            <span className="motion-placeholder" />
            <span className="motion-placeholder !h-[28px]" />
            <span className="motion-placeholder" />
          </div>
        )) : <>
        <Reveal index={0} className="analytics-kpi bg-[var(--theme-card)] shadow-card">
          <span className="analytics-kpi-label">
            Overall booked ratio
          </span>
          <div className="flex items-baseline gap-2">
            <span className="analytics-kpi-value text-[color:var(--theme-ink)]">
              {overallBookedRatio === null ? 'N/A' : <AnimatedMetric value={overallBookedRatio} index={0} digits={Number.isInteger(overallBookedRatio) ? 0 : 1} suffix="%" />}
            </span>
          </div>
          <div className="analytics-kpi-track" aria-hidden="true">
            <div
              style={{ width: `${Math.min(overallBookedRatio || 0, 100)}%` }}
            />
          </div>
          <p className="analytics-kpi-note">Across operating windows</p>
        </Reveal>

        <Reveal index={1} className="analytics-kpi bg-[var(--theme-card)] shadow-card">
          <span className="analytics-kpi-label">
            Total booked hours
          </span>
          <div className="flex items-baseline gap-2">
            <span className="analytics-kpi-value text-[color:var(--theme-ink)]">
              <AnimatedMetric value={Number(totalBookedHours)} index={1} digits={1} suffix="h" />
            </span>
            <span className="analytics-kpi-unit">{metrics.length} {metrics.length === 1 ? 'space' : 'spaces'}</span>
          </div>
          <p className="analytics-kpi-note">Confirmed & completed intervals</p>
        </Reveal>

        <Reveal index={2} className="analytics-kpi bg-[var(--theme-card)] shadow-card">
          <span className="analytics-kpi-label">
            Active capacity alerts
          </span>
          <div className="flex items-baseline gap-2">
            <span className={`analytics-kpi-value ${activeAlertsCount > 0 ? 'text-[var(--ws-accent-ink)]' : 'text-[color:var(--theme-ink)]'}`}>
              {alertsUnavailable ? 'N/A' : alertsLoading ? '…' : <AnimatedMetric value={activeAlertsCount} index={2} />}
            </span>
          </div>
          <p className="analytics-kpi-note">Daily evaluation at 00:05 local time</p>
        </Reveal>

        <Reveal index={3} className="analytics-kpi bg-[var(--theme-card)] shadow-card">
          <span className="analytics-kpi-label">
            Peak demand space
          </span>
          <div className="flex items-baseline gap-2">
            <span className="analytics-kpi-resource">
              {peakDemandSpace ? peakDemandSpace.resource.name : '—'}
            </span>
          </div>
          <p className="analytics-kpi-note">
            {peakDemandSpace && peakDemandSpace.utilizationPercent !== null
              ? `Utilization rate: ${peakDemandSpace.utilizationPercent}% (${peakDemandSpace.scheduledMinutes} min)`
              : 'No booking demand recorded in period'}
          </p>
        </Reveal>
        </>}
      </div>

      {/* Main Analysis Grid */}
      <div className="analytics-report-grid grid grid-cols-12">
        <Reveal index={4} className="analytics-chart analytics-figure-card col-span-12 lg:col-span-8">
          <div>
            <h2 className="analytics-chart-title">Booking trends</h2>
            <p className="analytics-chart-note">Daily bookings over {reportDays[reportPeriod]} days through yesterday</p>
          </div>
          {!loading && trendPoints.length > 0 &&
            trendPoints.every(point => point.confirmedCount === 0 && point.completedCount === 0 && point.cancelledCount === 0) && (
              <p className="analytics-chart-note">No bookings started in this period.</p>
            )}
          <BookingTrendFigure points={trendPoints} loading={loading} />
        </Reveal>

        <Reveal index={5} className="analytics-chart analytics-figure-card col-span-12 lg:col-span-4">
          <div>
            <h2 className="analytics-chart-title">Booking status</h2>
            <p className="analytics-chart-note">Reservations by current status</p>
          </div>
          <BookingStatusFigure points={trendPoints} loading={loading} />
        </Reveal>

        <Reveal index={6} className="analytics-chart analytics-figure-card col-span-12 md:col-span-7">
          <div>
            <h2 className="analytics-chart-title">Bookings by weekday</h2>
            <p className="analytics-chart-note">Bookings grouped by start day</p>
          </div>
          <WeekdayFigure points={trendPoints} loading={loading} />
        </Reveal>

        <Reveal index={7} className="analytics-chart analytics-figure-card col-span-12 md:col-span-5">
          <div>
            <h2 className="analytics-chart-title">Most booked spaces</h2>
            <p className="analytics-chart-note">Top 6 by share of operating time booked</p>
          </div>
          <AnalyticsRanking metrics={metrics} loading={loading} />
        </Reveal>

        <div className="analytics-chart bg-[var(--theme-card)] shadow-card space-y-4 col-span-12 lg:col-span-8 lg:col-start-1 lg:row-start-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="analytics-chart-title text-[color:var(--theme-ink)]">
                Utilization by resource
              </h2>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="analytics-utilization-table w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] bg-[color-mix(in_srgb,var(--theme-page)_50%,transparent)]">
                  <th className="py-3 px-3.5 rounded-l-[4px]">Resource</th>
                  <th className="py-3 px-3.5">Department</th>
                  <th className="py-3 px-3.5">Operating time</th>
                  <th className="py-3 px-3.5">Booked minutes</th>
                  <th className="py-3 px-3.5">Utilization rate</th>
                  <th className="py-3 px-3.5 rounded-r-[4px]">Threshold</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[color-mix(in_srgb,var(--theme-border)_40%,transparent)]">
                {metrics.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center">
                      {loading ? 'Loading resources…' : error ? 'Utilization unavailable' : 'No resources matching the current scope'}
                    </td>
                  </tr>
                ) : (
                  metrics.map((m) => {
                    const threshold = m.resource.utilizationThreshold ?? 85;
                    // Match the server's strict comparison before rounding the displayed percentage.
                    const isExceeded = m.operatingMinutes > 0 &&
                      m.scheduledMinutes * 10000 > Math.round(threshold * 100) * m.operatingMinutes;
                    return (
                      <tr key={m.resource.id} className="hover:bg-[color-mix(in_srgb,var(--theme-page)_30%,transparent)] transition-colors">
                        <td className="py-3.5 px-3.5 font-semibold text-[color:var(--theme-ink)]">{m.resource.name}</td>
                        <td className="py-3.5 px-3.5">
                          {m.resource.department ? m.resource.department.name : 'Shared'}
                        </td>
                        <td className="py-3.5 px-3.5">{m.operatingMinutes} min</td>
                        <td className="py-3.5 px-3.5 text-[color:var(--theme-secondary)]">{m.scheduledMinutes} min</td>
                        <td className="py-3.5 px-3.5">
                          {m.utilizationPercent === null ? (
                            <span className="text-[color:var(--theme-secondary)] italic">N/A (0 min op)</span>
                          ) : (
                            <div className="flex items-center gap-2.5">
                              <span
                                className={`w-14 shrink-0 text-right font-bold ${
                                  isExceeded ? 'text-[#E8622A]' : 'text-[color:var(--theme-ink)]'
                                }`}
                              >
                                {m.utilizationPercent}%
                              </span>
                              <div className="w-24 shrink-0 h-2 bg-[var(--theme-page)] rounded-[4px] overflow-hidden">
                                <div
                                  style={{ width: `${Math.min(m.utilizationPercent, 100)}%` }}
                                  className={`h-full rounded-[4px] ${
                                    isExceeded ? 'bg-[#E8622A]' : 'bg-[var(--chart-confirmed)]'
                                  }`}
                                />
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-3.5 font-medium">
                          {threshold}%
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
        <div className="analytics-chart bg-[var(--theme-card)] shadow-card col-span-12 lg:col-span-4 lg:col-start-9 lg:row-start-3">
          <h2 className="analytics-chart-title">Capacity alerts</h2>
          <p className="analytics-chart-note">
            Booking thresholds over the last 7 complete days
          </p>

          <div className="analytics-alert-list" aria-busy={alertsLoading}>
            {alertsLoading ? (
              <p className="analytics-figure-empty">Loading capacity alerts…</p>
            ) : alertsUnavailable ? (
              <p className="analytics-figure-empty" role="alert">Could not load capacity alerts. Use Refresh to retry.</p>
            ) : alerts.length === 0 ? (
              <p className="analytics-alert-copy">No capacity alerts recorded for this scope.</p>
            ) : (
              <ul>
                {alerts.map((a) => (
                  <li key={a.id} className="analytics-alert-row transition-all" data-status={a.status}>
                    <div className="analytics-alert-summary">
                      <span className="analytics-alert-resource">{a.resource.name}</span>
                      <strong className="analytics-alert-rate">{a.utilizationPercent}%</strong>
                    </div>
                    <div className="analytics-alert-summary">
                      <span className="analytics-alert-status">{a.status}</span>
                      <span className="analytics-alert-copy">{a.threshold}% threshold</span>
                    </div>
                    <div className="analytics-alert-copy">
                      Window: {a.windowStart} – {a.windowEnd}
                    </div>
                    {a.status === 'RESOLVED' && a.resolutionReason && (
                      <div className="analytics-alert-copy">Resolved: {a.resolutionReason}</div>
                    )}
                    {a.status === 'OPEN' && (
                      <button
                        type="button"
                        onClick={() => handleAcknowledge(a.id)}
                        className="analytics-alert-action"
                      >
                        Acknowledge Alert
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
