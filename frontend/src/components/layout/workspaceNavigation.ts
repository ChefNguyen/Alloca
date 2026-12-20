import { CalendarDays, ChartNoAxesColumn, CircleHelp, ClipboardList, Settings, Table2 } from 'lucide-react';
import type { Role } from '@/types/api';

const links = [
  { to: '/', label: 'Schedule', Icon: Table2, keywords: 'reserve availability rooms' },
  { to: '/my-calendar', label: 'My calendar', Icon: CalendarDays, keywords: 'agenda reservations' },
  { to: '/my-bookings', label: 'Bookings', Icon: ClipboardList, keywords: 'reservation history' },
];

const management = [
  { to: '/analytics', label: 'Analytics', Icon: ChartNoAxesColumn, keywords: 'reports usage' },
];

const settings = { to: '/profile', label: 'Settings', Icon: Settings, keywords: 'account profile appearance password' };
const administration = { ...settings, to: '/administration', label: 'Administration', keywords: 'settings admin users' };
export const helpCenterLink = { to: '/help', label: 'Help center', Icon: CircleHelp, keywords: 'support faq shortcuts' };

export function settingsLink(role: Role) {
  return role === 'ADMIN' ? administration : settings;
}

export function workspaceLinks(role: Role) {
  return [
    ...links,
    ...(role === 'MANAGER' || role === 'ADMIN' ? management : []),
    settingsLink(role),
    helpCenterLink,
  ];
}
