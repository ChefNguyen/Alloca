import React from 'react';
import {
  DailyMarkerAvailability,
  MapPosition,
  Resource,
  ResourceStatus,
  Zone,
  ZoneMapDailyAvailability,
  ZoneMapIntervalAvailability,
} from '@/types/api';

interface FloorMapViewerProps {
  zone: Zone | null;
  resources: Resource[];
  mode: 'day' | 'interval';
  dailyAvailability: ZoneMapDailyAvailability | null;
  intervalAvailability: ZoneMapIntervalAvailability | null;
  selectedResourceId: string;
  zoomLevel: number;
  loading: boolean;
  error: string | null;
  onSelectMarker: (resource: Resource) => void;
  onBookMarker: (resource: Resource) => void;
  onSwitchToList: () => void;
}

interface MarkerVisual {
  resourceId: string;
  resource?: Resource;
  status: ResourceStatus;
  mapPosition: MapPosition;
  color: string;
  badgeBg: string;
  badgeText: string;
  statusLabel: string;
  bookable: boolean;
}

const VISUAL_TOKENS = {
  AVAILABLE: {
    color: '#4CAF7D',
    badgeBg: '#E8F5EE',
    badgeText: '#2E7D32',
    label: 'Available',
  },
  PARTIAL: {
    color: '#E8A020',
    badgeBg: '#FFF3E0',
    badgeText: '#E65100',
    label: 'Partial',
  },
  BOOKED: {
    color: '#E05252',
    badgeBg: '#FFEBEE',
    badgeText: '#C62828',
    label: 'Booked',
  },
  SUSPENDED: {
    color: '#8A8070',
    badgeBg: '#F0EDE8',
    badgeText: '#6B6560',
    label: 'Suspended',
  },
};

const dayToken = (availability: DailyMarkerAvailability) => {
  switch (availability) {
    case 'AVAILABLE':
      return { ...VISUAL_TOKENS.AVAILABLE, bookable: true };
    case 'PARTIALLY_AVAILABLE':
      return { ...VISUAL_TOKENS.PARTIAL, bookable: true };
    case 'UNAVAILABLE_SUSPENDED':
      return { ...VISUAL_TOKENS.SUSPENDED, bookable: false };
    case 'UNAVAILABLE':
    default:
      return { ...VISUAL_TOKENS.BOOKED, label: 'Unavailable', bookable: false };
  }
};

export const FloorMapViewer: React.FC<FloorMapViewerProps> = ({
  zone,
  resources,
  mode,
  dailyAvailability,
  intervalAvailability,
  selectedResourceId,
  zoomLevel,
  loading,
  error,
  onSelectMarker,
  onBookMarker,
  onSwitchToList,
}) => {
  if (!zone) {
    return (
      <div className="p-10 rounded-[8px] bg-[color-mix(in_srgb,var(--theme-page)_60%,transparent)] text-center space-y-3">
        <p className="text-sm font-semibold text-[color:var(--theme-ink)]">No zones available yet.</p>
        <button
          type="button"
          onClick={onSwitchToList}
          className="px-4 py-2 rounded-[6px] bg-[var(--theme-solid)] text-[color:var(--theme-solid-text)] text-xs font-semibold cursor-pointer"
        >
          Switch to List View
        </button>
      </div>
    );
  }

  if (!zone.floorMapUrl || !zone.floorMapWidth || !zone.floorMapHeight) {
    return (
      <div className="p-10 rounded-[8px] bg-[color-mix(in_srgb,var(--theme-page)_60%,transparent)] text-center space-y-3">
        <p className="text-sm font-semibold text-[color:var(--theme-ink)]">
          No floor map image has been uploaded for {zone.building} · {zone.floor} · {zone.name}.
        </p>
        <p className="text-xs text-[color:var(--theme-secondary)]">
          An administrator can upload a PNG/JPEG blueprint in Administration → Zones & Floor Maps.
        </p>
        <button
          type="button"
          onClick={onSwitchToList}
          className="px-4 py-2 rounded-[6px] bg-[var(--theme-solid)] text-[color:var(--theme-solid-text)] text-xs font-semibold cursor-pointer"
        >
          Browse in List View
        </button>
      </div>
    );
  }

  const width = zone.floorMapWidth;
  const height = zone.floorMapHeight;
  const resourceMap = new Map(resources.map((r) => [r.id, r]));

  const markers: MarkerVisual[] =
    mode === 'interval' && intervalAvailability
      ? intervalAvailability.markers.map((m) => {
          const token =
            m.status === 'SUSPENDED'
              ? { ...VISUAL_TOKENS.SUSPENDED, bookable: false }
              : m.available
                ? { ...VISUAL_TOKENS.AVAILABLE, bookable: true }
                : { ...VISUAL_TOKENS.BOOKED, bookable: false };
          return {
            resourceId: m.resourceId,
            resource: resourceMap.get(m.resourceId),
            status: m.status,
            mapPosition: m.mapPosition,
            color: token.color,
            badgeBg: token.badgeBg,
            badgeText: token.badgeText,
            statusLabel: token.label,
            bookable: token.bookable,
          };
        })
      : (dailyAvailability?.markers ?? []).map((m) => {
          const token = dayToken(m.availability);
          return {
            resourceId: m.resourceId,
            resource: resourceMap.get(m.resourceId),
            status: m.status,
            mapPosition: m.mapPosition,
            color: token.color,
            badgeBg: token.badgeBg,
            badgeText: token.badgeText,
            statusLabel: token.label,
            bookable: token.bookable,
          };
        });

  return (
    <div className="space-y-3">
      {error && (
        <div role="alert" className="p-3 rounded-[6px] bg-[var(--theme-danger-wash)] text-[color:var(--theme-danger)] text-xs font-semibold">
          {error}
        </div>
      )}

      {loading && (
        <div role="status" className="text-xs text-[color:var(--theme-secondary)] font-medium">
          Updating map availability…
        </div>
      )}

      <div className="w-full overflow-auto rounded-[8px] border border-[var(--theme-border)] bg-[color-mix(in_srgb,var(--theme-page)_60%,transparent)] p-2">
        <div
          style={{ width: `${Math.round(zoomLevel * 100)}%`, minWidth: '100%' }}
          className="transition-all duration-150"
        >
          <svg
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={`Interactive floor map for ${zone.name}`}
            className="w-full h-auto block select-none"
          >
            <image href={zone.floorMapUrl} x={0} y={0} width={width} height={height} />

            {markers.map((marker) => {
              const { x, y, width: mw, height: mh } = marker.mapPosition;
              const isSelected = marker.resourceId === selectedResourceId;
              const name = marker.resource?.name ?? 'Space';
              const fontSize = Math.max(11, Math.min(18, Math.round(Math.min(mw, mh) * 0.24)));
              const labelHeight = Math.max(16, Math.round(fontSize * 1.45));

              const handleActivate = () => {
                if (!marker.resource) return;
                onSelectMarker(marker.resource);
                if (marker.bookable) {
                  onBookMarker(marker.resource);
                }
              };

              return (
                <g
                  key={marker.resourceId}
                  role="button"
                  tabIndex={0}
                  aria-label={`${name} — ${marker.statusLabel}`}
                  onClick={handleActivate}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleActivate();
                    }
                  }}
                  className={marker.bookable ? 'cursor-pointer' : 'cursor-not-allowed'}
                >
                  <title>
                    {`${name} (${marker.statusLabel})${marker.bookable ? ' — Click to book' : ''}`}
                  </title>
                  <rect
                    x={x}
                    y={y}
                    width={mw}
                    height={mh}
                    fill={marker.color}
                    fillOpacity={isSelected ? 0.42 : 0.26}
                    stroke={isSelected ? '#242424' : marker.color}
                    strokeWidth={isSelected ? Math.max(3.5, width * 0.0035) : Math.max(2, width * 0.002)}
                    rx={6}
                  />
                  {/* Accessible non-color-only label pill */}
                  <rect
                    x={x + 4}
                    y={y + Math.max(4, (mh - labelHeight * 1.8) / 2)}
                    width={Math.max(24, mw - 8)}
                    height={Math.min(mh - 8, labelHeight * 1.8)}
                    fill={marker.badgeBg}
                    fillOpacity={0.92}
                    rx={4}
                  />
                  <text
                    x={x + mw / 2}
                    y={y + mh / 2 - fontSize * 0.35}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="#242424"
                    fontSize={fontSize}
                    fontWeight="700"
                  >
                    {name}
                  </text>
                  <text
                    x={x + mw / 2}
                    y={y + mh / 2 + fontSize * 0.72}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={marker.badgeText}
                    fontSize={Math.max(9, Math.round(fontSize * 0.78))}
                    fontWeight="700"
                  >
                    {marker.statusLabel}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {!loading && markers.length === 0 && (
        <p role="status" className="text-xs text-[color:var(--theme-secondary)] text-center py-2">
          No resources are positioned on this floor map yet. Switch to List View or ask an Admin to map resources.
        </p>
      )}
    </div>
  );
};
