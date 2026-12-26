import React, { useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { updateResource } from '@/services/resourceApi';
import { MapPosition, Resource, Zone } from '@/types/api';

interface FloorMapEditorModalProps {
  zone: Zone;
  resources: Resource[];
  onClose: () => void;
  onUpdated: (updatedResource: Resource) => void;
}

const DEFAULT_WIDTH = 120;
const DEFAULT_HEIGHT = 80;

const clampPosition = (pos: MapPosition, maxW: number, maxH: number): MapPosition => {
  const width = Math.max(1, Math.min(Math.round(pos.width), maxW));
  const height = Math.max(1, Math.min(Math.round(pos.height), maxH));
  const x = Math.max(0, Math.min(Math.round(pos.x), maxW - width));
  const y = Math.max(0, Math.min(Math.round(pos.y), maxH - height));
  return { x, y, width, height };
};

export const FloorMapEditorModal: React.FC<FloorMapEditorModalProps> = ({
  zone,
  resources,
  onClose,
  onUpdated,
}) => {
  const mapWidth = zone.floorMapWidth ?? 1000;
  const mapHeight = zone.floorMapHeight ?? 600;

  const zoneResources = useMemo(
    () => resources.filter((r) => r.zone?.id === zone.id && r.status !== 'DELETED'),
    [resources, zone.id],
  );

  const [selectedId, setSelectedId] = useState<string>(() => zoneResources[0]?.id ?? '');
  const selected = useMemo(
    () => zoneResources.find((r) => r.id === selectedId) ?? null,
    [zoneResources, selectedId],
  );

  const [draft, setDraft] = useState<MapPosition>(() => {
    const first = zoneResources[0];
    if (first?.mapPosition) return first.mapPosition;
    return clampPosition({ x: 40, y: 40, width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT }, mapWidth, mapHeight);
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);

  const selectResource = (resource: Resource) => {
    setSelectedId(resource.id);
    setError(null);
    setNotice(null);
    if (resource.mapPosition) {
      setDraft(resource.mapPosition);
    } else {
      setDraft(
        clampPosition({ x: 40, y: 40, width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT }, mapWidth, mapHeight),
      );
    }
  };

  const toImageCoords = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.round(((clientX - rect.left) / rect.width) * mapWidth);
    const y = Math.round(((clientY - rect.top) / rect.height) * mapHeight);
    return {
      x: Math.max(0, Math.min(x, mapWidth)),
      y: Math.max(0, Math.min(y, mapHeight)),
    };
  };

  const handlePointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!selected || saving) return;
    const pt = toImageCoords(event.clientX, event.clientY);
    if (!pt) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStartRef.current = pt;
    setNotice(null);
    setError(null);
    setDraft(clampPosition({ x: pt.x, y: pt.y, width: 20, height: 20 }, mapWidth, mapHeight));
  };

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const start = dragStartRef.current;
    if (!start || !selected) return;
    const pt = toImageCoords(event.clientX, event.clientY);
    if (!pt) return;
    const x = Math.min(start.x, pt.x);
    const y = Math.min(start.y, pt.y);
    const width = Math.max(10, Math.abs(pt.x - start.x));
    const height = Math.max(10, Math.abs(pt.y - start.y));
    setDraft(clampPosition({ x, y, width, height }, mapWidth, mapHeight));
  };

  const handlePointerUp = (event: React.PointerEvent<SVGSVGElement>) => {
    const start = dragStartRef.current;
    if (!start) return;
    dragStartRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const pt = toImageCoords(event.clientX, event.clientY);
    if (!pt) return;
    // If the admin clicked without dragging far, place a default-sized box centered on the click.
    if (Math.abs(pt.x - start.x) < 8 && Math.abs(pt.y - start.y) < 8) {
      const width = Math.min(draft.width || DEFAULT_WIDTH, mapWidth);
      const height = Math.min(draft.height || DEFAULT_HEIGHT, mapHeight);
      setDraft(
        clampPosition(
          { x: pt.x - Math.round(width / 2), y: pt.y - Math.round(height / 2), width, height },
          mapWidth,
          mapHeight,
        ),
      );
    }
  };

  const isOutOfBounds =
    draft.x < 0 ||
    draft.y < 0 ||
    draft.width < 1 ||
    draft.height < 1 ||
    draft.x + draft.width > mapWidth ||
    draft.y + draft.height > mapHeight;

  const handleSavePosition = async () => {
    if (!selected || isOutOfBounds) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateResource(selected.id, { mapPosition: draft });
      onUpdated(updated);
      setNotice(`Saved map coordinates for "${selected.name}".`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save coordinates.');
    } finally {
      setSaving(false);
    }
  };

  const handleClearPosition = async () => {
    if (!selected) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateResource(selected.id, { mapPosition: null });
      onUpdated(updated);
      setNotice(`Cleared map coordinates for "${selected.name}".`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to clear coordinates.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-label={`Map resources on ${zone.name}`}
        className="w-full max-w-6xl max-h-[92vh] overflow-y-auto bg-[var(--theme-card)] rounded-[10px] shadow-2xl border border-[var(--theme-border)]"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--theme-border)]">
          <div>
            <span className="text-[10px] uppercase tracking-widest font-semibold text-[color:var(--theme-secondary)] block">
              Coordinate Mapping Editor · {mapWidth} × {mapHeight} px
            </span>
            <h2 className="text-xl font-light text-[color:var(--theme-ink)] font-editorial">
              {zone.building} · {zone.floor} · {zone.name}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close coordinate editor"
            disabled={saving}
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] text-xs font-semibold text-[color:var(--theme-ink)] hover:bg-[var(--theme-page)] cursor-pointer"
          >
            <X size={14} strokeWidth={1.85} aria-hidden="true" />
            <span>Close</span>
          </button>
        </div>

        <div className="p-6 grid grid-cols-12 gap-6 items-start">
          {/* Interactive SVG Canvas */}
          <div className="col-span-12 lg:col-span-8 space-y-3">
            <div className="flex items-center justify-between text-xs text-[color:var(--theme-secondary)]">
              <span>
                Select a resource on the right, then <strong>click or drag</strong> on the floor map to position its bounding box.
              </span>
            </div>

            {zone.floorMapUrl ? (
              <div className="w-full rounded-[8px] border border-[var(--theme-border)] bg-[var(--theme-page)] overflow-hidden">
                <svg
                  ref={svgRef}
                  viewBox={`0 0 ${mapWidth} ${mapHeight}`}
                  className="w-full h-auto block select-none cursor-crosshair touch-none"
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                >
                  <image href={zone.floorMapUrl} x={0} y={0} width={mapWidth} height={mapHeight} />

                  {/* Existing non-selected mapped resources */}
                  {zoneResources
                    .filter((r) => r.id !== selectedId && r.mapPosition)
                    .map((r) => {
                      const pos = r.mapPosition!;
                      return (
                        <g
                          key={r.id}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            selectResource(r);
                          }}
                          className="cursor-pointer"
                        >
                          <rect
                            x={pos.x}
                            y={pos.y}
                            width={pos.width}
                            height={pos.height}
                            fill="#242424"
                            fillOpacity={0.22}
                            stroke="#242424"
                            strokeWidth={Math.max(2, mapWidth * 0.002)}
                            rx={4}
                          />
                          <text
                            x={pos.x + pos.width / 2}
                            y={pos.y + pos.height / 2}
                            textAnchor="middle"
                            dominantBaseline="central"
                            fill="#FFFFFF"
                            stroke="#242424"
                            strokeWidth={Math.max(0.8, mapWidth * 0.001)}
                            paintOrder="stroke"
                            fontSize={Math.max(12, Math.round(mapWidth * 0.015))}
                            fontWeight="700"
                          >
                            {r.name}
                          </text>
                        </g>
                      );
                    })}

                  {/* Active selected resource draft box */}
                  {selected && (
                    <g>
                      <rect
                        x={draft.x}
                        y={draft.y}
                        width={draft.width}
                        height={draft.height}
                        fill="#D97757"
                        fillOpacity={0.35}
                        stroke="#D97757"
                        strokeWidth={Math.max(3, mapWidth * 0.003)}
                        strokeDasharray="6 3"
                        rx={4}
                      />
                      <text
                        x={draft.x + draft.width / 2}
                        y={draft.y + draft.height / 2}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill="#FFFFFF"
                        stroke="#242424"
                        strokeWidth={Math.max(1, mapWidth * 0.0012)}
                        paintOrder="stroke"
                        fontSize={Math.max(13, Math.round(mapWidth * 0.016))}
                        fontWeight="700"
                      >
                        {selected.name}
                      </text>
                    </g>
                  )}
                </svg>
              </div>
            ) : (
              <div className="p-8 rounded-[8px] bg-[var(--theme-page)] text-center text-xs text-[color:var(--theme-secondary)]">
                No floor map uploaded for this zone.
              </div>
            )}
          </div>

          {/* Right Panel: Resource Selector & Pixel Inputs */}
          <div className="col-span-12 lg:col-span-4 space-y-4">
            <div className="bg-[color-mix(in_srgb,var(--theme-page)_60%,transparent)] p-4 rounded-[8px] space-y-2.5">
              <span className="text-[10px] uppercase tracking-widest font-semibold text-[color:var(--theme-secondary)] block">
                Resources in Zone ({zoneResources.length})
              </span>
              {zoneResources.length === 0 ? (
                <p className="text-xs text-[color:var(--theme-secondary)]">
                  No resources belong to this zone yet. Assign resources to this zone first.
                </p>
              ) : (
                <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                  {zoneResources.map((r) => {
                    const active = r.id === selectedId;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => selectResource(r)}
                        className={`w-full text-left px-3 py-2 rounded-[6px] text-xs flex items-center justify-between transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--theme-solid)] text-[color:var(--theme-solid-text)]'
                            : 'bg-[var(--theme-card)] text-[color:var(--theme-ink)] hover:bg-[var(--theme-input)] border border-[var(--theme-border)]'
                        }`}
                      >
                        <div className="truncate pr-2">
                          <div className="font-bold truncate">{r.name}</div>
                          <div className={`text-[10px] ${active ? 'text-white/75' : 'text-[color:var(--theme-secondary)]'}`}>
                            {r.type} · Cap {r.capacity}
                          </div>
                        </div>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-[4px] shrink-0 ${
                            r.mapPosition
                              ? active
                                ? 'bg-[#4CAF7D] text-white'
                                : 'bg-[var(--theme-success-wash)] text-[color:var(--theme-success)]'
                              : active
                                ? 'bg-white/20 text-white'
                                : 'bg-[var(--theme-page)] text-[color:var(--theme-secondary)]'
                          }`}
                        >
                          {r.mapPosition ? 'Mapped' : 'Unmapped'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {selected && (
              <div className="bg-[color-mix(in_srgb,var(--theme-page)_60%,transparent)] p-4 rounded-[8px] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-widest font-semibold text-[color:var(--theme-secondary)]">
                    Pixel Coordinates (Original Image)
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <label className="block">
                    <span className="text-[11px] font-semibold text-[color:var(--theme-ink)]">X (px)</span>
                    <input
                      aria-label="Position X"
                      type="number"
                      min={0}
                      max={mapWidth - 1}
                      value={draft.x}
                      onChange={(e) => setDraft((d) => ({ ...d, x: Number(e.target.value) }))}
                      className="mt-1 w-full h-9 px-2.5 rounded-[6px] bg-[var(--theme-input)] border border-[var(--theme-border)] text-xs font-mono"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-semibold text-[color:var(--theme-ink)]">Y (px)</span>
                    <input
                      aria-label="Position Y"
                      type="number"
                      min={0}
                      max={mapHeight - 1}
                      value={draft.y}
                      onChange={(e) => setDraft((d) => ({ ...d, y: Number(e.target.value) }))}
                      className="mt-1 w-full h-9 px-2.5 rounded-[6px] bg-[var(--theme-input)] border border-[var(--theme-border)] text-xs font-mono"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-semibold text-[color:var(--theme-ink)]">Width (px)</span>
                    <input
                      aria-label="Position Width"
                      type="number"
                      min={1}
                      max={mapWidth}
                      value={draft.width}
                      onChange={(e) => setDraft((d) => ({ ...d, width: Number(e.target.value) }))}
                      className="mt-1 w-full h-9 px-2.5 rounded-[6px] bg-[var(--theme-input)] border border-[var(--theme-border)] text-xs font-mono"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-semibold text-[color:var(--theme-ink)]">Height (px)</span>
                    <input
                      aria-label="Position Height"
                      type="number"
                      min={1}
                      max={mapHeight}
                      value={draft.height}
                      onChange={(e) => setDraft((d) => ({ ...d, height: Number(e.target.value) }))}
                      className="mt-1 w-full h-9 px-2.5 rounded-[6px] bg-[var(--theme-input)] border border-[var(--theme-border)] text-xs font-mono"
                    />
                  </label>
                </div>

                {isOutOfBounds && (
                  <p role="alert" className="text-xs text-[color:var(--theme-danger)] font-semibold">
                    Coordinates must stay within 0..{mapWidth} × 0..{mapHeight} px with positive size.
                  </p>
                )}

                {error && (
                  <p role="alert" className="text-xs text-[color:var(--theme-danger)] font-semibold bg-[var(--theme-danger-wash)] p-2.5 rounded-[6px]">
                    {error}
                  </p>
                )}

                {notice && (
                  <p role="status" className="text-xs text-[color:var(--theme-success)] font-semibold bg-[var(--theme-success-wash)] p-2.5 rounded-[6px]">
                    {notice}
                  </p>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={saving || isOutOfBounds}
                    onClick={handleSavePosition}
                    className="flex-1 py-2 rounded-[6px] bg-[#D97757] text-[#242424] text-xs font-bold hover:opacity-95 disabled:opacity-50 cursor-pointer"
                  >
                    {saving ? 'Saving…' : 'Save Position'}
                  </button>
                  {selected.mapPosition && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleClearPosition}
                      className="px-3 py-2 rounded-[6px] bg-[var(--theme-input)] border border-[var(--theme-border)] text-[color:var(--theme-ink)] text-xs font-semibold hover:bg-[var(--theme-page)] disabled:opacity-50 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
