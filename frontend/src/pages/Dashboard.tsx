import { WorkspaceSelect } from '@/components/layout/WorkspaceFields';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { useWorkspaceReducedMotion } from '@/lib/workspaceMotionPreference';
import { Link, useOutletContext } from 'react-router-dom';
import type { Resource, ResourceType } from '@/types/api';
import { getCurrentAvailability, listResources } from '@/services/resourceApi';
import { listBookings } from '@/services/bookingApi';
import { analyticsApi } from '@/services/analyticsApi';
import { BookingModal } from '@/components/booking/BookingModal';
import { Reveal } from '@/components/layout/WorkspaceMotion';
import { businessDate, businessTime, dateAfter, localBookingInstant } from '@/lib/bookingTime';
import { useAuth } from '@/context/AuthContext';
import { collectPages } from '@/lib/collectPages';
import { screenCache } from '@/lib/screenCache';
import { workspaceMotion } from '@/lib/workspaceMotion';

// Keep successful data during background refresh, but never reuse it across users or business dates.
function useDashboardQuery<T>(
  cacheKey: string,
  scope: string,
  revision: string,
  load: (active: () => boolean) => Promise<T>,
  enabled = true,
) {
  const [result, setResult] = useState<{ scope: string; data?: T; failed: boolean } | undefined>(() => {
    if (!enabled) return undefined;
    const cached = screenCache.get<T>(cacheKey);
    return cached !== undefined ? { scope, data: cached, failed: false } : undefined;
  });
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    load(() => active).then(data => {
      if (!active) return;
      screenCache.set(cacheKey, data);
      setResult({ scope, data, failed: false });
    }).catch(() => {
      if (active) setResult({ scope, failed: true });
    });
    return () => { active = false; };
  }, [cacheKey, scope, revision, load, enabled]);
  if (!enabled) return undefined;
  if (result?.scope === scope) return result;
  const cached = screenCache.get<T>(cacheKey);
  return cached !== undefined ? { scope, data: cached, failed: false } : undefined;
}

const loadDirectory = (active: () => boolean) =>
  collectPages(page => listResources({ page, size: 100, sort: 'name,asc' }, 'no-store'), active);
const loadAvailability = async () =>
  new Map((await getCurrentAvailability()).map(item => [item.resourceId, item.state]));

export const Dashboard: React.FC = () => {
  const { bookingRevision = 0, refreshRevision = 0 } = useOutletContext<{ bookingRevision?: number; refreshRevision?: number }>();
  const { user } = useAuth();
  const reduced = useWorkspaceReducedMotion();
  const canViewReports = user?.role === 'ADMIN' || (user?.role === 'MANAGER' && !!user.department);
  const [localRevision, setLocalRevision] = useState(0);

  const [chosenSpaceId, setSelectedSpaceId] = useState('');
  const [filterType, setFilterType] = useState<string>('ALL');

  // State: Quick Reservation Form
  const [quickDate, setQuickDate] = useState<string>(() => businessDate());
  const [quickTime, setQuickTime] = useState<string>('14:00');
  const [selectedDuration, setSelectedDuration] = useState<string>('1h');

  const [currentTime, setCurrentTime] = useState<Date>(() => new Date());
  const today = businessDate(currentTime);

  // State: Local Booking Modal for preselected space
  const [reservation, setReservation] = useState<{
    resourceId: string; date?: string; start?: string; end?: string;
  } | null>(null);

  const refresh = useCallback(() => {
    setCurrentTime(new Date());
    setLocalRevision(value => value + 1);
  }, []);
  useEffect(() => {
    const refreshVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    const timer = setInterval(refreshVisible, 30_000);
    document.addEventListener('visibilitychange', refreshVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshVisible);
    };
  }, [refresh]);

  const scope = JSON.stringify([user?.id, user?.role, user?.department?.id, today]);
  const revision = `${bookingRevision}/${refreshRevision}/${localRevision}`;
  const directory = useDashboardQuery(`dashboard:directory:${scope}`, scope, revision, loadDirectory);
  const availability = useDashboardQuery(`dashboard:availability:${scope}`, scope, revision, loadAvailability);
  const bookings = useDashboardQuery(`dashboard:bookings:${scope}`, scope, revision, useCallback((active: () => boolean) => {
    const from = localBookingInstant(today, '00:00');
    const to = localBookingInstant(dateAfter(today, 1), '00:00');
    return collectPages(page => listBookings({ from, to, status: 'CONFIRMED', page, size: 100 }), active);
  }, [today]));
  const period = useMemo(() => ({ from: dateAfter(today, -6), to: dateAfter(today, 1) }), [today]);
  const utilization = useDashboardQuery(`dashboard:utilization:${scope}`, scope, revision, useCallback(async () => {
    const report = await analyticsApi.getUtilization(period);
    const values = report.metrics.flatMap(m => m.utilizationPercent == null ? [] : [m.utilizationPercent]);
    return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
  }, [period]), canViewReports);
  const trends = useDashboardQuery(`dashboard:trends:${scope}`, scope, revision, useCallback(async () =>
    (await analyticsApi.getBookingTrends(period)).points, [period]), canViewReports);

  const loadingResources = !directory;
  const resources = useMemo(() => directory?.data ?? [], [directory]);
  const selectedSpace = resources.find(r => r.id === chosenSpaceId) ?? resources[0];
  const selectedSpaceId = selectedSpace?.id ?? '';
  const todayBookings = useMemo(() => bookings?.data ?? [], [bookings]);
  const utilizationPercent = utilization?.data;
  const trendPoints = useMemo(() => trends?.data ?? [], [trends]);
  const incompleteAvailability = !!availability?.data && resources.some(r => !availability.data?.has(r.id));
  const errors = [
    directory?.failed && 'workspaces',
    (availability?.failed || incompleteAvailability) && 'availability',
    bookings?.failed && 'bookings',
    utilization?.failed && 'utilization',
    trends?.failed && 'trends',
  ].filter(Boolean);
  const hasAvailability = directory?.data && availability?.data && !incompleteAvailability;
  const liveState = (r: Resource) => r.status === 'AVAILABLE' ? availability?.data?.get(r.id) : r.status;
  const canSchedule = (r?: Resource) => r?.status === 'AVAILABLE' && liveState(r) !== 'SUSPENDED';
  const availableCount = resources.filter(r => liveState(r) === 'AVAILABLE').length;
  const totalCount = resources.length;
  const unavailableCount = totalCount - availableCount;
  const readyPercent = totalCount ? Math.round((availableCount / totalCount) * 100) : 0;
  const hasBookings = directory?.data && bookings?.data;
  const bookingScope = user?.role === 'ADMIN' ? 'All' : user?.role === 'MANAGER' && user.department ? 'Department' : 'Mine';
  const bookingPlaceholder = directory?.failed || bookings?.failed ? 'Unavailable' : 'Loading bookings…';

  // Calculations: Active Occupancy Now
  const { activeOccupants, activeReservationsCount, occupancyPercent } = useMemo(() => {
    const nowMs = currentTime.getTime();
    const active = todayBookings.filter((b) => {
      const s = new Date(b.startTime).getTime();
      const e = new Date(b.endTime).getTime();
      return s <= nowMs && e > nowMs;
    });
    const occupants = active.reduce((sum, b) => sum + (b.resource?.capacity || 1), 0);
    const totalCap = resources.reduce((sum, r) => sum + (r.capacity || 1), 0) || 1;
    const pct = Math.min(100, Math.round((occupants / totalCap) * 100));
    return {
      activeOccupants: occupants,
      activeReservationsCount: active.length,
      occupancyPercent: pct,
    };
  }, [todayBookings, currentTime, resources]);

  // Calculations: Telemetry for selected space
  const currentTelemetry = useMemo(() => {
    if (!selectedSpace) {
      return {
        nextBooking: 'No space selected',
        todayCount: 0,
        lastBooked: 'None',
      };
    }

    const spaceBookings = todayBookings
      .filter((b) => b.resource?.id === selectedSpace.id)
      .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());

    const nowMs = currentTime.getTime();
    const upcoming = spaceBookings.find((b) => new Date(b.endTime).getTime() > nowMs);

    let nextBooking = 'No upcoming bookings today';
    if (upcoming) {
      const isOngoing = new Date(upcoming.startTime).getTime() <= nowMs;
      const startDisplay = isOngoing ? 'Now' : businessTime(upcoming.startTime);
      const endDisplay = businessTime(upcoming.endTime);
      const userName = upcoming.user?.fullName || 'User';
      nextBooking = `${startDisplay} – ${endDisplay} · ${userName}`;
    }

    const past = spaceBookings.filter((b) => new Date(b.startTime).getTime() <= nowMs);
    let lastBooked = 'No recent activity';
    if (past.length > 0) {
      const last = past[past.length - 1];
      const diffMins = Math.max(1, Math.round((nowMs - new Date(last.startTime).getTime()) / 60000));
      if (diffMins < 60) {
        lastBooked = diffMins === 1 ? 'Just now' : `${diffMins} mins ago`;
      } else {
        const hours = Math.round(diffMins / 60);
        lastBooked = `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
      }
    } else if (spaceBookings.length > 0) {
      lastBooked = 'Scheduled today';
    }

    return {
      nextBooking,
      todayCount: spaceBookings.length,
      lastBooked,
    };
  }, [selectedSpace, todayBookings, currentTime]);

  // Workplace Directory Filter
  const filteredResources = useMemo(() => {
    return resources.filter((r) => {
      if (filterType === 'ALL') return true;
      if (filterType === 'POD') {
        return (
          r.type === ('POD' as ResourceType) ||
          r.name.toLowerCase().includes('pod') ||
          r.name.toLowerCase().includes('booth')
        );
      }
      return r.type === filterType;
    });
  }, [resources, filterType]);

  // Handler: Open modal for booking
  const handleOpenBooking = (resourceId: string, quick = false) => {
    if (!quick) {
      setReservation({ resourceId });
      return;
    }
    const date = quickDate < today ? today : quickDate;
    const start = localBookingInstant(date, quickTime);
    const minutes = selectedDuration === '30m' ? 30 : parseInt(selectedDuration, 10) * 60;
    const end = new Date(Date.parse(start) + minutes * 60_000).toISOString();
    setReservation({ resourceId, date, start, end });
  };

  // Status Badges
  const getStatusBadge = (status?: string) => {
    switch (status) {
      case 'AVAILABLE':
        return {
          bg: 'bg-[var(--theme-success-wash)]',
          text: 'text-[color:var(--theme-success)]',
          dot: 'bg-[#4CAF7D]',
          label: 'Available',
        };
      case undefined:
        return {
          bg: 'bg-[var(--theme-page)]', text: 'text-[color:var(--theme-muted)]',
          dot: 'bg-[var(--theme-muted)]', label: availability ? 'Unknown' : 'Loading…',
        };
      default:
        return {
          bg: 'bg-[var(--theme-danger-wash)]',
          text: 'text-[color:var(--theme-danger)]',
          dot: 'bg-[#E05252]',
          label: status === 'SUSPENDED' ? 'Suspended' : status === 'CLOSED' ? 'Closed' : 'Booked',
        };
    }
  };

  const getZoneInfo = (resource: Resource) => {
    const building = resource.zone?.building || 'Alloca Space';
    const floor = resource.zone?.floor ? resource.zone.floor.replace('Level ', 'L') : 'L1';
    return `${building} · ${floor}`;
  };

  // Formatted date & time for header
  const headerDateStr = useMemo(() => {
    const datePart = new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      timeZone: 'Asia/Ho_Chi_Minh',
    }).format(currentTime);
    const timePart = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Ho_Chi_Minh',
    }).format(currentTime);
    return `${datePart} · ${timePart}`;
  }, [currentTime]);

  const headerLocationStr = useMemo(() => {
    if (!selectedSpace?.zone) return 'All workspaces';
    return `${selectedSpace.zone.building} · ${selectedSpace.zone.floor}`;
  }, [selectedSpace]);

  // Dynamic quick days
  const quickDays = useMemo(() => {
    return [0, 1, 2, 3, 4].map((offset) => {
      const d = dateAfter(today, offset);
      const dateObj = new Date(`${d}T00:00:00+07:00`);
      const formatted = new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        timeZone: 'Asia/Ho_Chi_Minh',
      }).format(dateObj);
      const label = offset === 0 ? `Today (${formatted})` : offset === 1 ? `Tomorrow (${formatted})` : formatted;
      return { value: d, label };
    });
  }, [today]);

  // SVG Line Chart Calculation for Weekly Frequency
  const { chartPath, chartAreaPath, avgFrequency } = useMemo(() => {
    const counts = trendPoints.map((p) => (p.confirmedCount || 0) + (p.completedCount || 0));
    const padded = counts.length >= 7 ? counts.slice(-7) : [...Array(7 - counts.length).fill(0), ...counts];
    const maxVal = Math.max(...padded, 1);
    const avg = Math.round(padded.reduce((a, b) => a + b, 0) / padded.length);

    // Map to width=200, height=55 (from x=10 to x=210, y=70 to y=15)
    const pts = padded.map((c, i) => {
      const x = 10 + i * (200 / 6);
      const y = 70 - (c / maxVal) * 55;
      return { x, y };
    });

    if (pts.length === 0) {
      return {
        chartPath: 'M 10 70 L 210 70',
        chartAreaPath: 'M 10 70 L 210 70 L 210 80 L 10 80 Z',
        avgFrequency: 0,
      };
    }

    let dLine = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1];
      const curr = pts[i];
      const cx1 = prev.x + (curr.x - prev.x) / 2;
      const cy1 = prev.y;
      const cx2 = prev.x + (curr.x - prev.x) / 2;
      const cy2 = curr.y;
      dLine += ` C ${cx1} ${cy1}, ${cx2} ${cy2}, ${curr.x} ${curr.y}`;
    }

    const dArea = `${dLine} L 210 80 L 10 80 Z`;
    return {
      chartPath: dLine,
      chartAreaPath: dArea,
      avgFrequency: avg,
    };
  }, [trendPoints]);

  return (
    <div className="w-full min-h-dvh bg-[var(--theme-page)] px-0 sm:px-8 py-6 space-y-6">
      {/* Top Editorial Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-4 border-b border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)]">
        <div>
          <span className="text-[10px] uppercase font-[500] text-[color:var(--theme-secondary)] tracking-[0.08em] block mb-1">
            Spatial Management & Architectural Grid
          </span>
          <h1 className="text-[48px] font-[300] text-[color:var(--theme-ink)] tracking-[0.06em] leading-none font-editorial">
            Office space
          </h1>
        </div>

        {/* Date & Location Badges */}
        <div className="flex items-center gap-3 text-[13px] font-[400] text-[color:var(--theme-muted)]">
          <span className="bg-[var(--theme-card)] px-3.5 py-1.5 rounded-[4px] shadow-sm text-[color:var(--theme-ink)] font-medium border-0">
            {headerDateStr}
          </span>
          <span className="bg-[var(--theme-card)] px-3.5 py-1.5 rounded-[4px] shadow-sm text-[color:var(--theme-ink)] font-medium border-0">
            {headerLocationStr}
          </span>
        </div>
      </div>

      {errors.length > 0 && (
        <div role="alert" className="p-3 bg-[var(--theme-danger-wash)] border border-[var(--theme-border)] text-[color:var(--theme-danger)] text-xs rounded-md">
          Could not load {errors.join(', ')}. <button type="button" className="underline font-semibold" onClick={refresh}>Retry</button>
        </div>
      )}

      {/* Asymmetric 3-Panel Layout */}
      <div className="flex flex-col xl:flex-row items-stretch gap-6 w-full">
        {/* ========================================================= */}
        {/* LEFT PANEL: Quick Reservation, Metrics                   */}
        {/* ========================================================= */}
        <div className="w-full xl:w-[320px] 2xl:w-[340px] shrink-0 flex flex-col gap-6">
          {/* 1. Quick Reservation Form Card */}
          <div className="bg-[var(--theme-card)] rounded-[8px] p-4 sm:p-5 shadow-sm space-y-4 border-0">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase font-[500] text-[color:var(--theme-secondary)] tracking-[0.08em]">
                Quick Reservation
              </span>
              <span className="w-2 h-2 rounded-[2px] bg-[var(--theme-secondary)]" />
            </div>

            <div className="space-y-3.5">
              {/* Space Selector */}
              <div>
                <label className="block text-[11px] font-[400] text-[color:var(--theme-muted)] mb-1">
                  Selected Space
                </label>
                <WorkspaceSelect aria-label="Selected space"
                  value={selectedSpaceId}
                  onChange={(e) => setSelectedSpaceId(e.target.value)}
                  disabled={loadingResources || resources.length === 0}
                  className="w-full h-10 px-3 rounded-[6px] bg-[color-mix(in_srgb,var(--theme-page)_60%,transparent)] text-xs font-semibold text-[color:var(--theme-ink)] border-0 focus:ring-1 focus:ring-[var(--theme-secondary)] focus:outline-none disabled:opacity-50"
                >
                  {resources.length === 0 ? (
                    <option value="">{loadingResources ? 'Loading spaces...' : directory?.failed ? 'Spaces unavailable' : 'No spaces available'}</option>
                  ) : (
                    resources.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.type} · Cap {r.capacity})
                      </option>
                    ))
                  )}
                </WorkspaceSelect>
              </div>

              {/* Day & Time Row */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-[400] text-[color:var(--theme-muted)] mb-1">
                    Day
                  </label>
                  <WorkspaceSelect aria-label="Start date"
                    value={quickDate < today ? today : quickDate}
                    onChange={(e) => setQuickDate(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-[6px] bg-[color-mix(in_srgb,var(--theme-page)_60%,transparent)] text-xs font-medium text-[color:var(--theme-ink)] border-0 focus:ring-1 focus:ring-[var(--theme-secondary)] focus:outline-none"
                  >
                    {quickDays.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.label}
                      </option>
                    ))}
                  </WorkspaceSelect>
                </div>

                <div>
                  <label className="block text-[11px] font-[400] text-[color:var(--theme-muted)] mb-1">
                    Time Window
                  </label>
                  <WorkspaceSelect aria-label="Start time"
                    value={quickTime}
                    onChange={(e) => setQuickTime(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-[6px] bg-[color-mix(in_srgb,var(--theme-page)_60%,transparent)] text-xs font-medium text-[color:var(--theme-ink)] border-0 focus:ring-1 focus:ring-[var(--theme-secondary)] focus:outline-none"
                  >
                    <option value="08:00">08:00 AM</option>
                    <option value="09:00">09:00 AM</option>
                    <option value="10:00">10:00 AM</option>
                    <option value="11:00">11:00 AM</option>
                    <option value="13:00">01:00 PM</option>
                    <option value="14:00">02:00 PM</option>
                    <option value="15:00">03:00 PM</option>
                    <option value="16:00">04:00 PM</option>
                    <option value="17:00">05:00 PM</option>
                  </WorkspaceSelect>
                </div>
              </div>

              {/* Duration Buttons */}
              <div>
                <label className="block text-[11px] font-[400] text-[color:var(--theme-muted)] mb-1.5">
                  Duration
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {['30m', '1h', '2h', '4h'].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setSelectedDuration(d)}
                      className={`py-1.5 rounded-[6px] text-xs font-semibold transition-all cursor-pointer ${
                        selectedDuration === d
                          ? 'bg-[var(--theme-solid)] text-[color:var(--theme-solid-text)] shadow-xs'
                          : 'bg-[color-mix(in_srgb,var(--theme-page)_60%,transparent)] text-[color:var(--theme-muted)] hover:text-[color:var(--theme-ink)]'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              {/* Confirm Allocation Button */}
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => handleOpenBooking(selectedSpaceId, true)}
                  disabled={!canSchedule(selectedSpace)}
                  className="w-auto px-8 py-2.5 rounded-full bg-[#D97757] text-[#242424] text-xs font-[500] hover:bg-[#C56546] shadow-sm hover:shadow transition-all cursor-pointer disabled:opacity-50"
                >
                  Confirm Allocation
                </button>
              </div>
            </div>
          </div>

          {/* 2. Stacked Metric Card: Available Spaces */}
          <div className="bg-[var(--theme-card)] rounded-[8px] p-4 sm:p-5 shadow-sm space-y-3 border-0">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase font-[500] text-[color:var(--theme-secondary)] tracking-[0.08em]">
                Available Spaces
              </span>
              <span className="text-[13px] font-[400] text-[color:var(--theme-muted)]">
                {hasAvailability ? `${readyPercent}% ready` : '—'}
              </span>
            </div>

            {!hasAvailability ? <div className="min-h-24 text-sm text-[color:var(--theme-muted)]">
              {directory?.failed || availability?.failed || incompleteAvailability ? 'Availability unavailable' : 'Loading availability…'}
            </div> : <>
              <div className="flex items-baseline gap-2">
                <span className="text-[56px] font-bold text-[color:var(--theme-ink)] leading-none tracking-tight">
                  {availableCount}
                </span>
                <span className="text-[13px] font-[400] text-[color:var(--theme-muted)]">
                  / {totalCount} workspaces
                </span>
              </div>

              {/* Warm Gray Progress Bar: #D4CFC9 */}
              <div className="pt-2">
                <div className="w-full h-2 bg-[var(--theme-page)] rounded-[4px] overflow-hidden flex">
                  <div
                    className="h-full bg-[var(--theme-track)] rounded-[4px]"
                    style={{ width: `${readyPercent}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[13px] font-[400] text-[color:var(--theme-muted)] mt-2">
                  <span>Free: {availableCount} {availableCount === 1 ? 'unit' : 'units'}</span>
                  <span>Unavailable: {unavailableCount} {unavailableCount === 1 ? 'unit' : 'units'}</span>
                </div>
              </div>
            </>}
          </div>

          {/* 3. Stacked Metric Card: Utilization Rate */}
          {canViewReports && <Link
            to="/analytics"
            className="bg-[var(--theme-card)] rounded-[8px] p-4 sm:p-5 shadow-sm flex items-center justify-between border-0 hover:bg-[var(--theme-subtle)] transition-colors group cursor-pointer"
          >
            <div className="space-y-2">
              <span className="text-[10px] uppercase font-[500] text-[color:var(--theme-secondary)] tracking-[0.08em] block group-hover:text-[#D97757] transition-colors">
                Utilization Rate →
              </span>
              <div className="text-[52px] font-bold text-[color:var(--theme-ink)] leading-none tracking-tight">
                {utilizationPercent != null ? `${utilizationPercent}%` : '—'}
              </div>
              <p className="text-[13px] font-[400] text-[color:var(--theme-muted)] flex items-center gap-1">
                <span>{!utilization ? 'Loading utilization…' : utilization.failed ? 'Unavailable' :
                  utilizationPercent == null ? 'No operating hours' : 'Past 7 days avg'}</span>
              </p>
            </div>

            {/* Donut Ring Chart with Warm Brown #A89880 */}
            {utilizationPercent != null && <div className="w-20 h-20 relative flex items-center justify-center shrink-0">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
                <path
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  fill="none"
                  stroke="#F0EDE8"
                  strokeWidth="3.5"
                />
                <path
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  fill="none"
                  stroke="#A89880"
                  strokeDasharray={`${utilizationPercent}, 100`}
                  strokeLinecap="round"
                  strokeWidth="3.8"
                />
              </svg>
            </div>}
          </Link>}
        </div>

        {/* ========================================================= */}
        {/* CENTER PANEL: REFINED RESOURCE CARD DIRECTORY             */}
        {/* ========================================================= */}
        <div className="w-full xl:flex-1 min-w-0 shrink-0 flex flex-col">
          <div className="bg-[var(--theme-card)] rounded-[8px] p-4 sm:p-5 shadow-sm h-full flex flex-col justify-between border-0 min-h-[660px] space-y-4">
            {/* Header: Title and Type Filter Segmented Control */}
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)]">
                <div>
                  <span className="text-[10px] uppercase font-[500] text-[color:var(--theme-secondary)] tracking-[0.08em] block">
                    Workplace Directory
                  </span>
                  <h2 className="text-xl font-light text-[color:var(--theme-ink)] tracking-wide mt-0.5 font-editorial">
                    Available Workspaces
                  </h2>
                </div>

                <span className="text-[12px] font-[500] text-[color:var(--theme-muted)] bg-[var(--theme-page)] px-2.5 py-1 rounded-[6px]">
                  {filteredResources.length} {filteredResources.length === 1 ? 'space' : 'spaces'}
                </span>
              </div>

              {/* Segmented Filter Control */}
              <div className="pt-3">
                <div className="grid grid-cols-2 sm:inline-flex sm:flex-wrap p-1 bg-[var(--theme-page)] rounded-[8px] gap-1">
                  {[
                    { key: 'ALL', label: 'All Spaces' },
                    { key: 'ROOM', label: 'Meeting Rooms' },
                    { key: 'POD', label: 'Pods' },
                    { key: 'DESK', label: 'Desks' },
                  ].map((tab) => (
                    <button
                      key={tab.key}
                      onClick={() => setFilterType(tab.key)}
                      className={`min-h-11 sm:min-h-0 px-1 sm:px-3 py-1.5 rounded-[6px] text-xs font-medium sm:whitespace-nowrap transition-all cursor-pointer ${
                        filterType === tab.key
                          ? 'bg-[var(--theme-input)] text-[color:var(--theme-ink)] shadow-xs'
                          : 'text-[color:var(--theme-muted)] hover:text-[color:var(--theme-ink)] hover:bg-white/50'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Responsive Resource Card Grid: auto-fit prevents column overlap on medium screens */}
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(220px,100%),1fr))] gap-3 flex-1 content-start py-1">
              {filteredResources.map((resource) => {
                const isSelected = selectedSpaceId === resource.id;
                const state = liveState(resource);
                const badge = getStatusBadge(state);
                const actionLabel = state === 'AVAILABLE' ? 'Book now' : 'View times';

                return (
                  <div
                    key={resource.id}
                    onClick={() => setSelectedSpaceId(resource.id)}
                    className={`p-4 min-w-0 min-h-[145px] rounded-[8px] bg-[var(--theme-input)] transition-all duration-150 flex flex-col justify-between border cursor-pointer ${
                      isSelected
                        ? 'border-[var(--theme-ink)] ring-1 ring-[var(--theme-ink)] shadow-sm'
                        : 'border-[color-mix(in_srgb,var(--theme-border)_80%,transparent)] hover:border-[var(--theme-track)] hover:shadow-xs'
                    }`}
                  >
                    <div className="space-y-2">
                      {/* Name & Status Badge */}
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <h3
                          title={resource.name}
                          className="text-[14px] font-[600] text-[color:var(--theme-ink)] leading-snug line-clamp-2 break-words flex-1 min-w-0"
                        >
                          {resource.name}
                        </h3>
                        {/* Refined Status Pill with Status Dot */}
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-[500] shrink-0 tracking-wide ${badge.bg} ${badge.text}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                          {badge.label}
                        </span>
                      </div>

                      {/* Card Action Row */}
                      <div className="pt-3 mt-2 border-t border-[color-mix(in_srgb,var(--theme-border)_40%,transparent)] flex items-center justify-between">
                        <span className="text-[11px] text-[color:var(--theme-secondary)] font-normal truncate max-w-[130px]">
                          {getZoneInfo(resource)}
                        </span>
                        {!canSchedule(resource) ? (
                          <button
                            disabled
                            onClick={(e) => e.stopPropagation()}
                            className="px-3.5 py-1.5 rounded-[6px] bg-[var(--theme-subtle)] text-[color:var(--theme-secondary)] border border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] text-xs font-normal cursor-not-allowed"
                          >
                            Unavailable
                          </button>
                        ) : isSelected ? (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenBooking(resource.id);
                            }}
                            className="px-3.5 py-1.5 rounded-[6px] bg-[#D97757] text-[#242424] hover:bg-[#C56546] text-xs font-medium transition-all shadow-xs cursor-pointer"
                          >
                            {actionLabel}
                          </button>
                        ) : (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenBooking(resource.id);
                            }}
                            className="px-3.5 py-1.5 rounded-[6px] bg-[var(--theme-input)] hover:bg-[#242424] text-[color:var(--theme-ink)] hover:text-white border border-[var(--theme-border)] hover:border-[var(--theme-ink)] text-xs font-medium transition-all shadow-xs cursor-pointer"
                          >
                            {actionLabel}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Bottom Summary Bar */}
            <div className="pt-3 border-t border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] flex items-center justify-between text-[12px] font-[400] text-[color:var(--theme-muted)]">
              <div className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#242424]"></span>
                <span>
                  Selected:{' '}
                  <strong className="text-[color:var(--theme-ink)] font-medium">
                    {selectedSpace ? selectedSpace.name : 'None'}
                  </strong>
                </span>
              </div>
              <span>
                Capacity: {selectedSpace?.capacity ?? '—'}{' '}
                {selectedSpace?.capacity === 1 ? 'seat' : 'seats'}
              </span>
            </div>
          </div>
        </div>

        {/* ========================================================= */}
        {/* RIGHT PANEL: Live Occupancy, Space Telemetry, Trends     */}
        {/* ========================================================= */}
        <div className="w-full xl:w-[320px] 2xl:w-[340px] shrink-0 flex flex-col gap-6">
          {/* 1. Live Occupancy Card */}
          <div className="bg-[var(--theme-card)] rounded-[8px] p-4 sm:p-5 shadow-sm space-y-2 border-0">
            <span className="text-[10px] uppercase font-[500] text-[color:var(--theme-secondary)] tracking-[0.08em] block">
              Reserved capacity · {bookingScope}
            </span>
            {!hasBookings ? <div className="min-h-24 text-sm text-[color:var(--theme-muted)]">{bookingPlaceholder}</div> : <>
              <div className="flex items-baseline gap-2">
                <span className="text-[56px] font-bold text-[color:var(--theme-ink)] leading-none tracking-tight">
                  {activeOccupants}
                </span>
                <span className="text-[13px] font-[400] text-[color:var(--theme-muted)]">reserved seats</span>
              </div>
              <p className="text-[13px] font-[400] text-[color:var(--theme-muted)]">
                Active reservations: <span className="font-bold text-[color:var(--theme-ink)]">{activeReservationsCount}</span> ({occupancyPercent}% capacity)
              </p>
              {/* Capacity Gauge */}
              <div className="pt-2">
                <div className="w-full h-1.5 bg-[var(--theme-page)] rounded-[4px] overflow-hidden">
                  <div
                    className="h-full bg-[var(--theme-track)] rounded-[4px]"
                    style={{ width: `${occupancyPercent}%` }}
                  />
                </div>
              </div>
            </>}
          </div>

          {/* 2. Space Telemetry Panel */}
          <div className="bg-[var(--theme-card)] rounded-[8px] p-4 sm:p-5 shadow-sm space-y-3.5 border-0">
            <div className="flex items-center justify-between pb-2 border-b border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)]">
              <span className="text-[10px] uppercase font-[500] text-[color:var(--theme-secondary)] tracking-[0.08em]">
                Space Telemetry · {bookingScope}
              </span>
              <span className="text-xs font-semibold text-[color:var(--theme-ink)] px-2.5 py-0.5 rounded-[4px] bg-[var(--theme-page)]">
                {selectedSpace ? selectedSpace.type : 'NONE'}
              </span>
            </div>

            <div>
              <h3 className="text-[15px] font-[600] text-[color:var(--theme-ink)]">
                {selectedSpace?.name ?? (directory?.failed ? 'Workspace unavailable' : loadingResources ? 'Loading workspace…' : 'Select a workspace')}
              </h3>
              <p className="text-[13px] font-[400] text-[color:var(--theme-muted)] mt-0.5">
                Capacity: {selectedSpace?.capacity ?? '—'}{' '}
                {selectedSpace?.capacity === 1 ? 'seat' : 'seats'} ·{' '}
                {selectedSpace?.zone?.building || '—'}
              </p>
            </div>

            {/* Operational Telemetry Fields */}
            <div className="space-y-2 pt-1">
              {/* Next Booking */}
              <div className="p-3 rounded-[6px] bg-[color-mix(in_srgb,var(--theme-page)_60%,transparent)]">
                <span className="text-[11px] font-[400] text-[color:var(--theme-muted)] block">
                  Next booking
                </span>
                <span className="text-[13px] font-[500] text-[color:var(--theme-ink)] mt-0.5 block truncate">
                  {hasBookings ? currentTelemetry.nextBooking : bookingPlaceholder}
                </span>
              </div>

              {/* Row: Today's bookings count & Last booked */}
              <div className="grid grid-cols-2 gap-2">
                <div className="p-3 rounded-[6px] bg-[color-mix(in_srgb,var(--theme-page)_60%,transparent)]">
                  <span className="text-[11px] font-[400] text-[color:var(--theme-muted)] block">
                    Today's bookings
                  </span>
                  <span className="text-[13px] font-[600] text-[color:var(--theme-ink)] mt-0.5 block">
                    {hasBookings ? `${currentTelemetry.todayCount} reservations` : '—'}
                  </span>
                </div>
                <div className="p-3 rounded-[6px] bg-[color-mix(in_srgb,var(--theme-page)_60%,transparent)]">
                  <span className="text-[11px] font-[400] text-[color:var(--theme-muted)] block">
                    Last booked
                  </span>
                  <span className="text-[13px] font-[500] text-[color:var(--theme-ink)] mt-0.5 block truncate">
                    {hasBookings ? currentTelemetry.lastBooked : '—'}
                  </span>
                </div>
              </div>
            </div>

            {/* Book this Space Button */}
            <button
              onClick={() => handleOpenBooking(selectedSpaceId)}
              disabled={!canSchedule(selectedSpace)}
              className="w-full py-2.5 rounded-[6px] border border-[#D97757] text-[#D97757] bg-transparent hover:bg-[#D97757] hover:text-white transition-all text-xs font-[500] cursor-pointer shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Book this Space
            </button>
          </div>

          {/* 3. Frequency Chart */}
          {canViewReports && <Reveal index={2} className="bg-[var(--theme-card)] rounded-[8px] p-4 sm:p-5 shadow-sm space-y-3 border-0">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase font-[500] text-[color:var(--theme-secondary)] tracking-[0.08em]">
                Weekly Frequency
              </span>
              <span className="text-[13px] font-[400] text-[color:var(--theme-muted)]">
                {!trends ? 'Loading trends' : trends.failed ? 'Unavailable' : !trendPoints.length ? 'No data' : <>Avg {avgFrequency} / day</>}
              </span>
            </div>

            {/* Smooth SVG Line Chart */}
            <div className="h-32 w-full pt-2" aria-busy={!trends}>
              {!trendPoints.length ? <div aria-hidden="true" className="h-full rounded-lg bg-[var(--theme-page)]" /> :
              <svg key={chartPath} viewBox="0 0 220 85" className="w-full h-full overflow-visible">
                <defs>
                  <linearGradient id="warmBrownGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#A89880" stopOpacity="0.25" />
                    <stop offset="100%" stopColor="#A89880" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                {/* Area under curve */}
                <motion.path d={chartAreaPath} fill="url(#warmBrownGrad)"
                  initial={reduced || !trendPoints.length ? false : { opacity: 0 }} animate={{ opacity: 1 }}
                  transition={{ duration: workspaceMotion.micro, delay: workspaceMotion.card + workspaceMotion.chart, ease: workspaceMotion.enterEase }} />
                {/* Smooth Curve */}
                <motion.path
                  d={chartPath}
                  initial={reduced || !trendPoints.length ? false : { pathLength: 0 }} animate={{ pathLength: 1 }}
                  transition={{ duration: workspaceMotion.chart, delay: workspaceMotion.card, ease: workspaceMotion.enterEase }}
                  fill="none"
                  stroke="#A89880"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
              </svg>}
            </div>

            <div className="flex items-center justify-between text-[10px] uppercase font-bold text-[color:var(--theme-secondary)] pt-2 border-t border-[color-mix(in_srgb,var(--theme-border)_40%,transparent)] tracking-wider">
              {trendPoints.slice(-7).map(point => (
                <span key={point.date}>{new Date(point.date + 'T00:00:00+07:00')
                  .toLocaleDateString('en-US', { weekday: 'short', timeZone: 'Asia/Ho_Chi_Minh' })}</span>
              ))}
            </div>
          </Reveal>}
        </div>
      </div>

      {/* Local Booking Modal pre-filled with selected space */}
      <BookingModal
        isOpen={reservation !== null}
        resources={resources}
        initialResourceId={reservation?.resourceId}
        initialDate={reservation?.date}
        initialStartTime={reservation?.start}
        initialEndTime={reservation?.end}
        onClose={() => setReservation(null)}
        onBookingSuccess={refresh}
      />
    </div>
  );
};
