import { apiRequest } from '../lib/api.ts';
import type { NotificationType } from '../types/api.ts';
import type { PageResponse } from './analyticsApi.ts';

export interface NotificationRecord {
  id: string; type: NotificationType; title: string; message: string;
  bookingId: string | null; alertId: string | null; isRead: boolean; readAt: string | null; createdAt: string;
}
export const notificationApi = {
  list: (page = 0, read?: boolean, size = 10) => {
    const params = new URLSearchParams({ page: String(page), size: String(size), sort: 'createdAt,desc' });
    if (read !== undefined) params.set('read', String(read));
    return apiRequest<PageResponse<NotificationRecord>>(`/api/v1/notifications?${params}`);
  },
  markRead: (id: string) => apiRequest<NotificationRecord>(`/api/v1/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' }),
  markAllRead: () => apiRequest<void>('/api/v1/notifications/read-all', { method: 'PATCH' }),
  getSettings: () => apiRequest<{ reminderMinutesBefore: number }>('/api/v1/system/settings'),
  updateSettings: (reminderMinutesBefore: number) => apiRequest<{ reminderMinutesBefore: number }>('/api/v1/system/settings', {
    method: 'PATCH', body: JSON.stringify({ reminderMinutesBefore }),
  }),
};
