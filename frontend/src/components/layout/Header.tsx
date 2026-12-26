import * as Popover from '@radix-ui/react-popover';
import { MessageCircle, RefreshCw, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useWorkspaceReducedMotion } from '@/lib/workspaceMotionPreference';
import { popoverMotion, workspaceMotion } from '@/lib/workspaceMotion';
import { NotificationBell } from './NotificationBell';
import { WorkspaceSearch } from './WorkspaceSearch';

const pageHeadings: Record<string, { title: string; description?: string }> = {
  '': { title: 'Schedule', description: 'Find a space and select a free time to book it.' },
  'my-calendar': { title: 'My calendar', description: 'See your reservations by day.' },
  'my-bookings': { title: 'My bookings', description: 'Manage your reservations and history. Times shown in UTC+7.' },
  analytics: { title: 'Analytics', description: 'Track space utilization and booking trends.' },
  administration: { title: 'Administration', description: 'Manage resources, schedules, users and workspace settings.' },
  profile: { title: 'Settings', description: 'Manage your account and workspace preferences.' },
  help: { title: 'Help center', description: 'Find answers about booking and navigating Alloca.' },
};

interface HeaderProps {
  onNavigate?: (path: string) => void;
  onRefresh?: () => void;
  refreshRevision?: number;
  pathname?: string;
}

export function Header({ onNavigate, onRefresh, refreshRevision = 0, pathname = '/' }: HeaderProps) {
  const heading = pageHeadings[pathname.split('/')[1]];
  const reduced = useWorkspaceReducedMotion();

  return (
    <header className="workspace-header">
      {heading && <div className="workspace-title">
        <h1>{heading.title}</h1>
        {heading.description && <p>{heading.description}</p>}
      </div>}
      <div className="workspace-header-actions">
        <WorkspaceSearch onNavigate={onNavigate} />
        {onRefresh && (
          <motion.button
            type="button"
            className="workspace-refresh-trigger"
            aria-label="Refresh"
            title="Refresh"
            onClick={onRefresh}
            whileTap={reduced ? undefined : { scale: workspaceMotion.pressScale }}
            transition={workspaceMotion.pressSpring}
          >
            <motion.span
              className="workspace-refresh-icon"
              animate={{ rotate: reduced ? 0 : refreshRevision * 360 }}
              transition={{ duration: reduced ? 0 : 0.42, ease: workspaceMotion.enterEase }}
              aria-hidden="true"
            >
              <RefreshCw size={18} strokeWidth={1.75} />
            </motion.span>
          </motion.button>
        )}
        <Popover.Root>
          <Popover.Trigger asChild>
            <motion.button type="button" className="workspace-message-trigger" aria-label="Messages"
              whileTap={reduced ? undefined : { scale: workspaceMotion.pressScale }} transition={workspaceMotion.pressSpring}>
              <MessageCircle size={19} aria-hidden="true" />
            </motion.button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content asChild align="end" sideOffset={10} collisionPadding={12} aria-label="Messages" className="workspace-popover workspace-messages">
              <motion.div {...popoverMotion(Boolean(reduced))}>
                <div className="workspace-messages-heading">
                  <h2>Messages</h2>
                  <Popover.Close aria-label="Close messages"><X size={17} aria-hidden="true" /></Popover.Close>
                </div>
                <p>Direct messaging isn’t available yet.</p>
              </motion.div>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
        <NotificationBell refreshRevision={refreshRevision} />
      </div>
    </header>
  );
}
