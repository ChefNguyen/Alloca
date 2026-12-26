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

const FRESH_LIST_MS = 15_000;

export const NotificationBell: React.FC<{ refreshRevision?: number }> = ({ refreshRevision = 0 }) => {
  const { user } = useAuth();
  return <UserNotifications key={user?.id} userId={user?.id} refreshRevision={refreshRevision} />;
};

const UserNotifications = ({ userId, refreshRevision = 0 }: { userId?: string; refreshRevision?: number }) => {
  const reduced = useWorkspaceReducedMotion();
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [countError, setCountError] = useState(false);
  const countPendingRefresh = useRef(false);
  const [response, setResponse] = useState<{
    key: string; scope: string; items: NotificationRecord[]; last: boolean; failed?: boolean; fetchedAt: number; syncedCount: number | null;
  }>();
  const [page, setPage] = useState(0);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [pendingId, setPendingId] = useState<string | 'all' | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const scope = `${page}/${unreadOnly}`;
  const key = `${scope}/${revision}/${refreshRevision}`;
  const current = response?.key === key ? response : undefined;
  const visibleResponse = response && !response.failed ? response : undefined;
  const initialLoading = !response || (response.failed && !current);
  const refreshing = !initialLoading && !current;
  const busy = pendingId !== null;
  const items = visibleResponse?.items ?? [];
  const last = visibleResponse?.last ?? true;
  const error = current?.failed ? 'Could not load notifications.' : saveError;
  const reload = () => {
    setSaveError(null);
    setRevision(value => value + 1);
  };
  const countBusy = useRef<number | null>(null);
  const generation = useRef(0);
  const inFlightListKey = useRef<string | null>(null);
  const countRef = useRef<number | null>(count);
  useEffect(() => { countRef.current = count; }, [count]);

  const isResponseFresh = useCallback((candidate: typeof response) => {
    if (!candidate || candidate.failed || candidate.key !== key) return false;
    if (count !== null && candidate.syncedCount !== null && candidate.syncedCount !== count) return false;
    return Date.now() - candidate.fetchedAt < FRESH_LIST_MS;
  }, [key, count]);

  const loadList = useCallback((targetKey: string, targetScope: string, targetPage: number, targetUnreadOnly: boolean) => {
    if (!userId || inFlightListKey.current === targetKey) return;
    const version = getSessionVersion();
    const request = generation.current;
    inFlightListKey.current = targetKey;
    void notificationApi.list(targetPage, targetUnreadOnly ? false : undefined).then(result => {
      if (getSessionVersion() === version && generation.current === request) {
        if (result.items.length === 0 && targetPage > 0) {
          setPage(currentPage => Math.max(0, currentPage - 1));
          return;
        }
        const nextSyncedCount = targetUnreadOnly && targetPage === 0 ? result.page.totalElements : countRef.current;
        setResponse({
          key: targetKey, scope: targetScope, items: result.items, last: result.page.last,
          fetchedAt: Date.now(), syncedCount: nextSyncedCount,
        });
        if (targetUnreadOnly && targetPage === 0) {
          setCount(result.page.totalElements);
          setCountError(false);
        }
      }
    }).catch(() => {
      if (getSessionVersion() === version && generation.current === request) {
        setResponse({
          key: targetKey, scope: targetScope, items: [], last: true, failed: true,
          fetchedAt: Date.now(), syncedCount: countRef.current,
        });
      }
    }).finally(() => {
      if (inFlightListKey.current === targetKey) inFlightListKey.current = null;
    });
  }, [userId]);

  const prefetchList = useCallback(() => {
    if (open || !userId || busy) return;
    if (isResponseFresh(response)) return;
    loadList(key, scope, page, unreadOnly);
  }, [open, userId, busy, response, isResponseFresh, loadList, key, scope, page, unreadOnly]);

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
    if (refreshRevision === 0) return;
    if (countBusy.current === generation.current) countPendingRefresh.current = true;
    else void refreshCount();
  }, [refreshRevision, refreshCount]);

  useEffect(() => {
    if (!open) return;
    if (!isResponseFresh(response)) {
      loadList(key, scope, page, unreadOnly);
    }
    if (!(unreadOnly && page === 0)) {
      void refreshCount();
    }
  }, [open, page, unreadOnly, key, scope, response, isResponseFresh, loadList, refreshCount]);

  const mutate = async (id?: string) => {
    const version = getSessionVersion(); const request = generation.current;
    setSaveError(null);
    setPendingId(id ?? 'all');
    try {
      if (id) await notificationApi.markRead(id); else await notificationApi.markAllRead();
      if (getSessionVersion() === version && generation.current === request) {
        setResponse(previous => {
          if (!previous || previous.failed) return previous;
          const nextItems = id
            ? unreadOnly
              ? previous.items.filter(item => item.id !== id)
              : previous.items.map(item => (item.id === id ? { ...item, isRead: true } : item))
            : unreadOnly
              ? []
              : previous.items.map(item => ({ ...item, isRead: true }));
          return { ...previous, items: nextItems };
        });
        setCount(previous => {
          if (previous === null) return previous;
          return id ? Math.max(0, previous - 1) : 0;
        });
        reload();
        if (countBusy.current === request) countPendingRefresh.current = true;
        else void refreshCount();
      }
    } catch { if (getSessionVersion() === version && generation.current === request) setSaveError('Could not update notifications. Please retry.'); }
    finally { if (getSessionVersion() === version && generation.current === request) setPendingId(null); }
  };

  return <Popover.Root open={open} onOpenChange={next => {
    if (next) {
      const isFreshOrInFlight = inFlightListKey.current === key || isResponseFresh(response);
      if (!isFreshOrInFlight) reload();
    }
    setOpen(next);
  }}>
    <Popover.Trigger asChild>
      <button type="button" className="notification-trigger"
        onPointerEnter={prefetchList} onFocus={prefetchList}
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
            <button type="button" disabled={initialLoading || busy || count === 0} onClick={() => void mutate()}>
              {pendingId === 'all' ? 'Marking…' : 'Mark all as read'}
            </button>
          </header>
          <div className="notification-scroll" aria-busy={initialLoading || busy}>
            {initialLoading && <p className="notification-message" role="status">Loading…</p>}
            {error && <p className="notification-message" role="alert">
              {error} <button type="button" onClick={reload}>Retry</button>
            </p>}
            {!initialLoading && !refreshing && !error && !items.length && <p className="notification-message">
              {unreadOnly ? 'No unread notifications.' : 'No notifications yet.'}
            </p>}
            {!initialLoading && !error && items.length > 0 && (
              <ul className="notification-list" data-refreshing={refreshing && response?.scope !== scope ? 'true' : undefined}>
                {items.map(item => {
                  const Icon = notificationIcons[item.type] ?? Bell;
                  const message = displayMessage(item);
                  const rowPending = pendingId === item.id || pendingId === 'all';
                  const content = <>
                    <span className="notification-icon"><Icon aria-hidden="true" size={18} /></span>
                    <span className="notification-copy">
                      <strong>{item.title}</strong>
                      <span className="notification-description">{message}</span>
                    </span>
                    <time dateTime={item.createdAt}>{timeAgo(item.createdAt)}</time>
                  </>;
                  return <li key={item.id}>
                    {item.isRead ? <div className="notification-row">{content}</div> :
                      <button type="button" className="notification-row" data-unread data-pending={rowPending ? 'true' : undefined}
                        disabled={busy} aria-busy={rowPending || undefined}
                        aria-label={`Mark ${item.title} as read`} onClick={() => void mutate(item.id)}>
                        <span className="sr-only">Unread</span>
                        {content}
                      </button>}
                  </li>;
                })}
              </ul>
            )}
          </div>
          <footer className="notification-footer">
            <label><input type="checkbox" checked={unreadOnly}
              onChange={event => { setUnreadOnly(event.target.checked); setPage(0); reload(); }} /> Unread only</label>
            {(page > 0 || !last) && <div className="notification-pages">
              <button type="button" disabled={page === 0 || initialLoading || busy} onClick={() => setPage(p => p - 1)}>Previous</button>
              <span>Page {page + 1}</span>
              <button type="button" disabled={last || initialLoading || busy} onClick={() => setPage(p => p + 1)}>Next</button>
            </div>}
          </footer>
        </motion.div>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
};
