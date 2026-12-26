import { useState, type CSSProperties } from 'react';
import { AnimatePresence, MotionConfig } from 'motion/react';
import { useLocation, useNavigate, useOutlet } from 'react-router-dom';
import { BookingModal } from '@/components/booking/BookingModal';
import { analyticsCache } from '@/lib/analyticsCache';
import { screenCache } from '@/lib/screenCache';
import { workspaceMotion } from '@/lib/workspaceMotion';
import { useWorkspaceReducedMotion } from '@/lib/workspaceMotionPreference';
import { resourceCache } from '@/lib/resourceCache';
import type { Resource } from '@/types/api';
import { Header } from './Header';
import { Sidebar } from './Sidebar';
import { WorkspaceRoute } from './WorkspaceMotion';
import './workspace.css';

export interface ReservationSelection {
  resourceId: string;
  resource?: Resource;
  date: string;
  startTime: string;
  endTime: string;
}

export interface WorkspaceContext {
  bookingRevision: number;
  refreshRevision: number;
  onOpenBookingModal: (selection?: ReservationSelection) => void;
}

export function AppLayout() {
  const [reservation, setReservation] = useState<ReservationSelection | true | null>(null);
  const [bookingRevision, setBookingRevision] = useState(0);
  const [refreshRevision, setRefreshRevision] = useState(0);
  const reduced = useWorkspaceReducedMotion();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const openReservation: WorkspaceContext['onOpenBookingModal'] = (selection) => {
    setReservation(selection?.resourceId ? selection : true);
  };
  const handleRefresh = () => {
    resourceCache.invalidate();
    analyticsCache.invalidate();
    screenCache.clear();
    setRefreshRevision(previous => previous + 1);
  };
  const canRefresh = !pathname.startsWith('/help') && !pathname.startsWith('/profile');
  const selected = reservation === true ? null : reservation;
  const outlet = useOutlet({
    bookingRevision,
    refreshRevision,
    onOpenBookingModal: openReservation,
  } satisfies WorkspaceContext);

  return (
    <MotionConfig reducedMotion={reduced ? 'always' : 'user'}>
      <div className="workspace" data-fixed-rail data-reduced-motion={reduced}
        style={{
          '--ws-motion-micro': `${workspaceMotion.micro}s`,
          '--ws-motion-reduced': `${workspaceMotion.reduced}s`,
          '--ws-motion-ease': workspaceMotion.cssEase,
        } as CSSProperties}>
        <Sidebar />
        <div className="workspace-body">
          <Header
            pathname={pathname}
            onNavigate={navigate}
            onRefresh={canRefresh ? handleRefresh : undefined}
            refreshRevision={refreshRevision}
          />
          <main className="workspace-main">
            <AnimatePresence mode="wait">
              <WorkspaceRoute key={pathname}>{outlet}</WorkspaceRoute>
            </AnimatePresence>
          </main>
        </div>
        {reservation && <BookingModal
          isOpen
          resources={selected?.resource ? [selected.resource] : undefined}
          initialResourceId={selected?.resourceId}
          initialDate={selected?.date}
          initialStartTime={selected?.startTime}
          initialEndTime={selected?.endTime}
          onClose={() => setReservation(null)}
          onBookingSuccess={() => {
            analyticsCache.invalidate();
            screenCache.clear();
            setBookingRevision(previous => previous + 1);
          }}
        />}
      </div>
    </MotionConfig>
  );
}
