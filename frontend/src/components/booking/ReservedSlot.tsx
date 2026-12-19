import { useState } from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';
import { motion } from 'motion/react';
import { businessTime, formatBookingDate } from '@/lib/bookingTime';
import { popoverMotion } from '@/lib/workspaceMotion';
import { useWorkspaceReducedMotion } from '@/lib/workspaceMotionPreference';
import type { TimeSlot } from '@/services/bookingApi';
import type { Resource, Zone } from '@/types/api';
import { ReservationFloorMap, ReservationMapAction } from './ReservationFloorMap';

interface ReservedSlotProps {
  resource: Resource;
  slot: TimeSlot;
  typeLabel: string;
  zone?: Zone;
}

export function ReservedSlot({ resource, slot, typeLabel, zone }: ReservedSlotProps) {
  const reduced = useWorkspaceReducedMotion();
  const [open, setOpen] = useState(false);
  const interval = `${businessTime(slot.startTime)}–${businessTime(slot.endTime)}`;
  const location = resource.zone
    ? [resource.zone.building, resource.zone.floor, resource.zone.name].filter(Boolean).join(' · ')
    : 'Unassigned zone';

  return <div className="schedule-reserved-actions">
    <Tooltip.Root open={open} onOpenChange={setOpen}>
    <Tooltip.Trigger asChild>
      <button type="button" className="schedule-reserved-button" aria-label={`Reserved ${resource.name}, ${interval}`}
        onClick={event => { event.preventDefault(); setOpen(true); }}>
        <span aria-hidden="true">-</span>
      </button>
    </Tooltip.Trigger>
    <Tooltip.Portal>
      <Tooltip.Content asChild sideOffset={6} collisionPadding={12} className="workspace-popover schedule-reservation-tooltip"
        aria-label={`${resource.name}. ${formatBookingDate(slot.startTime)}, ${interval} ICT. ${typeLabel}, ${resource.capacity} seats. ${location}. ${resource.description ?? ''}`}>
        <motion.div {...popoverMotion(reduced)}>
          <strong>{resource.name}</strong>
          <p className="schedule-reservation-time">{formatBookingDate(slot.startTime)} · {interval} ICT</p>
          <dl>
            <dt>Location</dt><dd>{location}</dd>
            <dt>Type</dt><dd>{typeLabel}</dd>
            <dt>Capacity</dt><dd>{resource.capacity} {resource.capacity === 1 ? 'seat' : 'seats'}</dd>
            {resource.description && <><dt>Description</dt><dd>{resource.description}</dd></>}
          </dl>
          <ReservationFloorMap resource={resource} zone={zone} />
        </motion.div>
      </Tooltip.Content>
    </Tooltip.Portal>
    </Tooltip.Root>
    <ReservationMapAction resource={resource} zone={zone} compact />
  </div>;
}
