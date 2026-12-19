import { WorkspaceDate, WorkspaceSelect } from '@/components/layout/WorkspaceFields';
import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookingModal } from '@/components/booking/BookingModal';
import { FloorMapViewer } from '@/components/map/FloorMapViewer';
import { ApiError } from '@/lib/api';
import { businessDate, dateAfter, localBookingInstant } from '@/lib/bookingTime';
import {
  checkZoneMapIntervalAvailability,
  getZoneMapDailyAvailability,
  listResources,
  listZones,
  Page,
} from '@/services/resourceApi';
import {
  Resource,
  ResourceStatus,
  ResourceType,
  Zone,
  ZoneMapDailyAvailability,
  ZoneMapIntervalAvailability,
} from '@/types/api';

const PAGE_SIZE = 10;
const EMPTY_RESOURCES: Resource[] = [];

type TypeFilter = 'ALL' | ResourceType;
type StatusFilter = 'ALL' | Exclude<ResourceStatus, 'DELETED'>;

interface ListResult {
  key: string;
  page: Page<Resource> | null;
  error: string | null;
}

const HALF_HOUR_TIMES: string[] = Array.from({ length: 48 }, (_, index) => {
  const hour = String(Math.floor(index / 2)).padStart(2, '0');
  const minute = index % 2 === 0 ? '00' : '30';
  return `${hour}:${minute}`;
});

const timeToMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

export const FindResource: React.FC = () => {
  const navigate = useNavigate();

  const [viewMode, setViewMode] = useState<'map' | 'list'>('list');
  const [selectedResourceId, setSelectedResourceId] = useState<string>('');
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [isBookingOpen, setIsBookingOpen] = useState<boolean>(false);

  // List filters
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [zoneFilter, setZoneFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [zones, setZones] = useState<Zone[]>([]);
  const [pageNumber, setPageNumber] = useState(0);
  const [listResult, setListResult] = useState<ListResult | null>(null);

  // Map state (ALC-56, ALC-57)
  const [selectedZoneId, setSelectedZoneId] = useState<string>('');
  const [mapDate, setMapDate] = useState<string>(() => businessDate());
  const [mapStartTime, setMapStartTime] = useState<string>('');
  const [mapEndTime, setMapEndTime] = useState<string>('');
  const [mapResult, setMapResult] = useState<{
    key: string;
    resources: Resource[];
    daily: ZoneMapDailyAvailability | null;
    interval: ZoneMapIntervalAvailability | null;
    error: string | null;
  } | null>(null);

  const hasActiveFilter = typeFilter !== 'ALL' || zoneFilter !== 'ALL' || statusFilter !== 'ALL';
  const resetFilters = () => {
    setTypeFilter('ALL');
    setZoneFilter('ALL');
    setStatusFilter('ALL');
    setPageNumber(0);
  };

  useEffect(() => {
    let cancelled = false;
    listZones()
      .then((loaded) => {
        if (cancelled) return;
        setZones(loaded);
        if (loaded.length > 0) {
          const preferred = loaded.find((z) => z.floorMapUrl) ?? loaded[0];
          setSelectedZoneId((prev) => prev || preferred.id);
        }
      })
      .catch(() => {
        if (!cancelled) setZones([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const activeZone = useMemo(
    () => zones.find((z) => z.id === selectedZoneId) ?? zones[0] ?? null,
    [zones, selectedZoneId],
  );

  const validEndTimes = useMemo(() => {
    if (!mapStartTime) return [];
    const startMins = timeToMinutes(mapStartTime);
    return HALF_HOUR_TIMES.filter((t) => {
      const diff = timeToMinutes(t) - startMins;
      return diff >= 30 && diff <= 480;
    });
  }, [mapStartTime]);

  const intervalIso = useMemo(() => {
    if (!mapStartTime || !mapEndTime) return null;
    try {
      return {
        startIso: localBookingInstant(mapDate, mapStartTime),
        endIso: localBookingInstant(mapDate, mapEndTime),
      };
    } catch {
      return null;
    }
  }, [mapDate, mapStartTime, mapEndTime]);

  const mapQueryMode: 'day' | 'interval' = intervalIso ? 'interval' : 'day';
  const mapKey =
    viewMode === 'map' && activeZone
      ? `${activeZone.id}:${mapDate}:${intervalIso ? `${intervalIso.startIso}-${intervalIso.endIso}` : 'day'}`
      : '';
  const mapLoading = Boolean(mapKey) && mapResult?.key !== mapKey;
  const mapResources = mapResult?.key === mapKey ? mapResult.resources : EMPTY_RESOURCES;
  const dailyAvailability = mapResult?.key === mapKey ? mapResult.daily : null;
  const intervalAvailability = mapResult?.key === mapKey ? mapResult.interval : null;
  const mapError = mapResult?.key === mapKey ? mapResult.error : null;

  // Load zone catalog + map availability when in Map view
  useEffect(() => {
    if (viewMode !== 'map' || !activeZone || !mapKey) return;
    let cancelled = false;
    const key = mapKey;

    const resourcesPromise = listResources({ zoneId: activeZone.id, size: 100, sort: 'name,asc' });
    const availabilityPromise = intervalIso
      ? checkZoneMapIntervalAvailability(activeZone.id, intervalIso.startIso, intervalIso.endIso).then((res) => ({
          mode: 'interval' as const,
          res,
        }))
      : getZoneMapDailyAvailability(activeZone.id, mapDate).then((res) => ({
          mode: 'day' as const,
          res,
        }));

    Promise.all([resourcesPromise, availabilityPromise])
      .then(([resPage, avail]) => {
        if (cancelled) return;
        setMapResult({
          key,
          resources: resPage.items,
          daily: avail.mode === 'day' ? avail.res : null,
          interval: avail.mode === 'interval' ? avail.res : null,
          error: null,
        });
        setSelectedResourceId((prev) => {
          if (prev && resPage.items.some((r) => r.id === prev)) return prev;
          const firstMapped = resPage.items.find((r) => r.mapPosition);
          return firstMapped?.id ?? resPage.items[0]?.id ?? '';
        });
      })
      .catch((error) => {
        if (cancelled) return;
        const message = error instanceof ApiError ? error.message : 'Failed to load floor map availability.';
        setMapResult({ key, resources: [], daily: null, interval: null, error: message });
      });

    return () => {
      cancelled = true;
    };
  }, [viewMode, activeZone, mapDate, intervalIso, mapKey]);

  // List query
  const listKey = `${typeFilter}:${zoneFilter}:${statusFilter}:${pageNumber}`;
  const listLoading = listResult?.key !== listKey;
  const page = listLoading ? null : listResult.page;
  const listError = listLoading ? null : listResult.error;
  const listedResources = page?.items ?? [];

  useEffect(() => {
    let cancelled = false;
    const key = `${typeFilter}:${zoneFilter}:${statusFilter}:${pageNumber}`;
    listResources({
      page: pageNumber,
      size: PAGE_SIZE,
      sort: 'name,asc',
      type: typeFilter === 'ALL' ? undefined : typeFilter,
      zoneId: zoneFilter === 'ALL' ? undefined : zoneFilter,
      status: statusFilter === 'ALL' ? undefined : statusFilter,
    })
      .then((loaded) => {
        if (!cancelled) setListResult({ key, page: loaded, error: null });
      })
      .catch((error) => {
        if (cancelled) return;
        const message = error instanceof ApiError ? error.message : 'Could not load resources.';
        setListResult({ key, page: null, error: message });
      });
    return () => {
      cancelled = true;
    };
  }, [typeFilter, zoneFilter, statusFilter, pageNumber]);

  const selectedMapResource = useMemo(
    () => mapResources.find((r) => r.id === selectedResourceId) ?? mapResources[0] ?? null,
    [mapResources, selectedResourceId],
  );

  const selectedMarkerAvailability = useMemo(() => {
    if (!selectedMapResource) return null;
    if (mapQueryMode === 'interval' && intervalAvailability) {
      const marker = intervalAvailability.markers.find((m) => m.resourceId === selectedMapResource.id);
      if (!marker) return null;
      return {
        bookable: marker.available && selectedMapResource.status === 'AVAILABLE',
        label:
          selectedMapResource.status === 'SUSPENDED'
            ? 'Suspended'
            : marker.available
              ? 'Available for selected window'
              : 'Booked or outside operating hours',
      };
    }
    if (dailyAvailability) {
      const marker = dailyAvailability.markers.find((m) => m.resourceId === selectedMapResource.id);
      if (!marker) return null;
      switch (marker.availability) {
        case 'AVAILABLE':
          return { bookable: true, label: 'All slots available' };
        case 'PARTIALLY_AVAILABLE':
          return { bookable: true, label: 'Partially available today' };
        case 'UNAVAILABLE_SUSPENDED':
          return { bookable: false, label: 'Suspended' };
        case 'UNAVAILABLE':
        default:
          return { bookable: false, label: 'No bookable slots on this date' };
      }
    }
    return {
      bookable: selectedMapResource.status === 'AVAILABLE',
      label: selectedMapResource.status,
    };
  }, [selectedMapResource, mapQueryMode, intervalAvailability, dailyAvailability]);

  return (
    <div className="flex flex-col w-full p-6 lg:p-8 space-y-6 bg-[var(--theme-page)] min-h-screen">
      {/* Top Navigation Toolbar */}
      <section className="bg-[var(--theme-card)] p-6 flex flex-wrap items-center justify-between gap-4 shadow-card rounded-[8px] border-0">
        {/* Left: Zone & Time Controls */}
        <div className="flex flex-wrap items-center gap-3">
          {viewMode === 'map' ? (
            <>
              <label className="flex flex-col text-[10px] uppercase tracking-wider font-semibold text-[color:var(--theme-secondary)]">
                Zone
                <WorkspaceSelect
                  aria-label="Select zone"
                  value={activeZone?.id ?? ''}
                  onChange={(e) => {
                    setSelectedZoneId(e.target.value);
                    setSelectedResourceId('');
                  }}
                  className="mt-1 h-9 px-3 rounded-[6px] bg-[var(--theme-page)] text-xs font-semibold text-[color:var(--theme-ink)] border-0"
                >
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.building} · {z.floor} · {z.name}
                    </option>
                  ))}
                </WorkspaceSelect>
              </label>

              <label className="flex flex-col text-[10px] uppercase tracking-wider font-semibold text-[color:var(--theme-secondary)]">
                Date (UTC+7)
                <WorkspaceDate
                  aria-label="Map date"
                  value={mapDate}
                  min={businessDate()}
                  max={dateAfter(businessDate(), 30)}
                  onChange={(e) => {
                    setMapDate(e.target.value);
                  }}
                  className="mt-1 h-9 px-2.5 rounded-[6px] bg-[var(--theme-page)] text-xs font-semibold text-[color:var(--theme-ink)] border-0"
                />
              </label>

              <label className="flex flex-col text-[10px] uppercase tracking-wider font-semibold text-[color:var(--theme-secondary)]">
                Start Time
                <WorkspaceSelect
                  aria-label="Map start time"
                  value={mapStartTime}
                  onChange={(e) => {
                    setMapStartTime(e.target.value);
                    setMapEndTime('');
                  }}
                  className="mt-1 h-9 px-2.5 rounded-[6px] bg-[var(--theme-page)] text-xs font-semibold text-[color:var(--theme-ink)] border-0"
                >
                  <option value="">Full day</option>
                  {HALF_HOUR_TIMES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </WorkspaceSelect>
              </label>

              <label className="flex flex-col text-[10px] uppercase tracking-wider font-semibold text-[color:var(--theme-secondary)]">
                End Time
                <WorkspaceSelect
                  aria-label="Map end time"
                  value={mapEndTime}
                  disabled={!mapStartTime}
                  onChange={(e) => setMapEndTime(e.target.value)}
                  className="mt-1 h-9 px-2.5 rounded-[6px] bg-[var(--theme-page)] text-xs font-semibold text-[color:var(--theme-ink)] border-0 disabled:opacity-40"
                >
                  <option value="">Select end</option>
                  {validEndTimes.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </WorkspaceSelect>
              </label>

              {(mapStartTime || mapEndTime) && (
                <button
                  type="button"
                  onClick={() => {
                    setMapStartTime('');
                    setMapEndTime('');
                  }}
                  className="self-end h-9 px-2.5 text-xs font-semibold text-[#D97757] hover:underline cursor-pointer"
                >
                  Clear time
                </button>
              )}
            </>
          ) : (
            <div>
              <span className="text-[10px] uppercase tracking-widest font-semibold text-[color:var(--theme-secondary)] block">
                Workspace Discovery
              </span>
              <div className="flex items-center gap-1.5 text-sm font-bold text-[color:var(--theme-ink)] mt-0.5 font-editorial">
                <span>Alloca Directory · {zones.length} Active Zone(s)</span>
              </div>
            </div>
          )}
        </div>

        {/* Right: Legend & View Switcher */}
        <div className="flex items-center gap-4">
          {viewMode === 'map' && (
            <div className="hidden xl:flex items-center gap-3 text-xs text-[color:var(--theme-secondary)]">
              <span className="flex items-center gap-1.5 text-[color:var(--theme-ink)] font-medium">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#4CAF7D]" /> Available
              </span>
              {mapQueryMode === 'day' && (
                <span className="flex items-center gap-1.5 text-[color:var(--theme-ink)] font-medium">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#E8A020]" /> Partial
                </span>
              )}
              <span className="flex items-center gap-1.5 text-[color:var(--theme-ink)] font-medium">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#E05252]" /> Booked
              </span>
              <span className="flex items-center gap-1.5 text-[color:var(--theme-secondary)] font-medium">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[var(--theme-secondary)]" /> Suspended
              </span>
            </div>
          )}

          {/* View Segmented Switch */}
          <div className="inline-flex p-1 bg-[var(--theme-page)] rounded-[6px] gap-1">
            <button
              onClick={() => setViewMode('map')}
              className={`px-3 py-1.5 rounded-[4px] text-xs font-semibold transition-all cursor-pointer ${
                viewMode === 'map'
                  ? 'bg-[var(--theme-card)] text-[color:var(--theme-ink)] shadow-card'
                  : 'text-[color:var(--theme-secondary)] hover:text-[color:var(--theme-ink)]'
              }`}
              type="button"
            >
              2D Floor Map
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 rounded-[4px] text-xs font-semibold transition-all cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-[var(--theme-card)] text-[color:var(--theme-ink)] shadow-card'
                  : 'text-[color:var(--theme-secondary)] hover:text-[color:var(--theme-ink)]'
              }`}
              type="button"
            >
              List View
            </button>
          </div>
        </div>
      </section>

      {/* Main Workspace Split */}
      {viewMode === 'map' ? (
        <div className="grid grid-cols-12 gap-6 items-start">
          {/* Interactive SVG Blueprint Stage (8 of 12 columns) */}
          <div className="col-span-12 lg:col-span-8 space-y-4">
            <div className="bg-[var(--theme-card)] p-6 rounded-[8px] shadow-card space-y-4 border-0">
              <div className="flex items-center justify-between pb-3 border-b border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)]">
                <div>
                  <span className="text-[10px] uppercase tracking-widest font-semibold text-[color:var(--theme-secondary)] block">
                    {mapQueryMode === 'interval'
                      ? `Interval Availability · ${mapStartTime} – ${mapEndTime}`
                      : `Daily Availability Overview · ${mapDate}`}
                  </span>
                  <h2 className="text-xl font-light text-[color:var(--theme-ink)] tracking-wide font-editorial">
                    {activeZone ? `${activeZone.building} · ${activeZone.floor} · ${activeZone.name}` : 'Floor Map'}
                  </h2>
                </div>

                {/* Zoom Controls */}
                <div className="flex items-center gap-1 bg-[var(--theme-page)] p-1 rounded-[6px]">
                  <button
                    type="button"
                    aria-label="Zoom in"
                    onClick={() => setZoomLevel((z) => Math.min(Number((z + 0.2).toFixed(1)), 2))}
                    className="w-7 h-7 rounded-[4px] flex items-center justify-center text-[color:var(--theme-ink)] hover:bg-[var(--theme-input)] cursor-pointer"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    aria-label="Zoom out"
                    onClick={() => setZoomLevel((z) => Math.max(Number((z - 0.2).toFixed(1)), 0.8))}
                    className="w-7 h-7 rounded-[4px] flex items-center justify-center text-[color:var(--theme-ink)] hover:bg-[var(--theme-input)] cursor-pointer"
                  >
                    -
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoomLevel(1)}
                    className="px-2.5 h-7 rounded-[4px] text-[11px] font-semibold text-[color:var(--theme-secondary)] hover:bg-[var(--theme-input)] cursor-pointer"
                  >
                    {Math.round(zoomLevel * 100)}%
                  </button>
                </div>
              </div>

              <FloorMapViewer
                zone={activeZone}
                resources={mapResources}
                mode={mapQueryMode}
                dailyAvailability={dailyAvailability}
                intervalAvailability={intervalAvailability}
                selectedResourceId={selectedResourceId}
                zoomLevel={zoomLevel}
                loading={mapLoading}
                error={mapError}
                onSelectMarker={(resource) => setSelectedResourceId(resource.id)}
                onBookMarker={(resource) => {
                  setSelectedResourceId(resource.id);
                  setIsBookingOpen(true);
                }}
                onSwitchToList={() => setViewMode('list')}
              />
            </div>
          </div>

          {/* Companion Sidebar (4 of 12 columns) */}
          <div className="col-span-12 lg:col-span-4 space-y-4">
            <div className="bg-[var(--theme-card)] rounded-[8px] p-6 shadow-card space-y-4 border-0">
              <span className="text-[10px] uppercase tracking-widest font-semibold text-[color:var(--theme-secondary)] block">
                Space Specification
              </span>

              {selectedMapResource ? (
                <>
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-xl font-bold text-[color:var(--theme-ink)] font-editorial">
                        {selectedMapResource.name}
                      </h3>
                      {selectedMarkerAvailability && (
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-[4px] shrink-0 ${
                            selectedMarkerAvailability.bookable
                              ? 'bg-[var(--theme-success-wash)] text-[color:var(--theme-success)]'
                              : 'bg-[var(--theme-danger-wash)] text-[color:var(--theme-danger)]'
                          }`}
                        >
                          {selectedMarkerAvailability.bookable ? 'BOOKABLE' : 'UNAVAILABLE'}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[color:var(--theme-secondary)] mt-0.5">
                      {selectedMapResource.zone?.name} · {selectedMapResource.type}
                    </p>
                    {selectedMarkerAvailability && (
                      <p className="text-xs font-medium text-[color:var(--theme-ink)] mt-1">
                        {selectedMarkerAvailability.label}
                      </p>
                    )}
                  </div>

                  <p className="text-xs text-[color:color-mix(in_srgb,var(--theme-ink)_80%,transparent)] leading-relaxed bg-[color-mix(in_srgb,var(--theme-page)_60%,transparent)] p-4 rounded-[6px]">
                    {selectedMapResource.description || 'No description provided.'}
                  </p>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded-[6px] bg-[color-mix(in_srgb,var(--theme-page)_60%,transparent)]">
                      <span className="text-[10px] text-[color:var(--theme-secondary)] uppercase font-bold block">Capacity</span>
                      <span className="font-bold text-[color:var(--theme-ink)] mt-0.5 block">
                        {selectedMapResource.capacity} seats
                      </span>
                    </div>
                    <div className="p-3 rounded-[6px] bg-[color-mix(in_srgb,var(--theme-page)_60%,transparent)]">
                      <span className="text-[10px] text-[color:var(--theme-secondary)] uppercase font-bold block">Department</span>
                      <span className="font-bold text-[color:var(--theme-ink)] mt-0.5 block truncate">
                        {selectedMapResource.department?.name || 'Shared'}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2 pt-2">
                    <button
                      type="button"
                      disabled={!selectedMarkerAvailability?.bookable}
                      onClick={() => setIsBookingOpen(true)}
                      className="w-full py-2.5 rounded-[6px] bg-[#D97757] hover:opacity-95 text-[#242424] text-xs font-semibold shadow-card transition-opacity cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {selectedMarkerAvailability?.bookable ? 'Reserve This Space' : 'Unavailable for Booking'}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/resources/${selectedMapResource.id}`)}
                      className="w-full py-2 rounded-[6px] bg-[var(--theme-card)] text-[color:var(--theme-ink)] border border-[var(--theme-border)] hover:bg-black hover:text-white hover:border-black text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Full Technical Profile →
                    </button>
                  </div>
                </>
              ) : (
                <p className="text-xs text-[color:var(--theme-secondary)]">
                  Select a resource marker on the map to inspect details and reserve.
                </p>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* List View */
        <div className="bg-[var(--theme-card)] rounded-[8px] p-6 shadow-card space-y-4 border-0">
          <div className="flex items-center justify-between pb-3 border-b border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)]">
            <div>
              <span className="text-[10px] uppercase tracking-widest font-semibold text-[color:var(--theme-secondary)] block">
                Resource Catalog
              </span>
              <h2 className="text-base font-bold text-[color:var(--theme-ink)] font-editorial">Tabular Directory</h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <WorkspaceSelect
                aria-label="Filter by type"
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value as TypeFilter);
                  setPageNumber(0);
                }}
                className="h-9 px-3 rounded-[6px] bg-[color-mix(in_srgb,var(--theme-page)_60%,transparent)] text-xs font-semibold border-0 text-[color:var(--theme-ink)] cursor-pointer"
              >
                <option value="ALL">All Types</option>
                <option value="ROOM">Meeting Rooms</option>
                <option value="DESK">Desks</option>
                <option value="EQUIPMENT">Equipment</option>
              </WorkspaceSelect>

              <WorkspaceSelect
                aria-label="Filter by zone"
                value={zoneFilter}
                onChange={(e) => {
                  setZoneFilter(e.target.value);
                  setPageNumber(0);
                }}
                className="h-9 px-3 rounded-[6px] bg-[color-mix(in_srgb,var(--theme-page)_60%,transparent)] text-xs font-semibold border-0 text-[color:var(--theme-ink)] cursor-pointer"
              >
                <option value="ALL">All Zones</option>
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.building} · {z.floor} · {z.name}
                  </option>
                ))}
              </WorkspaceSelect>

              <WorkspaceSelect
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as StatusFilter);
                  setPageNumber(0);
                }}
                className="h-9 px-3 rounded-[6px] bg-[color-mix(in_srgb,var(--theme-page)_60%,transparent)] text-xs font-semibold border-0 text-[color:var(--theme-ink)] cursor-pointer"
              >
                <option value="ALL">All Statuses</option>
                <option value="AVAILABLE">Available</option>
                <option value="SUSPENDED">Suspended</option>
              </WorkspaceSelect>

              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-2.5 h-9 text-xs font-semibold text-[#D97757] hover:underline cursor-pointer"
                >
                  Clear filters
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--theme-border)] text-[color:var(--theme-secondary)] uppercase font-bold text-[10px] tracking-wider">
                  <th className="py-3 px-3">Name</th>
                  <th className="py-3 px-3">Type</th>
                  <th className="py-3 px-3">Location</th>
                  <th className="py-3 px-3">Capacity</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[color-mix(in_srgb,var(--theme-border)_40%,transparent)]">
                {listLoading && (
                  <tr>
                    <td colSpan={6} className="py-8 px-3 text-center text-[color:var(--theme-secondary)]">
                      Loading resources…
                    </td>
                  </tr>
                )}
                {listError && (
                  <tr>
                    <td colSpan={6} className="py-8 px-3 text-center text-[color:var(--theme-danger)] font-semibold" role="alert">
                      Could not load resources: {listError}
                    </td>
                  </tr>
                )}
                {page && listedResources.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 px-3 text-center text-[color:var(--theme-secondary)]">
                      No resources match this filter.
                    </td>
                  </tr>
                )}
                {listedResources.map((res) => (
                  <tr
                    key={res.id}
                    onClick={() => navigate(`/resources/${res.id}`)}
                    className="hover:bg-[color-mix(in_srgb,var(--theme-page)_40%,transparent)] cursor-pointer"
                  >
                    <td className="py-3 px-3 font-bold text-[color:var(--theme-ink)]">{res.name}</td>
                    <td className="py-3 px-3 text-[color:var(--theme-secondary)]">{res.type}</td>
                    <td className="py-3 px-3 text-[color:var(--theme-secondary)]">
                      {res.zone ? `${res.zone.building} · ${res.zone.floor} · ${res.zone.name}` : '—'}
                    </td>
                    <td className="py-3 px-3">{res.capacity} seats</td>
                    <td className="py-3 px-3">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-[4px] ${
                          res.status === 'AVAILABLE'
                            ? 'bg-[var(--theme-success-wash)] text-[color:var(--theme-success)]'
                            : 'bg-[var(--theme-danger-wash)] text-[color:var(--theme-danger)]'
                        }`}
                      >
                        {res.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <button
                        disabled={res.status !== 'AVAILABLE'}
                        title={res.status !== 'AVAILABLE' ? 'Suspended resources cannot be booked' : undefined}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedResourceId(res.id);
                          setIsBookingOpen(true);
                        }}
                        className="px-3 py-1.5 rounded-[6px] bg-[var(--theme-card)] text-[color:var(--theme-ink)] border border-[var(--theme-border)] hover:bg-black hover:text-white hover:border-black text-xs font-semibold transition-all cursor-pointer shadow-xs disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-[var(--theme-card)] disabled:hover:text-[color:var(--theme-ink)] disabled:hover:border-[var(--theme-border)]"
                      >
                        Reserve
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {page && page.page.totalElements > 0 && (
            <div className="flex items-center justify-between pt-2 text-xs text-[color:var(--theme-secondary)]">
              <span>
                Showing {page.page.number * page.page.size + 1}–
                {page.page.number * page.page.size + listedResources.length} of {page.page.totalElements}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page.page.first}
                  onClick={() => setPageNumber((n) => n - 1)}
                  className="px-3 py-1.5 rounded-[6px] border border-[var(--theme-border)] font-semibold text-[color:var(--theme-ink)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  ← Previous
                </button>
                <span>
                  Page {page.page.number + 1} / {page.page.totalPages}
                </span>
                <button
                  type="button"
                  disabled={page.page.last}
                  onClick={() => setPageNumber((n) => n + 1)}
                  className="px-3 py-1.5 rounded-[6px] border border-[var(--theme-border)] font-semibold text-[color:var(--theme-ink)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Next →
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <BookingModal
        isOpen={isBookingOpen}
        onClose={() => setIsBookingOpen(false)}
        resources={viewMode === 'list' ? listedResources : mapResources}
        initialResourceId={selectedResourceId}
        initialDate={viewMode === 'map' ? mapDate : undefined}
        initialStartTime={viewMode === 'map' && intervalIso ? intervalIso.startIso : undefined}
        initialEndTime={viewMode === 'map' && intervalIso ? intervalIso.endIso : undefined}
        onBookingSuccess={() => {
          setIsBookingOpen(false);
          navigate('/my-bookings');
        }}
      />
    </div>
  );
};
