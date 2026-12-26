import { getSessionVersion } from './authStorage';
import type { BookingTrendPoint, UtilizationAlert, UtilizationMetric } from '@/types/api';

const REPORT_TTL_MS = 30_000;
const STALE_AFTER_MS = 10_000;

export interface CachedAnalyticsReport {
  metrics: UtilizationMetric[];
  points: BookingTrendPoint[];
  fetchedAt: number;
}

export interface CachedAnalyticsAlerts {
  items: UtilizationAlert[];
  fetchedAt: number;
}

let cachedSessionVersion = getSessionVersion();
const reports = new Map<string, CachedAnalyticsReport>();
const alerts = new Map<string, CachedAnalyticsAlerts>();

function ensureSession() {
  const current = getSessionVersion();
  if (current !== cachedSessionVersion) {
    cachedSessionVersion = current;
    reports.clear();
    alerts.clear();
  }
}

export const analyticsCache = {
  getReport(key: string): CachedAnalyticsReport | undefined {
    ensureSession();
    const entry = reports.get(key);
    if (!entry) return undefined;
    if (Date.now() - entry.fetchedAt > REPORT_TTL_MS) {
      reports.delete(key);
      return undefined;
    }
    return entry;
  },

  isReportFresh(entry: CachedAnalyticsReport): boolean {
    return Date.now() - entry.fetchedAt <= STALE_AFTER_MS;
  },

  setReport(key: string, metrics: UtilizationMetric[], points: BookingTrendPoint[]): void {
    ensureSession();
    reports.set(key, { metrics, points, fetchedAt: Date.now() });
  },

  getAlerts(key: string): CachedAnalyticsAlerts | undefined {
    ensureSession();
    const entry = alerts.get(key);
    if (!entry) return undefined;
    if (Date.now() - entry.fetchedAt > REPORT_TTL_MS) {
      alerts.delete(key);
      return undefined;
    }
    return entry;
  },

  isAlertsFresh(entry: CachedAnalyticsAlerts): boolean {
    return Date.now() - entry.fetchedAt <= STALE_AFTER_MS;
  },

  setAlerts(key: string, items: UtilizationAlert[]): void {
    ensureSession();
    alerts.set(key, { items, fetchedAt: Date.now() });
  },

  invalidate(): void {
    reports.clear();
    alerts.clear();
  },
};
