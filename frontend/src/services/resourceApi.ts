import { apiRequest } from '../lib/api.ts';
import { resourceCache } from '../lib/resourceCache.ts';
import type {
  DayOfWeek,
  Department,
  MapPosition,
  Resource,
  ResourceDetail,
  ResourceSchedule,
  ResourceStatus,
  ResourceType,
  Zone,
  ZoneMapDailyAvailability,
  ZoneMapIntervalAvailability,
} from '../types/api.ts';

export interface Page<T> {
  items: T[];
  page: {
    number: number;
    size: number;
    totalElements: number;
    totalPages: number;
    first: boolean;
    last: boolean;
  };
}

// Mirrors ResourceCreateRequest in docs/api/openapi.yaml
export interface ResourceCreateInput {
  name: string;
  type: ResourceType;
  capacity: number;
  description: string | null;
  zoneId: string;
  departmentId: string | null;
  utilizationThreshold: number;
  status: 'AVAILABLE' | 'SUSPENDED';
}

// Mirrors ResourceUpdateRequest; every field is optional and `null` clears nullable fields.
export type ResourceUpdateInput = Partial<Omit<ResourceCreateInput, 'status'>> & {
  mapPosition?: MapPosition | null;
};

const json = (body: unknown) => ({ body: JSON.stringify(body) });

// Query parameters of GET /resources; DELETED resources are never returned.
export interface ResourceListParams {
  page?: number;
  size?: number;
  sort?: string;
  q?: string;
  type?: ResourceType;
  zoneId?: string;
  departmentId?: string;
  status?: Exclude<ResourceStatus, 'DELETED'>;
  minCapacity?: number;
}

const resourceListKey = (params: ResourceListParams): string => {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined) query.set(key, String(value));
  });
  // Sort for a stable cache key regardless of param insertion order.
  query.sort();
  return `resources:${query}`;
};

export interface CurrentAvailability {
  resourceId: string;
  state: 'AVAILABLE' | 'BOOKED' | 'CLOSED' | 'SUSPENDED';
}

export const getCurrentAvailability = () =>
  apiRequest<CurrentAvailability[]>('/api/v1/resources/availability-now');

/** Resource pages include department and zone names as well as map coordinates. */
export const listResources = (params: ResourceListParams = {}, cache: 'default' | 'no-store' = 'default'): Promise<Page<Resource>> => {
  if (cache === 'no-store') {
    const query = new URLSearchParams();
    for (const [name, value] of Object.entries(params)) {
      if (value !== undefined) query.set(name, String(value));
    }
    return apiRequest<Page<Resource>>(`/api/v1/resources?${query}`);
  }
  const key = resourceListKey(params);
  const cached = resourceCache.get<Page<Resource>>(key);
  return cached ? Promise.resolve(cached) : fetchAndCache(key, params);
};

const fetchAndCache = (key: string, params: ResourceListParams): Promise<Page<Resource>> => {
  const generation = resourceCache.generation;
  const query = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined) query.set(k, String(v));
  });
  return apiRequest<Page<Resource>>(`/api/v1/resources?${query}`).then((page) => {
    if (generation !== resourceCache.generation) return listResources(params);
    resourceCache.set(key, page);
    return page;
  });
};

/** Includes the weekly schedule; a DELETED resource is reported as 404. */
export const getResource = (id: string) => apiRequest<ResourceDetail>(`/api/v1/resources/${id}`);

export const createResource = (input: ResourceCreateInput) =>
  apiRequest<Resource>('/api/v1/resources', { method: 'POST', ...json(input) }).then((r) => {
    resourceCache.invalidate();
    return r;
  });

export const updateResource = (id: string, input: ResourceUpdateInput) =>
  apiRequest<ResourceDetail>(`/api/v1/resources/${id}`, { method: 'PATCH', ...json(input) }).then((r) => {
    resourceCache.invalidate();
    return r;
  });

export const updateResourceStatus = (id: string, status: Exclude<ResourceStatus, 'DELETED'>, reason?: string) =>
  apiRequest<Resource>(`/api/v1/resources/${id}/status`, { method: 'PATCH', ...json({ status, reason }) }).then((r) => {
    resourceCache.invalidate();
    return r;
  });

export const deleteResource = (id: string) =>
  apiRequest<void>(`/api/v1/resources/${id}`, { method: 'DELETE' }).then((r) => {
    resourceCache.invalidate();
    return r;
  });

export const listZones = () => apiRequest<Zone[]>('/api/v1/zones');

// Mirrors ZoneWriteRequest; create and update both send every field.
export interface ZoneWriteInput {
  name: string;
  floor: string;
  building: string;
}

export const createZone = (input: ZoneWriteInput) =>
  apiRequest<Zone>('/api/v1/zones', { method: 'POST', ...json(input) });

export const updateZone = async (id: string, input: ZoneWriteInput) => {
  const zone = await apiRequest<Zone>(`/api/v1/zones/${id}`, { method: 'PATCH', ...json(input) });
  resourceCache.invalidate();
  return zone;
};

/** Rejected with 409 ZONE_IN_USE while any resource still belongs to the zone. */
export const deleteZone = (id: string) => apiRequest<void>(`/api/v1/zones/${id}`, { method: 'DELETE' });

/** Uploads or replaces a zone's PNG/JPEG floor map (max 10 MiB, ADMIN only). */
export const uploadZoneFloorMap = (zoneId: string, file: File) => {
  const formData = new FormData();
  formData.append('file', file);
  return apiRequest<Zone>(`/api/v1/zones/${zoneId}/floor-map`, {
    method: 'PUT',
    body: formData,
  });
};

export const deleteZoneFloorMap = async (zoneId: string) => {
  await apiRequest<void>(`/api/v1/zones/${zoneId}/floor-map`, { method: 'DELETE' });
  resourceCache.invalidate();
};

/** Stage 1 (day overview): fetches color-coded marker states for the given Asia/Ho_Chi_Minh date. */
export const getZoneMapDailyAvailability = (zoneId: string, date: string) => {
  const params = new URLSearchParams({ date });
  return apiRequest<ZoneMapDailyAvailability>(`/api/v1/zones/${zoneId}/map-availability?${params}`);
};

/** Stage 2 (exact interval): fetches binary green/red marker availability for [startTime, endTime). */
export const checkZoneMapIntervalAvailability = (zoneId: string, startTime: string, endTime: string) => {
  const params = new URLSearchParams({ startTime, endTime });
  return apiRequest<ZoneMapIntervalAvailability>(`/api/v1/zones/${zoneId}/map-availability/check?${params}`);
};

export const listDepartments = () => apiRequest<Department[]>('/api/v1/departments');

export const createDepartment = (name: string) =>
  apiRequest<Department>('/api/v1/departments', { method: 'POST', ...json({ name }) });

export const updateDepartment = async (id: string, name: string) => {
  const department = await apiRequest<Department>(`/api/v1/departments/${id}`, { method: 'PATCH', ...json({ name }) });
  resourceCache.invalidate();
  return department;
};

/** Rejected with 409 DEPARTMENT_IN_USE while users or resources still reference it. */
export const deleteDepartment = (id: string) =>
  apiRequest<void>(`/api/v1/departments/${id}`, { method: 'DELETE' });

// Mirrors ResourceScheduleInput; times are "HH:mm" or "HH:mm:ss" in the business timezone.
export interface ScheduleWindowInput {
  dayOfWeek: DayOfWeek;
  startTime: string;
  endTime: string;
}

export const getSchedules = (resourceId: string) =>
  apiRequest<ResourceSchedule[]>(`/api/v1/resources/${resourceId}/schedules`);

/** Replaces the whole weekly schedule; the server rejects it with 409 if bookings would fall outside. */
export const replaceSchedules = (resourceId: string, schedules: ScheduleWindowInput[]) =>
  apiRequest<ResourceSchedule[]>(`/api/v1/resources/${resourceId}/schedules`, {
    method: 'PUT',
    ...json({ schedules }),
  });
