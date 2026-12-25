import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { Bell, CalendarCheck, CalendarClock, CalendarX, Gauge } from 'lucide-react';
import { motion } from 'motion/react';
import { useWorkspaceReducedMotion } from '@/lib/workspaceMotionPreference';
import { useAuth } from '@/context/AuthContext';
import { getSessionVersion } from '@/lib/authStorage';
import { businessTime, formatBookingDate } from '@/lib/bookingTime';
import { popoverMotion } from '@/lib/workspaceMotion';
import { notificationApi } from '@/services/notificationApi';
import type { NotificationRecord } from '@/services/notificationApi';

// Older cancellation messages embed the booking instant as UTC text.
const displayMessage = (item: NotificationRecord): string => {
  if (item.type !== 'BOOKING_CANCELLED') return item.message;
  return item.message.replace(/\((\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)\)(?= cancelled by )/, (original, instant: string) => {
    if (Number.isNaN(Date.parse(instant))) return original;
    return `(${formatBookingDate(instant)} ${businessTime(instant)} UTC+7)`;
  });
};

const notificationIcons = {
  BOOKING_CONFIRMED: CalendarCheck,
  BOOKING_REMINDER: CalendarClock,
  BOOKING_CANCELLED: CalendarX,
  UTILIZATION_ALERT: Gauge,
} satisfies Record<NotificationRecord['type'], typeof Bell>;

const timeAgo = (instant: string) => {
  const age = Math.floor((Date.now() - Date.parse(instant)) / 60000);
  if (!Number.isFinite(age)) return '';
  if (age < 0) return formatBookingDate(instant);
  if (age < 1) return 'Just now';
  if (age < 60) return `${age}m ago`;
  if (age < 1440) return `${Math.floor(age / 60)}h ago`;
  return `${Math.floor(age / 1440)}d ago`;
};

export const NotificationBell: React.FC = () => {
  const { user } = useAuth();
  return <UserNotifications key={user?.id} userId={user?.id} />;
};

const UserNotifications = ({ userId }: { userId?: string }) => {
  const reduced = useWorkspaceReducedMotion();
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [countError, setCountError] = useState(false);
  const countPendingRefresh = useRef(false);
  const [response, setResponse] = useState<{ key: string; items: NotificationRecord[]; last: boolean; failed?: boolean }>();
  const [page, setPage] = useState(0);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const key = `${page}/${unreadOnly}/${revision}`;
  const current = response?.key === key ? response : undefined;
  const loading = saving || !current;
  const items = current?.items ?? [];
  const last = current?.last ?? true;
  const error = current?.failed ? 'Could not load notifications.' : saveError;
  const reload = () => {
    setSaveError(null);
    setRevision(value => value + 1);
  };
  const countBusy = useRef<number | null>(null);
  const generation = useRef(0);

  const refreshCount = useCallback(async () => {
    if (!userId || countBusy.current === generation.current) return;
    const version = getSessionVersion(); const request = generation.current;
    countBusy.current = request;
    try {
      do {
        countPendingRefresh.current = false;
        try {
          const result = await notificationApi.list(0, false, 1);
          if (getSessionVersion() === version && generation.current === request && !countPendingRefresh.current) {
            setCount(result.page.totalElements); setCountError(false);
          }
        } catch {
          if (getSessionVersion() === version && generation.current === request && !countPendingRefresh.current) setCountError(true);
        }
      } while (countPendingRefresh.current && getSessionVersion() === version && generation.current === request);
    } finally {
      if (countBusy.current === request) countBusy.current = null;
    }
  }, [userId]);

  useEffect(() => {
    generation.current += 1;
    void refreshCount();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void refreshCount(); }, 60000);
    const onVisible = () => { if (document.visibilityState === 'visible') void refreshCount(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { generation.current += 1; window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [userId, refreshCount]);

  useEffect(() => {
    if (!open) return;
    let active = true; const version = getSessionVersion(); const request = generation.current;
    notificationApi.list(page, unreadOnly ? false : undefined).then(result => {
      if (active && getSessionVersion() === version && generation.current === request) {
        if (result.items.length === 0 && page > 0) { setPage(current => current - 1); return; }
        setResponse({ key, items: result.items, last: result.page.last });
      }
    }).catch(() => {
      if (active && getSessionVersion() === version && generation.current === request) {
        setResponse({ key, items: [], last: true, failed: true });
      }
    });
    void refreshCount();
    return () => { active = false; };
  }, [open, page, unreadOnly, key, refreshCount]);

  const mutate = async (id?: string) => {
    const version = getSessionVersion(); const request = generation.current;
    setSaveError(null); setSaving(true);
    try {
      if (id) await notificationApi.markRead(id); else await notificationApi.markAllRead();
      if (getSessionVersion() === version && generation.current === request) {
        reload();
        if (countBusy.current === request) countPendingRefresh.current = true;
        else void refreshCount();
      }
    } catch { if (getSessionVersion() === version && generation.current === request) setSaveError('Could not update notifications. Please retry.'); }
    finally { if (getSessionVersion() === version && generation.current === request) setSaving(false); }
  };

  return <Popover.Root open={open} onOpenChange={next => { if (next) reload(); setOpen(next); }}>
    <Popover.Trigger asChild>
      <button type="button" className="notification-trigger"
        aria-label={countError ? 'Notifications, unread count unavailable' : count ? `Notifications, ${count} unread` : 'Notifications'}>
        <Bell aria-hidden="true" size={20} />
        {count !== null && count > 0 && <span aria-hidden="true" className="notification-badge">{count > 99 ? '99+' : count}</span>}
      </button>
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content asChild align="end" sideOffset={10} collisionPadding={12} aria-label="Notifications"
        className="workspace-popover notification-popover">
        <motion.div {...popoverMotion(Boolean(reduced))}>
          <header className="notification-header">
            <h2>Notifications</h2>
            <button type="button" disabled={loading || count === 0} onClick={() => void mutate()}>Mark all as read</button>
          </header>
          <div className="notification-scroll" aria-busy={loading}>
            {loading && <p className="notification-message" role="status">Loading…</p>}
            {error && <p className="notification-message" role="alert">
              {error} <button type="button" onClick={reload}>Retry</button>
            </p>}
            {!loading && !error && !items.length && <p className="notification-message">
              {unreadOnly ? 'No unread notifications.' : 'No notifications yet.'}
            </p>}
            {!error && <ul className="notification-list">
              {items.map(item => {
                const Icon = notificationIcons[item.type] ?? Bell;
                const message = displayMessage(item);
                const content = <>
                  <span className="notification-icon"><Icon aria-hidden="true" size={18} /></span>
                  <span className="notification-copy">
                    <strong>{item.title}</strong>
                    <span className="notification-description" title={message}>{message}</span>
                  </span>
                  <time dateTime={item.createdAt}>{timeAgo(item.createdAt)}</time>
                </>;
                return <li key={item.id}>
                  {item.isRead ? <div className="notification-row">{content}</div> :
                    <button type="button" className="notification-row" data-unread disabled={loading}
                      aria-label={`Mark ${item.title} as read`} onClick={() => void mutate(item.id)}>
                      <span className="sr-only">Unread</span>
                      {content}
                    </button>}
                </li>;
              })}
            </ul>}
          </div>
          <footer className="notification-footer">
            <label><input type="checkbox" checked={unreadOnly}
              onChange={event => { setUnreadOnly(event.target.checked); setPage(0); reload(); }} /> Unread only</label>
            {(page > 0 || !last) && <div className="notification-pages">
              <button type="button" disabled={page === 0 || loading} onClick={() => setPage(p => p - 1)}>Previous</button>
              <span>Page {page + 1}</span>
              <button type="button" disabled={last || loading} onClick={() => setPage(p => p + 1)}>Next</button>
            </div>}
          </footer>
        </motion.div>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
};
