import { WorkspaceSelection } from '@/components/layout/WorkspaceSelection';
import { Reveal } from '@/components/layout/WorkspaceMotion';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import type { WorkspaceContext } from '@/components/layout/AppLayout';
import { FloorMapEditorModal } from '@/components/admin/FloorMapEditorModal';
import { ResourceFormModal, ResourceFormValues } from '@/components/admin/ResourceFormModal';
import { ResourceRowActions } from '@/components/admin/ResourceRowActions';
import { ResourceScheduleModal } from '@/components/admin/ResourceScheduleModal';
import { SimpleField, SimpleFormModal } from '@/components/admin/SimpleFormModal';
import { UserFormModal, UserFormValues } from '@/components/admin/UserFormModal';
import { ApiError } from '@/lib/api';
import { BUSINESS_ZONE } from '@/lib/bookingTime';
import { collectPages } from '@/lib/collectPages';
import { screenCache } from '@/lib/screenCache';
import { notificationApi } from '@/services/notificationApi';
import {
  createDepartment,
  createResource,
  createZone,
  deleteDepartment,
  deleteResource,
  deleteZone,
  deleteZoneFloorMap,
  listDepartments,
  listResources,
  listZones,
  updateDepartment,
  updateResource,
  updateResourceStatus,
  updateZone,
  uploadZoneFloorMap,
} from '@/services/resourceApi';
import {
  createUser,
  deactivateUser,
  listUsers,
  updateUser,
  updateUserAccess,
} from '@/services/userApi';
import { Department, Resource, User, Zone } from '@/types/api';

// Mirror ZoneWriteRequest / DepartmentWriteRequest limits in docs/api/openapi.yaml
const ZONE_FIELDS: SimpleField[] = [
  { name: 'name', label: 'Zone name', maxLength: 100, placeholder: 'e.g. West Wing' },
  { name: 'floor', label: 'Floor', maxLength: 50, placeholder: 'e.g. Level 3' },
  { name: 'building', label: 'Building', maxLength: 100, placeholder: 'e.g. Tower A' },
];
const DEPARTMENT_FIELDS: SimpleField[] = [
  { name: 'name', label: 'Department name', maxLength: 100, placeholder: 'e.g. Engineering' },
];

// `target === null` means create mode.
type EntityForm = { kind: 'zone'; target: Zone | null } | { kind: 'department'; target: Department | null };

const describeError = (error: unknown): string => {
  if (!(error instanceof ApiError)) return 'Something went wrong. Please try again.';
  const bookingIds = error.details.conflictingBookingIds;
  if (error.status === 409 && Array.isArray(bookingIds)) {
    return `Cannot delete: ${bookingIds.length} ongoing or upcoming CONFIRMED booking(s) still use this resource (${bookingIds.join(', ')}). Cancel or move them first.`;
  }
  return error.message;
};

export const Administration: React.FC = () => {
  const { refreshRevision = 0 } = useOutletContext<Partial<WorkspaceContext> | null>() ?? {};
  const [activeTab, setActiveTab] = useState<
    'resources' | 'zones' | 'users' | 'departments' | 'settings'
  >('resources');

  const cachedResources = screenCache.get<{ items: Resource[]; total: number }>('admin:resources');
  const cachedZones = screenCache.get<Zone[]>('admin:zones');
  const cachedDepartments = screenCache.get<Department[]>('admin:departments');
  const cachedUsers = screenCache.get<{ items: User[]; total: number }>('admin:users');
  const cachedReminderLeadTime = screenCache.get<number>('admin:settings');

  const [resources, setResources] = useState<Resource[]>(() => cachedResources?.items ?? []);
  const [totalResources, setTotalResources] = useState(() => cachedResources?.total ?? 0);
  const [zones, setZones] = useState<Zone[]>(() => cachedZones ?? []);
  const [departments, setDepartments] = useState<Department[]>(() => cachedDepartments ?? []);
  const [loading, setLoading] = useState(() => !cachedResources);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Real users state (ALC-26, ALC-27)
  const [users, setUsers] = useState<User[]>(() => cachedUsers?.items ?? []);
  const [totalUsers, setTotalUsers] = useState(() => cachedUsers?.total ?? 0);
  const [usersLoading, setUsersLoading] = useState(() => !cachedUsers);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [editingUser, setEditingUser] = useState<User | null | undefined>(undefined);
  const [userSubmitting, setUserSubmitting] = useState(false);
  const [userFormError, setUserFormError] = useState<string | null>(null);
  const [userFormFieldErrors, setUserFormFieldErrors] = useState<Record<string, string>>({});

  const [reminderLeadTime, setReminderLeadTime] = useState<number>(() => cachedReminderLeadTime ?? 15);
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [settingsReady, setSettingsReady] = useState(() => cachedReminderLeadTime !== undefined);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsRevision, setSettingsRevision] = useState(0);
  useEffect(() => {
    if (activeTab !== 'settings') return;
    let active = true;
    notificationApi.getSettings().then(value => {
      if (!active) return;
      screenCache.set('admin:settings', value.reminderMinutesBefore);
      setReminderLeadTime(value.reminderMinutesBefore);
      setSettingsReady(true);
    }).catch(error => { if (active) setSettingsError(describeError(error)); })
      .finally(() => { if (active) setSettingsLoading(false); });
    return () => { active = false; };
  }, [activeTab, settingsRevision, refreshRevision]);

  const reloadSettings = () => {
    screenCache.invalidatePrefix('admin:settings');
    setSettingsLoading(true);
    setSettingsError(null);
    setSettingsReady(false);
    setSettingsRevision(value => value + 1);
  };

  const saveSettings = async () => {
    if (!Number.isInteger(reminderLeadTime) || reminderLeadTime < 1 || reminderLeadTime > 1440) {
      setSettingsError('Reminder lead time must be an integer from 1 to 1440 minutes.'); return;
    }
    setSettingsLoading(true); setSettingsError(null); setFeedback(null);
    try {
      const saved = await notificationApi.updateSettings(reminderLeadTime);
      screenCache.set('admin:settings', saved.reminderMinutesBefore);
      setReminderLeadTime(saved.reminderMinutesBefore);
      setFeedback({ kind: 'success', message: 'System settings saved successfully.' });
    } catch (error) { setSettingsError(describeError(error)); }
    finally { setSettingsLoading(false); }
  };
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  // `editing === undefined` means the modal is closed; `null` means create mode.
  const [editing, setEditing] = useState<Resource | null | undefined>(undefined);
  const [schedulingResource, setSchedulingResource] = useState<Resource | null>(null);
  const [mappingZone, setMappingZone] = useState<Zone | null>(null);
  const [mappingResources, setMappingResources] = useState<Resource[] | null>(null);
  const [mappingError, setMappingError] = useState<string | null>(null);
  const [uploadingZoneId, setUploadingZoneId] = useState<string | null>(null);
  const floorMapInputRef = useRef<HTMLInputElement | null>(null);
  const uploadTargetZoneRef = useRef<Zone | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formFieldErrors, setFormFieldErrors] = useState<Record<string, string>>({});
  const [entityForm, setEntityForm] = useState<EntityForm | null>(null);

  useEffect(() => {
    if (!mappingZone) return;
    let current = true;
    collectPages(page => listResources({ zoneId: mappingZone.id, page, size: 100, sort: 'name,asc' }), () => current)
      .then(items => { if (current) setMappingResources(items); })
      .catch(error => { if (current) setMappingError(describeError(error)); });
    return () => { current = false; };
  }, [mappingZone]);

  const loadResources = useCallback((active: () => boolean = () => true) =>
    listResources({ size: 100, sort: 'name,asc' }).then(page => {
      if (!active()) return;
      screenCache.set('admin:resources', { items: page.items, total: page.page.totalElements });
      setResources(page.items);
      setTotalResources(page.page.totalElements);
    }), []);

  const loadUsers = useCallback((active: () => boolean = () => true) =>
    listUsers({ size: 100, sort: 'createdAt,desc' }).then(page => {
      if (!active()) return;
      screenCache.set('admin:users', { items: page.items, total: page.page.totalElements });
      setUsers(page.items);
      setTotalUsers(page.page.totalElements);
      setUsersError(null);
    }).catch(error => {
      if (active()) setUsersError(describeError(error));
    }).finally(() => {
      if (active()) setUsersLoading(false);
    }), []);

  useEffect(() => {
    let cancelled = false;
    const active = () => !cancelled;
    Promise.all([loadResources(active), listZones(), listDepartments(), loadUsers(active)])
      .then(([, loadedZones, loadedDepartments]) => {
        if (cancelled) return;
        screenCache.set('admin:zones', loadedZones);
        screenCache.set('admin:departments', loadedDepartments);
        setZones(loadedZones);
        setDepartments(loadedDepartments);
        setLoadError(null);
      })
      .catch((error) => {
        if (!cancelled) setLoadError(describeError(error));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadResources, loadUsers, refreshRevision]);

  const closeForm = () => {
    setEditing(undefined);
    setFormError(null);
    setFormFieldErrors({});
  };

  const openForm = (resource: Resource | null) => {
    setFormError(null);
    setFormFieldErrors({});
    setEditing(resource);
  };

  const openEntityForm = (form: EntityForm) => {
    setFormError(null);
    setFormFieldErrors({});
    setEntityForm(form);
  };

  const closeEntityForm = () => {
    setEntityForm(null);
    setFormError(null);
    setFormFieldErrors({});
  };

  // Resources embed zone/department summaries, so they are reloaded after a rename too.
  const reloadZones = async () => {
    screenCache.invalidatePrefix('schedule:');
    screenCache.invalidatePrefix('dashboard:');
    const [loadedZones] = await Promise.all([listZones(), loadResources()]);
    screenCache.set('admin:zones', loadedZones);
    setZones(loadedZones);
  };

  const reloadDepartments = async () => {
    screenCache.invalidatePrefix('schedule:');
    screenCache.invalidatePrefix('dashboard:');
    const [loadedDepartments] = await Promise.all([listDepartments(), loadResources()]);
    screenCache.set('admin:departments', loadedDepartments);
    setDepartments(loadedDepartments);
  };

  const handleSubmitEntity = async (values: Record<string, string>) => {
    if (!entityForm) return;
    setSubmitting(true);
    setFormError(null);
    setFormFieldErrors({});
    try {
      if (entityForm.kind === 'zone') {
        const input = { name: values.name, floor: values.floor, building: values.building };
        if (entityForm.target) await updateZone(entityForm.target.id, input);
        else await createZone(input);
        await reloadZones();
        showNotice(entityForm.target ? `Zone "${values.name}" updated.` : `Zone "${values.name}" created.`);
      } else {
        if (entityForm.target) await updateDepartment(entityForm.target.id, values.name);
        else await createDepartment(values.name);
        await reloadDepartments();
        showNotice(
          entityForm.target ? `Department "${values.name}" updated.` : `Department "${values.name}" created.`
        );
      }
      closeEntityForm();
    } catch (error) {
      if (error instanceof ApiError && error.fieldErrors.length > 0) {
        setFormFieldErrors(Object.fromEntries(error.fieldErrors.map((e) => [e.field, e.message])));
      }
      setFormError(describeError(error));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteZone = async (zone: Zone) => {
    if (
      !window.confirm(
        `Delete zone "${zone.name}" (${zone.building} · ${zone.floor})? It will be hidden but kept for booking history.`
      )
    )
      return;
    try {
      await deleteZone(zone.id);
      await reloadZones();
      showNotice(`Zone "${zone.name}" deleted.`);
    } catch (error) {
      showNotice(describeError(error), 'error');
    }
  };

  const triggerFloorMapUpload = (zone: Zone) => {
    uploadTargetZoneRef.current = zone;
    if (floorMapInputRef.current) {
      floorMapInputRef.current.value = '';
      floorMapInputRef.current.click();
    }
  };

  const handleFloorMapFileSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    const targetZone = uploadTargetZoneRef.current;
    event.target.value = '';
    if (!file || !targetZone) return;

    if (file.type && file.type !== 'image/png' && file.type !== 'image/jpeg') {
      showNotice('Choose a PNG or JPEG floor map.', 'error');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      showNotice('Floor map image must not exceed 10 MiB.', 'error');
      return;
    }

    setUploadingZoneId(targetZone.id);
    try {
      const updated = await uploadZoneFloorMap(targetZone.id, file);
      await reloadZones();
      showNotice(
        `Floor map for "${updated.name}" updated (${updated.floorMapWidth} × ${updated.floorMapHeight} px).`
      );
    } catch (error) {
      showNotice(describeError(error), 'error');
    } finally {
      setUploadingZoneId(null);
    }
  };

  const handleDeleteFloorMap = async (zone: Zone) => {
    if (
      !window.confirm(
        `Remove floor map from "${zone.name}"? Any mapped resource coordinates in this zone will be cleared.`
      )
    ) {
      return;
    }
    setUploadingZoneId(zone.id);
    try {
      await deleteZoneFloorMap(zone.id);
      await reloadZones();
      showNotice(`Floor map removed from "${zone.name}".`);
    } catch (error) {
      showNotice(describeError(error), 'error');
    } finally {
      setUploadingZoneId(null);
    }
  };

  const handleDeleteDepartment = async (department: Department) => {
    if (!window.confirm(`Delete department "${department.name}"?`)) return;
    try {
      await deleteDepartment(department.id);
      await reloadDepartments();
      showNotice(`Department "${department.name}" deleted.`);
    } catch (error) {
      showNotice(describeError(error), 'error');
    }
  };

  const handleSubmitResource = async (values: ResourceFormValues) => {
    setSubmitting(true);
    setFormError(null);
    setFormFieldErrors({});
    try {
      const shared = {
        name: values.name,
        type: values.type,
        capacity: values.capacity,
        description: values.description,
        zoneId: values.zoneId,
        departmentId: values.departmentId,
        utilizationThreshold: values.utilizationThreshold,
      };
      if (editing) {
        await updateResource(editing.id, shared);
      } else {
        await createResource({ ...shared, status: values.initialStatus });
      }
      await loadResources();
      showNotice(editing ? `Resource "${values.name}" updated.` : `Resource "${values.name}" created.`);
      closeForm();
    } catch (error) {
      if (error instanceof ApiError && error.fieldErrors.length > 0) {
        setFormFieldErrors(Object.fromEntries(error.fieldErrors.map((e) => [e.field, e.message])));
      }
      setFormError(describeError(error));
    } finally {
      setSubmitting(false);
    }
  };

  const toggleResourceStatus = async (resource: Resource) => {
    const next = resource.status === 'AVAILABLE' ? 'SUSPENDED' : 'AVAILABLE';
    try {
      await updateResourceStatus(resource.id, next);
      await loadResources();
      showNotice(`"${resource.name}" is now ${next}.`);
    } catch (error) {
      showNotice(describeError(error), 'error');
    }
  };

  const handleSoftDeleteResource = async (resource: Resource) => {
    if (resource.status !== 'SUSPENDED') {
      showNotice('Resource must be SUSPENDED before it can be deleted (BR-RESOURCE-01).', 'error');
      return;
    }
    if (!window.confirm(`Delete "${resource.name}"? It will be hidden from users but kept for history.`)) return;

    try {
      await deleteResource(resource.id);
      await loadResources();
      showNotice(`Resource "${resource.name}" has been soft-deleted (status = DELETED).`);
    } catch (error) {
      showNotice(describeError(error), 'error');
    }
  };

  const handleToggleUserActive = async (targetUser: User) => {
    try {
      if (targetUser.isActive) {
        if (
          !window.confirm(
            `Deactivate user "${targetUser.fullName}" (@${targetUser.username})? They will immediately lose access and credentials will be revoked.`,
          )
        ) {
          return;
        }
        await deactivateUser(targetUser.id);
        showNotice(`User "${targetUser.fullName}" has been deactivated.`);
      } else {
        await updateUser(targetUser.id, { isActive: true });
        showNotice(`User "${targetUser.fullName}" has been activated.`);
      }
      setUsersLoading(true);
      await loadUsers();
    } catch (error) {
      showNotice(describeError(error), 'error');
    }
  };

  const handleSubmitUser = async (values: UserFormValues) => {
    setUserSubmitting(true);
    setUserFormError(null);
    setUserFormFieldErrors({});
    try {
      if (!editingUser) {
        await createUser({
          username: values.username,
          email: values.email,
          password: values.password!,
          fullName: values.fullName,
          role: values.role,
          departmentId: values.departmentId,
        });
        showNotice(`User "${values.fullName}" created successfully.`);
      } else {
        await updateUser(editingUser.id, {
          email: values.email,
          fullName: values.fullName,
          newPassword: values.password ? values.password : undefined,
        });
        if (
          values.role !== editingUser.role ||
          values.departmentId !== editingUser.department?.id
        ) {
          await updateUserAccess(editingUser.id, {
            role: values.role,
            departmentId: values.departmentId,
          });
        }
        showNotice(`User "${values.fullName}" updated successfully.`);
      }
      setEditingUser(undefined);
      setUsersLoading(true);
      await loadUsers();
    } catch (error) {
      if (error instanceof ApiError) {
        setUserFormError(error.message);
        const fieldMap: Record<string, string> = {};
        error.fieldErrors.forEach((fe) => {
          fieldMap[fe.field] = fe.message;
        });
        setUserFormFieldErrors(fieldMap);
      } else {
        setUserFormError('Failed to save user. Please try again.');
      }
    } finally {
      setUserSubmitting(false);
    }
  };

  const showNotice = (message: string, kind: 'success' | 'error' = 'success') => {
    setFeedback({ kind, message });
    setTimeout(() => setFeedback(null), kind === 'error' ? 8000 : 3500);
  };

  return (
    <div className="administration-layout">
      <nav className="administration-nav" aria-label="Administration">
        <WorkspaceSelection label="Administration sections" value={activeTab}
          onChange={tab => {
            setMappingZone(null);
            setMappingResources(null);
            setMappingError(null);
            if (tab === 'settings' && activeTab !== tab) reloadSettings();
            setActiveTab(tab);
          }}
          options={[
            { key: 'resources', label: 'Resources & Schedules' },
            { key: 'zones', label: 'Zones & Floor Maps' },
            { key: 'users', label: 'Users & Roles' },
            { key: 'departments', label: 'Departments' },
            { key: 'settings', label: 'System Settings' },
          ]} />
      </nav>
      <div className="administration-content">

      {feedback && (
        <div
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          // Fixed so the notice is visible however far the page is scrolled.
          className="fixed top-4 right-4 z-[60] max-w-md p-4 rounded-[6px] bg-[var(--theme-card)] shadow-xl border border-[var(--theme-border)] text-[color:var(--theme-ink)] text-xs font-semibold flex items-center gap-2"
        >
          <span
            className={`material-symbols-outlined text-[18px] ${
              feedback.kind === 'error' ? 'text-[color:var(--theme-danger)]' : 'text-[color:var(--theme-success)]'
            }`}
          >
            {feedback.kind === 'error' ? 'error' : 'check_circle'}
          </span>
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Tab 1: Resources & Schedules */}
      {activeTab === 'resources' && (
        <Reveal className="administration-panel">
          <div className="administration-panel-header">
            <div>
              <h2 className="administration-section-title">
                Resources and schedules
              </h2>
            </div>
            <button
              onClick={() => openForm(null)}
              disabled={zones.length === 0}
              title={zones.length === 0 ? 'Create a zone first — resources must belong to a zone' : undefined}
              className="workspace-primary administration-primary hover:opacity-95 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              + Add Resource
            </button>
          </div>

          {loadError && (
            <div role="alert" className="p-3 rounded-[6px] bg-[var(--theme-danger-wash)] text-[color:var(--theme-danger)] text-xs font-semibold">
              Could not load data: {loadError}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] bg-[color-mix(in_srgb,var(--theme-page)_50%,transparent)] text-[color:var(--theme-secondary)] font-semibold text-xs">
                  <th className="py-3 px-3 rounded-l-[4px]">Name</th>
                  <th className="py-3 px-3">Type</th>
                  <th className="py-3 px-3">Zone</th>
                  <th className="py-3 px-3">Department</th>
                  <th className="py-3 px-3">Capacity</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right rounded-r-[4px]">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[color-mix(in_srgb,var(--theme-border)_40%,transparent)]">
                {!loading && !loadError && resources.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 px-3 text-center text-[color:var(--theme-secondary)]">
                      No resources yet. Use “Add Resource” to create the first one.
                    </td>
                  </tr>
                )}
                {loading && (
                  <tr>
                    <td colSpan={7} className="py-8 px-3 text-center text-[color:var(--theme-secondary)]">
                      Loading resources…
                    </td>
                  </tr>
                )}
                {resources.map((res) => (
                  <tr key={res.id} className="hover:bg-[color-mix(in_srgb,var(--theme-page)_30%,transparent)] transition-colors">
                    <td className="py-3.5 px-3 font-bold text-[color:var(--theme-ink)]">{res.name}</td>
                    <td className="py-3.5 px-3">{res.type}</td>
                    <td className="py-3.5 px-3 text-[color:var(--theme-secondary)] min-w-[9rem]">
                      {res.zone ? `${res.zone.building} · ${res.zone.floor} · ${res.zone.name}` : '—'}
                    </td>
                    <td className="py-3.5 px-3 text-[color:var(--theme-secondary)]">{res.department?.name ?? 'Shared'}</td>
                    <td className="py-3.5 px-3">{res.capacity}</td>
                    <td className="py-3.5 px-3">
                      <span
                        className={`px-2.5 py-0.5 rounded-[4px] text-[10px] font-bold ${
                          res.status === 'AVAILABLE'
                            ? 'bg-[#22C55E]/10 text-[color:var(--theme-success)]'
                            : 'bg-[#F59E0B]/15 text-[color:var(--theme-warning)]'
                        }`}
                      >
                        {res.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 text-right">
                      <ResourceRowActions
                        resource={res}
                        onEdit={openForm}
                        onEditHours={setSchedulingResource}
                        onToggleStatus={toggleResourceStatus}
                        onDelete={handleSoftDeleteResource}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {totalResources > resources.length && (
            <p className="text-[11px] text-[color:var(--theme-secondary)]">
              Showing the first {resources.length} of {totalResources} resources.
            </p>
          )}
        </Reveal>
      )}

      {editing !== undefined && (
        <ResourceFormModal
          key={editing?.id ?? 'new'}
          isOpen
          resource={editing}
          zones={zones}
          departments={departments}
          submitting={submitting}
          serverError={formError}
          serverErrors={formFieldErrors}
          onClose={closeForm}
          onSubmit={handleSubmitResource}
        />
      )}

      {entityForm && (
        <SimpleFormModal
          key={`${entityForm.kind}-${entityForm.target?.id ?? 'new'}`}
          eyebrow={entityForm.kind === 'zone' ? 'Zones & Floor Maps' : 'Organizational Structure'}
          title={
            entityForm.target
              ? `Edit "${entityForm.target.name}"`
              : entityForm.kind === 'zone'
                ? 'Create a New Zone'
                : 'Create a New Department'
          }
          fields={entityForm.kind === 'zone' ? ZONE_FIELDS : DEPARTMENT_FIELDS}
          initialValues={
            entityForm.kind === 'zone'
              ? {
                  name: entityForm.target?.name ?? '',
                  floor: entityForm.target?.floor ?? '',
                  building: entityForm.target?.building ?? '',
                }
              : { name: entityForm.target?.name ?? '' }
          }
          submitLabel={entityForm.target ? 'Save Changes' : entityForm.kind === 'zone' ? 'Create Zone' : 'Create Department'}
          submitting={submitting}
          serverError={formError}
          serverErrors={formFieldErrors}
          onClose={closeEntityForm}
          onSubmit={handleSubmitEntity}
        />
      )}

      {schedulingResource && (
        <ResourceScheduleModal
          key={schedulingResource.id}
          resource={schedulingResource}
          onClose={() => setSchedulingResource(null)}
          onSaved={(saved) => {
            setSchedulingResource(null);
            showNotice(`Operating hours for "${saved.name}" saved.`);
          }}
        />
      )}

      {mappingZone && mappingResources && activeTab === 'zones' && (
        <FloorMapEditorModal
          key={mappingZone.id}
          zone={mappingZone}
          resources={mappingResources}
          onClose={() => setMappingZone(null)}
          onUpdated={(updated) => {
            setMappingResources(current => current?.map(r => r.id === updated.id ? updated : r) ?? null);
            setResources((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
          }}
        />
      )}

      {/* Tab 2: Zones & Floor Maps */}
      {activeTab === 'zones' && (
        <Reveal className="administration-panel">
          <input
            ref={floorMapInputRef}
            type="file"
            accept="image/png,image/jpeg"
            aria-label="Upload floor map image"
            className="hidden"
            onChange={handleFloorMapFileSelected}
          />
          <div className="administration-panel-header">
            <div>
              <h2 className="administration-section-title">
                Zones and floor maps
              </h2>
            </div>
            <button
              onClick={() => openEntityForm({ kind: 'zone', target: null })}
              className="workspace-primary administration-primary hover:opacity-95 transition-all cursor-pointer"
            >
              + Add Zone
            </button>
          </div>

          {loading && <p role="status" className="zone-card-note">Loading zones?</p>}
          {loadError && <p role="alert" className="zone-card-note">Could not load zones: {loadError}</p>}
          {mappingError && <p role="alert" className="zone-card-note">Could not load map resources: {mappingError}</p>}
          {!loading && !loadError && zones.length === 0 && (
            <p className="zone-card-note">No zones yet. Add a building and floor to start grouping resources.</p>
          )}

          <div className="admin-zone-grid">
            {zones.map(zone => {
              const isUploading = uploadingZoneId === zone.id;
              const isOpening = mappingZone?.id === zone.id && !mappingResources && !mappingError;
              const busy = uploadingZoneId !== null || (mappingZone !== null && !mappingResources && !mappingError);
              return <article key={zone.id} className="administration-zone admin-zone-card" aria-busy={isUploading || isOpening}>
                <header>
                  <h3>{zone.name}</h3>
                  <p className="zone-card-note">{zone.building} ? {zone.floor}</p>
                </header>
                {zone.floorMapUrl ? (
                  <a className="admin-zone-preview" href={zone.floorMapUrl} target="_blank" rel="noopener noreferrer"
                    aria-label={`Open floor map for ${zone.name} in a new tab`}>
                    <img src={zone.floorMapUrl} alt={`Floor map for ${zone.name}`} loading="lazy" />
                  </a>
                ) : (
                  <div className="admin-zone-preview admin-zone-empty">
                    <strong>No floor map</strong>
                    <span className="zone-card-note">PNG or JPEG, up to 10 MiB</span>
                  </div>
                )}
                {zone.floorMapUrl && zone.floorMapWidth && zone.floorMapHeight && (
                  <p className="zone-card-note">{zone.floorMapWidth} ? {zone.floorMapHeight} px</p>
                )}
                <div className="admin-zone-actions">
                  {zone.floorMapUrl && <button type="button" className="workspace-primary administration-primary" disabled={busy}
                    onClick={() => {
                      setMappingResources(null);
                      setMappingError(null);
                      setMappingZone({ ...zone });
                    }}>
                    {isOpening ? 'Loading resources?' : 'Map resources'}
                  </button>}
                  <button type="button" className={zone.floorMapUrl ? 'planner-button' : 'workspace-primary administration-primary'}
                    disabled={busy} onClick={() => triggerFloorMapUpload(zone)}>
                    {isUploading ? 'Updating map?' : zone.floorMapUrl ? 'Replace map' : 'Upload map'}
                  </button>
                </div>
                <footer className="admin-zone-actions admin-zone-footer">
                  <button type="button" disabled={busy} onClick={() => openEntityForm({ kind: 'zone', target: zone })}>Edit zone</button>
                  {zone.floorMapUrl && <button type="button" disabled={busy} onClick={() => handleDeleteFloorMap(zone)}>Remove map</button>}
                  <button type="button" className="admin-zone-danger" disabled={busy} onClick={() => handleDeleteZone(zone)}>Delete zone</button>
                </footer>
              </article>;
            })}
          </div>
        </Reveal>
      )}

      {/* Tab 3: Users & Roles */}
      {activeTab === 'users' && (
        <Reveal className="administration-panel">
          <div className="administration-panel-header">
            <div>
              <h2 className="administration-section-title">
                Users and roles
              </h2>
            </div>
            <button
              onClick={() => {
                setUserFormError(null);
                setUserFormFieldErrors({});
                setEditingUser(null);
              }}
              className="workspace-primary administration-primary hover:opacity-95 transition-all cursor-pointer"
            >
              + Add User
            </button>
          </div>

          {usersError && (
            <div role="alert" className="p-3 rounded-[6px] bg-[var(--theme-danger-wash)] text-[color:var(--theme-danger)] text-xs font-semibold">
              Could not load users: {usersError}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] bg-[color-mix(in_srgb,var(--theme-page)_50%,transparent)] text-[color:var(--theme-secondary)] font-semibold text-xs">
                  <th className="py-3 px-4 rounded-l-[4px]">Full Name</th>
                  <th className="py-3 px-4">Username / Email</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Account Status</th>
                  <th className="py-3 px-4 text-right rounded-r-[4px]">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[color-mix(in_srgb,var(--theme-border)_40%,transparent)]">
                {usersLoading && (
                  <tr>
                    <td colSpan={6} className="py-8 px-4 text-center text-[color:var(--theme-secondary)]">
                      Loading users from database...
                    </td>
                  </tr>
                )}
                {!usersLoading && !usersError && users.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 px-4 text-center text-[color:var(--theme-secondary)]">
                      No users found. Use “+ Add User” to create the first user.
                    </td>
                  </tr>
                )}
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-[color-mix(in_srgb,var(--theme-page)_30%,transparent)] transition-colors">
                    <td className="py-3.5 px-4 font-bold text-[color:var(--theme-ink)]">{u.fullName}</td>
                    <td className="py-3.5 px-4 text-[color:var(--theme-secondary)]">
                      <div>@{u.username}</div>
                      <div className="text-[11px]">{u.email}</div>
                    </td>
                    <td className="py-3.5 px-4 font-medium text-[color:var(--theme-ink)]">{u.department?.name || '—'}</td>
                    <td className="py-3.5 px-4">
                      <span className="font-bold text-[color:var(--theme-ink)] px-2.5 py-0.5 rounded-[4px] bg-[var(--theme-page)]">
                        {u.role}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`px-2.5 py-0.5 rounded-[4px] text-[10px] font-bold ${
                          u.isActive
                            ? 'bg-[#22C55E]/10 text-[color:var(--theme-success)]'
                            : 'bg-[var(--theme-page)] text-[color:var(--theme-secondary)]'
                        }`}
                      >
                        {u.isActive ? 'Active' : 'Deactivated'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-2">
                      <button
                        onClick={() => {
                          setUserFormError(null);
                          setUserFormFieldErrors({});
                          setEditingUser(u);
                        }}
                        className="px-2.5 py-1.5 rounded-[6px] text-xs font-semibold bg-[var(--theme-page)] text-[color:var(--theme-ink)] hover:bg-[var(--theme-border)] transition-colors cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => handleToggleUserActive(u)}
                        className={`px-3 py-1.5 rounded-[6px] text-xs font-semibold transition-colors cursor-pointer ${
                          u.isActive
                            ? 'bg-[var(--theme-solid)] text-[color:var(--theme-solid-text)] hover:bg-[var(--theme-solid-hover)]'
                            : 'bg-[#4CAF7D] text-white hover:bg-[var(--theme-success)]'
                        }`}
                      >
                        {u.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {totalUsers > users.length && (
            <p className="text-[11px] text-[color:var(--theme-secondary)]">
              Showing the first {users.length} of {totalUsers} users.
            </p>
          )}
        </Reveal>
      )}

      {editingUser !== undefined && (
        <UserFormModal
          isOpen
          user={editingUser}
          departments={departments}
          submitting={userSubmitting}
          serverError={userFormError}
          serverErrors={userFormFieldErrors}
          onClose={() => setEditingUser(undefined)}
          onSubmit={handleSubmitUser}
        />
      )}

      {/* Tab 4: Departments */}
      {activeTab === 'departments' && (
        <Reveal className="administration-panel">
          <div className="administration-panel-header">
            <div>
              <h2 className="administration-section-title">
                Departments
              </h2>
            </div>
            <button
              onClick={() => openEntityForm({ kind: 'department', target: null })}
              className="workspace-primary administration-primary hover:opacity-95 transition-all cursor-pointer"
            >
              + Add Department
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-[var(--ws-section-gap)]">
            {departments.map((dept) => (
              <div
                key={dept.id}
                className="administration-zone space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-[color:var(--theme-ink)]">{dept.name}</span>
                </div>
                <p className="text-xs text-[color:var(--theme-secondary)]">
                  Created: {new Date(dept.createdAt).toLocaleDateString(undefined, { timeZone: BUSINESS_ZONE })}
                </p>
                <div className="pt-2.5 border-t border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] flex items-center justify-between text-xs">
                  <span className="font-medium text-[color:var(--theme-success)]">● Active department</span>
                  <div className="flex items-center gap-4">
                    <button
                      onClick={() => openEntityForm({ kind: 'department', target: dept })}
                      className="text-[color:var(--theme-ink)] font-semibold hover:underline cursor-pointer"
                    >
                      Edit department →
                    </button>
                    <button
                      onClick={() => handleDeleteDepartment(dept)}
                      className="text-[color:var(--theme-danger)] font-semibold hover:underline cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Reveal>
      )}

      {/* Tab 5: System Settings */}
      {activeTab === 'settings' && (
        <Reveal className="administration-panel administration-settings">
          <div>
            <h2 className="administration-section-title">
              System settings
            </h2>
          </div>

          {settingsError && <p role="alert" className="text-sm text-red-700">{settingsError} <button type="button" onClick={reloadSettings}>Reload settings</button></p>}
          {settingsLoading && <p role="status" className="text-sm">Loading settings…</p>}
          <div className="space-y-4">
            {/* Reminder Lead Time */}
            <div className="p-4 rounded-[6px] bg-[color-mix(in_srgb,var(--theme-page)_40%,transparent)] space-y-2">
              <label htmlFor="reminder-lead-time" className="block text-xs font-bold text-[color:var(--theme-ink)]">
                Booking Reminder Lead Time (Minutes)
              </label>
              <p className="text-xs text-[color:var(--theme-secondary)]">
                System rule BR-JOB-01: Admin configurable lead time (1–1440 minutes). Default is 15 minutes.
              </p>
              <div className="flex items-center gap-3 pt-1">
                <input
                  id="reminder-lead-time"
                  type="number"
                  min="1"
                  max="1440"
                  disabled={settingsLoading || !settingsReady}
                  value={reminderLeadTime}
                  onChange={(e) => setReminderLeadTime(Number(e.target.value))}
                  className="w-28 h-10 px-3 rounded-[6px] bg-[var(--theme-card)] shadow-card text-sm font-bold text-[color:var(--theme-ink)] border-0 focus:ring-1 focus:ring-[var(--theme-secondary)] focus:outline-none"
                />
                <span className="text-xs text-[color:var(--theme-secondary)] font-medium">
                  Minutes before start_time (Current: {reminderLeadTime} min)
                </span>
              </div>
            </div>

            {/* Threshold */}
            <div className="p-4 rounded-[6px] bg-[color-mix(in_srgb,var(--theme-page)_40%,transparent)] space-y-2">
              <label className="block text-xs font-bold text-[color:var(--theme-ink)]">
                Default Space Utilization Alert Threshold (%)
              </label>
              <p className="text-xs text-[color:var(--theme-secondary)]">
                Evaluated daily across rolling 7-day windows. Resources exceeding this rate trigger alerts.
              </p>
              <input
                type="number"
                disabled
                value="85"
                className="w-28 h-10 px-3 rounded-[6px] bg-[var(--theme-page)] text-sm font-bold text-[color:var(--theme-secondary)] border-0"
              />
              <span className="text-xs text-[color:var(--theme-secondary)] font-medium ml-3">
                Locked baseline threshold: 85.0%
              </span>
            </div>

            <button
              onClick={() => void saveSettings()}
              disabled={settingsLoading || !settingsReady}
              className="px-5 py-2.5 rounded-[6px] bg-[var(--theme-solid)] text-[color:var(--theme-solid-text)] hover:bg-[var(--theme-solid-hover)] text-xs font-bold shadow-card transition-colors cursor-pointer"
            >
              Save Settings
            </button>
          </div>
        </Reveal>
      )}
      </div>
    </div>
  );
};
