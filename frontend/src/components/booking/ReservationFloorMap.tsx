import * as Popover from '@radix-ui/react-popover';
import { Map } from 'lucide-react';
import { motion } from 'motion/react';
import { popoverMotion } from '@/lib/workspaceMotion';
import { useWorkspaceReducedMotion } from '@/lib/workspaceMotionPreference';
import type { Resource, Zone } from '@/types/api';

export function ReservationFloorMap({ resource, zone }: { resource: Resource; zone?: Zone }) {
  if (!zone?.floorMapUrl) return null;
  const { mapPosition } = resource;

  return <figure className="reservation-floor-map">
    {mapPosition && zone.floorMapWidth && zone.floorMapHeight
      ? <svg viewBox={`0 0 ${zone.floorMapWidth} ${zone.floorMapHeight}`} role="img" aria-label={`2D floor map showing ${resource.name}`}>
        <image href={zone.floorMapUrl} width={zone.floorMapWidth} height={zone.floorMapHeight} />
        <rect {...mapPosition} fill="#d9775760" stroke="#873c29" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      </svg>
      : <img src={zone.floorMapUrl} alt={`2D floor map for ${zone.name}`} loading="lazy" />}
    <figcaption>2D floor map · {zone.name}</figcaption>
  </figure>;
}

export function ReservationMapAction({ resource, zone, compact = false }: {
  resource: Resource; zone?: Zone; compact?: boolean;
}) {
  const reduced = useWorkspaceReducedMotion();
  if (!zone?.floorMapUrl) return null;

  return <Popover.Root>
    <Popover.Trigger type="button" className={compact ? 'schedule-map-button' : 'planner-button'}
      aria-label={compact ? `View 2D floor map for ${resource.name}` : undefined}
      title={compact ? 'View 2D floor map' : undefined}>
      <Map size={compact ? 14 : 16} aria-hidden="true" />{!compact && '2D floor map'}
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content asChild className="workspace-popover reservation-map-popover" sideOffset={8} collisionPadding={12} aria-label={`Floor map for ${resource.name}`}>
        <motion.div {...popoverMotion(reduced)}>
          <strong>{resource.name}</strong>
          <ReservationFloorMap resource={resource} zone={zone} />
          <Popover.Close type="button" className="planner-button">Close map</Popover.Close>
        </motion.div>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}
