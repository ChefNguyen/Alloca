const loaded = new Set<string>();

export const loadDashboard = () =>
  import('@/pages/Dashboard').then((module) => ({ default: module.Dashboard }));

export const loadAnalytics = () =>
  import('@/pages/Analytics').then((module) => ({ default: module.Analytics }));

export const loadAdministration = () =>
  import('@/pages/Administration').then((module) => ({ default: module.Administration }));

const loaders: Record<string, () => Promise<unknown>> = {
  '/overview': loadDashboard,
  '/analytics': loadAnalytics,
  '/administration': loadAdministration,
};

export function preloadRoute(path: string): void {
  const loader = loaders[path];
  if (!loader || loaded.has(path)) return;
  loaded.add(path);
  void loader().catch(() => {
    loaded.delete(path);
  });
}

export function preloadRoleRoutes(role: string): void {
  preloadRoute('/overview');
  if (role === 'MANAGER' || role === 'ADMIN') {
    preloadRoute('/analytics');
  }
  if (role === 'ADMIN') {
    preloadRoute('/administration');
  }
}
