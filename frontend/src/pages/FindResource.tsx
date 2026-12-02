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
    <div className="flex flex-col w-full p-6 lg:p-8 space-y-6 bg-[#F0EDE8] min-h-screen">
      {/* Top Navigation Toolbar */}
      <section className="bg-[#FAFAF8] p-6 flex flex-wrap items-center justify-between gap-4 shadow-card rounded-[8px] border-0">
        {/* Left: Zone & Time Controls */}
        <div className="flex flex-wrap items-center gap-3">
          {viewMode === 'map' ? (
            <>
              <label className="flex flex-col text-[10px] uppercase tracking-wider font-semibold text-[#8A8070]">
                Zone
                <select
                  aria-label="Select zone"
                  value={activeZone?.id ?? ''}
                  onChange={(e) => {
                    setSelectedZoneId(e.target.value);
                    setSelectedResourceId('');
                  }}
                  className="mt-1 h-9 px-3 rounded-[6px] bg-[#F0EDE8] text-xs font-semibold text-[#242424] border-0"
                >
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.building} · {z.floor} · {z.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col text-[10px] uppercase tracking-wider font-semibold text-[#8A8070]">
                Date (UTC+7)
                <input
                  aria-label="Map date"
                  type="date"
                  value={mapDate}
                  min={businessDate()}
                  max={dateAfter(businessDate(), 30)}
                  onChange={(e) => {
                    setMapDate(e.target.value);
                  }}
                  className="mt-1 h-9 px-2.5 rounded-[6px] bg-[#F0EDE8] text-xs font-semibold text-[#242424] border-0"
                />
              </label>

              <label className="flex flex-col text-[10px] uppercase tracking-wider font-semibold text-[#8A8070]">
                Start Time
                <select
                  aria-label="Map start time"
                  value={mapStartTime}
                  onChange={(e) => {
                    setMapStartTime(e.target.value);
                    setMapEndTime('');
                  }}
                  className="mt-1 h-9 px-2.5 rounded-[6px] bg-[#F0EDE8] text-xs font-semibold text-[#242424] border-0"
                >
                  <option value="">Full day</option>
                  {HALF_HOUR_TIMES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col text-[10px] uppercase tracking-wider font-semibold text-[#8A8070]">
                End Time
                <select
                  aria-label="Map end time"
                  value={mapEndTime}
                  disabled={!mapStartTime}
                  onChange={(e) => setMapEndTime(e.target.value)}
                  className="mt-1 h-9 px-2.5 rounded-[6px] bg-[#F0EDE8] text-xs font-semibold text-[#242424] border-0 disabled:opacity-40"
                >
                  <option value="">Select end</option>
                  {validEndTimes.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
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
              <span className="text-[10px] uppercase tracking-widest font-semibold text-[#8A8070] block">
                Workspace Discovery
              </span>
              <div className="flex items-center gap-1.5 text-sm font-bold text-[#242424] mt-0.5 font-editorial">
                <span>Alloca Directory · {zones.length} Active Zone(s)</span>
              </div>
            </div>
          )}
        </div>

        {/* Right: Legend & View Switcher */}
        <div className="flex items-center gap-4">
          {viewMode === 'map' && (
            <div className="hidden xl:flex items-center gap-3 text-xs text-[#8A8070]">
              <span className="flex items-center gap-1.5 text-[#242424] font-medium">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#4CAF7D]" /> Available
              </span>
              {mapQueryMode === 'day' && (
                <span className="flex items-center gap-1.5 text-[#242424] font-medium">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#E8A020]" /> Partial
                </span>
              )}
              <span className="flex items-center gap-1.5 text-[#242424] font-medium">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#E05252]" /> Booked
              </span>
              <span className="flex items-center gap-1.5 text-[#8A8070] font-medium">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#8A8070]" /> Suspended
              </span>
            </div>
          )}

          {/* View Segmented Switch */}
          <div className="inline-flex p-1 bg-[#F0EDE8] rounded-[6px] gap-1">
            <button
              onClick={() => setViewMode('map')}
              className={`px-3 py-1.5 rounded-[4px] text-xs font-semibold transition-all cursor-pointer ${
                viewMode === 'map'
                  ? 'bg-[#FAFAF8] text-[#242424] shadow-card'
                  : 'text-[#8A8070] hover:text-[#242424]'
              }`}
              type="button"
            >
              2D Floor Map
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 rounded-[4px] text-xs font-semibold transition-all cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-[#FAFAF8] text-[#242424] shadow-card'
                  : 'text-[#8A8070] hover:text-[#242424]'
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
            <div className="bg-[#FAFAF8] p-6 rounded-[8px] shadow-card space-y-4 border-0">
              <div className="flex items-center justify-between pb-3 border-b border-[#E5E0D8]/60">
                <div>
                  <span className="text-[10px] uppercase tracking-widest font-semibold text-[#8A8070] block">
                    {mapQueryMode === 'interval'
                      ? `Interval Availability · ${mapStartTime} – ${mapEndTime}`
                      : `Daily Availability Overview · ${mapDate}`}
                  </span>
                  <h2 className="text-xl font-light text-[#242424] tracking-wide font-editorial">
                    {activeZone ? `${activeZone.building} · ${activeZone.floor} · ${activeZone.name}` : 'Floor Map'}
                  </h2>
                </div>

                {/* Zoom Controls */}
                <div className="flex items-center gap-1 bg-[#F0EDE8] p-1 rounded-[6px]">
                  <button
                    type="button"
                    aria-label="Zoom in"
                    onClick={() => setZoomLevel((z) => Math.min(Number((z + 0.2).toFixed(1)), 2))}
                    className="w-7 h-7 rounded-[4px] flex items-center justify-center text-[#242424] hover:bg-white cursor-pointer"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    aria-label="Zoom out"
                    onClick={() => setZoomLevel((z) => Math.max(Number((z - 0.2).toFixed(1)), 0.8))}
                    className="w-7 h-7 rounded-[4px] flex items-center justify-center text-[#242424] hover:bg-white cursor-pointer"
                  >
                    -
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoomLevel(1)}
                    className="px-2.5 h-7 rounded-[4px] text-[11px] font-semibold text-[#8A8070] hover:bg-white cursor-pointer"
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
            <div className="bg-[#FAFAF8] rounded-[8px] p-6 shadow-card space-y-4 border-0">
              <span className="text-[10px] uppercase tracking-widest font-semibold text-[#8A8070] block">
                Space Specification
              </span>

              {selectedMapResource ? (
                <>
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-xl font-bold text-[#242424] font-editorial">
                        {selectedMapResource.name}
                      </h3>
                      {selectedMarkerAvailability && (
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-[4px] shrink-0 ${
                            selectedMarkerAvailability.bookable
                              ? 'bg-[#E8F5EE] text-[#2E7D32]'
                              : 'bg-[#FFEBEE] text-[#C62828]'
                          }`}
                        >
                          {selectedMarkerAvailability.bookable ? 'BOOKABLE' : 'UNAVAILABLE'}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#8A8070] mt-0.5">
                      {selectedMapResource.zone?.name} · {selectedMapResource.type}
                    </p>
                    {selectedMarkerAvailability && (
                      <p className="text-xs font-medium text-[#242424] mt-1">
                        {selectedMarkerAvailability.label}
                      </p>
                    )}
                  </div>

                  <p className="text-xs text-[#242424]/80 leading-relaxed bg-[#F0EDE8]/60 p-4 rounded-[6px]">
                    {selectedMapResource.description || 'No description provided.'}
                  </p>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded-[6px] bg-[#F0EDE8]/60">
                      <span className="text-[10px] text-[#8A8070] uppercase font-bold block">Capacity</span>
                      <span className="font-bold text-[#242424] mt-0.5 block">
                        {selectedMapResource.capacity} seats
                      </span>
                    </div>
                    <div className="p-3 rounded-[6px] bg-[#F0EDE8]/60">
                      <span className="text-[10px] text-[#8A8070] uppercase font-bold block">Department</span>
                      <span className="font-bold text-[#242424] mt-0.5 block truncate">
                        {selectedMapResource.department?.name || 'Shared'}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2 pt-2">
                    <button
                      type="button"
                      disabled={!selectedMarkerAvailability?.bookable}
                      onClick={() => setIsBookingOpen(true)}
                      className="w-full py-2.5 rounded-[6px] bg-[#D97757] hover:opacity-95 text-white text-xs font-semibold shadow-card transition-opacity cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {selectedMarkerAvailability?.bookable ? 'Reserve This Space' : 'Unavailable for Booking'}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/resources/${selectedMapResource.id}`)}
                      className="w-full py-2 rounded-[6px] bg-[#FAFAF8] text-[#242424] border border-[#D5D0C8] hover:bg-black hover:text-white hover:border-black text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Full Technical Profile →
                    </button>
                  </div>
                </>
              ) : (
                <p className="text-xs text-[#8A8070]">
                  Select a resource marker on the map to inspect details and reserve.
                </p>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* List View */
        <div className="bg-[#FAFAF8] rounded-[8px] p-6 shadow-card space-y-4 border-0">
          <div className="flex items-center justify-between pb-3 border-b border-[#E5E0D8]/60">
            <div>
              <span className="text-[10px] uppercase tracking-widest font-semibold text-[#8A8070] block">
                Resource Catalog
              </span>
              <h2 className="text-base font-bold text-[#242424] font-editorial">Tabular Directory</h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter by type"
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value as TypeFilter);
                  setPageNumber(0);
                }}
                className="h-9 px-3 rounded-[6px] bg-[#F0EDE8]/60 text-xs font-semibold border-0 text-[#242424] cursor-pointer"
              >
                <option value="ALL">All Types</option>
                <option value="ROOM">Meeting Rooms</option>
                <option value="DESK">Desks</option>
                <option value="EQUIPMENT">Equipment</option>
              </select>

              <select
                aria-label="Filter by zone"
                value={zoneFilter}
                onChange={(e) => {
                  setZoneFilter(e.target.value);
                  setPageNumber(0);
                }}
                className="h-9 px-3 rounded-[6px] bg-[#F0EDE8]/60 text-xs font-semibold border-0 text-[#242424] cursor-pointer"
              >
                <option value="ALL">All Zones</option>
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.building} · {z.floor} · {z.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as StatusFilter);
                  setPageNumber(0);
                }}
                className="h-9 px-3 rounded-[6px] bg-[#F0EDE8]/60 text-xs font-semibold border-0 text-[#242424] cursor-pointer"
              >
                <option value="ALL">All Statuses</option>
                <option value="AVAILABLE">Available</option>
                <option value="SUSPENDED">Suspended</option>
              </select>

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
                <tr className="border-b border-[#E5E0D8] text-[#8A8070] uppercase font-bold text-[10px] tracking-wider">
                  <th className="py-3 px-3">Name</th>
                  <th className="py-3 px-3">Type</th>
                  <th className="py-3 px-3">Location</th>
                  <th className="py-3 px-3">Capacity</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E0D8]/40">
                {listLoading && (
                  <tr>
                    <td colSpan={6} className="py-8 px-3 text-center text-[#8A8070]">
                      Loading resources…
                    </td>
                  </tr>
                )}
                {listError && (
                  <tr>
                    <td colSpan={6} className="py-8 px-3 text-center text-[#C62828] font-semibold" role="alert">
                      Could not load resources: {listError}
                    </td>
                  </tr>
                )}
                {page && listedResources.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 px-3 text-center text-[#8A8070]">
                      No resources match this filter.
                    </td>
                  </tr>
                )}
                {listedResources.map((res) => (
                  <tr
                    key={res.id}
                    onClick={() => navigate(`/resources/${res.id}`)}
                    className="hover:bg-[#F0EDE8]/40 cursor-pointer"
                  >
                    <td className="py-3 px-3 font-bold text-[#242424]">{res.name}</td>
                    <td className="py-3 px-3 text-[#8A8070]">{res.type}</td>
                    <td className="py-3 px-3 text-[#8A8070]">
                      {res.zone ? `${res.zone.building} · ${res.zone.floor} · ${res.zone.name}` : '—'}
                    </td>
                    <td className="py-3 px-3">{res.capacity} seats</td>
                    <td className="py-3 px-3">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-[4px] ${
                          res.status === 'AVAILABLE'
                            ? 'bg-[#E8F5EE] text-[#2E7D32]'
                            : 'bg-[#FFEBEE] text-[#C62828]'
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
                        className="px-3 py-1.5 rounded-[6px] bg-[#FAFAF8] text-[#242424] border border-[#D5D0C8] hover:bg-black hover:text-white hover:border-black text-xs font-semibold transition-all cursor-pointer shadow-xs disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-[#FAFAF8] disabled:hover:text-[#242424] disabled:hover:border-[#D5D0C8]"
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
            <div className="flex items-center justify-between pt-2 text-xs text-[#8A8070]">
              <span>
                Showing {page.page.number * page.page.size + 1}–
                {page.page.number * page.page.size + listedResources.length} of {page.page.totalElements}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page.page.first}
                  onClick={() => setPageNumber((n) => n - 1)}
                  className="px-3 py-1.5 rounded-[6px] border border-[#D5D0C8] font-semibold text-[#242424] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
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
                  className="px-3 py-1.5 rounded-[6px] border border-[#D5D0C8] font-semibold text-[#242424] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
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
