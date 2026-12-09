import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { Bell, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { getSessionVersion } from '@/lib/authStorage';
import { businessTime, formatBookingDate } from '@/lib/bookingTime';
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

export const NotificationBell: React.FC = () => {
  const { user } = useAuth();
  const userId = user?.id;
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [countError, setCountError] = useState(false);
  const countPendingRefresh = useRef(false);
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [page, setPage] = useState(0);
  const [last, setLast] = useState(true);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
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
    generation.current += 1; setCount(null); setItems([]); setPage(0); setOpen(false); setCountError(false); countBusy.current = null; countPendingRefresh.current = false;
    void refreshCount();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void refreshCount(); }, 60000);
    const onVisible = () => { if (document.visibilityState === 'visible') void refreshCount(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { generation.current += 1; window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [userId, refreshCount]);

  useEffect(() => {
    if (!open) return;
    let active = true; const version = getSessionVersion(); const request = generation.current;
    setLoading(true); setError(null); setItems([]);
    notificationApi.list(page, unreadOnly ? false : undefined).then(result => {
      if (active && getSessionVersion() === version && generation.current === request) {
        if (result.items.length === 0 && page > 0) { setPage(current => current - 1); return; }
        setItems(result.items); setLast(result.page.last);
      }
    }).catch(() => { if (active && getSessionVersion() === version && generation.current === request) setError('Could not load notifications.'); })
      .finally(() => { if (active && getSessionVersion() === version && generation.current === request) setLoading(false); });
    void refreshCount();
    return () => { active = false; };
  }, [open, page, unreadOnly, revision, refreshCount]);

  const mutate = async (id?: string) => {
    const version = getSessionVersion(); const request = generation.current;
    setError(null); setLoading(true);
    try {
      if (id) await notificationApi.markRead(id); else await notificationApi.markAllRead();
      if (getSessionVersion() === version && generation.current === request) {
        setRevision(v => v + 1);
        if (countBusy.current === request) countPendingRefresh.current = true;
        else void refreshCount();
      }
    } catch { if (getSessionVersion() === version && generation.current === request) setError('Could not update notifications. Please retry.'); }
    finally { if (getSessionVersion() === version && generation.current === request) setLoading(false); }
  };

  return <Popover.Root open={open} onOpenChange={setOpen}>
    <Popover.Trigger asChild><button type="button" aria-label={countError ? 'Notifications, unread count unavailable' : count ? `Notifications, ${count} unread` : 'Notifications'} className="relative flex h-11 w-11 items-center justify-center rounded-full border border-[#D7D1C8] bg-[#FAFAF8] text-[#242424] hover:bg-white"><Bell aria-hidden="true" size={20} />{count !== null && count > 0 && <span aria-hidden="true" className="absolute right-0.5 top-0.5 min-w-4 h-4 rounded-full bg-[#B95739] px-1 text-[10px] font-bold leading-4 text-white">{count}</span>}</button></Popover.Trigger>
    <Popover.Portal><Popover.Content align="end" sideOffset={10} collisionPadding={12} aria-label="Notifications" className="z-[70] w-[390px] max-w-[calc(100vw-24px)] overflow-hidden rounded-[10px] border border-[#DED8CE] bg-[#FAFAF8] shadow-xl">
      <div className="flex justify-between px-5 pt-5"><div><p className="text-[10px] font-semibold tracking-[0.14em] text-[#756B60]">YOUR ACTIVITY</p><h2 className="mt-1 font-editorial text-2xl">Notifications</h2></div><Popover.Close aria-label="Close notifications" className="flex h-11 w-11 items-center justify-center"><X size={18} /></Popover.Close></div>
      <div className="flex items-center justify-between border-b border-[#E7E1D8] px-5"><label className="text-xs"><input type="checkbox" checked={unreadOnly} onChange={e => { setUnreadOnly(e.target.checked); setPage(0); }} /> Unread only</label><button type="button" disabled={loading || count === 0} onClick={() => void mutate()} className="min-h-11 text-xs font-semibold text-[#97432A] disabled:opacity-50">Mark all as read</button></div>
      <div className="max-h-80 overflow-y-auto px-5">{loading && <p role="status" className="py-4 text-xs">Loading…</p>}{error && <p role="alert" className="py-4 text-xs">{error} <button type="button" onClick={() => setRevision(v => v + 1)}>Retry</button></p>}{!loading && !error && !items.length && <p className="py-6 text-sm">No notifications yet.</p>}{!error && items.map(item => <article key={item.id} className="border-b border-[#E7E1D8] py-4"><div className="flex justify-between gap-3"><strong className="text-xs">{item.title}</strong>{!item.isRead && <button type="button" disabled={loading} onClick={() => void mutate(item.id)} className="text-xs text-[#97432A]">Mark read</button>}</div><p className="mt-1 text-xs text-[#514A43]">{displayMessage(item)}</p><span className="text-[11px] text-[#756B60]">{item.isRead ? 'Read' : 'Unread'}</span></article>)}</div>
      <div className="flex justify-between border-t border-[#E7E1D8] px-5 py-3 text-xs"><button type="button" disabled={page === 0 || loading} onClick={() => setPage(p => p - 1)}>Previous</button><span>Page {page + 1}</span><button type="button" disabled={last || loading} onClick={() => setPage(p => p + 1)}>Next</button></div>
    </Popover.Content></Popover.Portal>
  </Popover.Root>;
};
