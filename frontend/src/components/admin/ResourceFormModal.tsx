import { WorkspaceSelect } from '@/components/layout/WorkspaceFields';
import React, { useState } from 'react';
import { DepartmentSummary, Resource, ResourceType, Zone } from '@/types/api';

// Mirrors ResourceCreateRequest / ResourceUpdateRequest in docs/api/openapi.yaml
export interface ResourceFormValues {
  name: string;
  type: ResourceType;
  capacity: number;
  description: string | null;
  zoneId: string;
  departmentId: string | null;
  utilizationThreshold: number;
  initialStatus: 'AVAILABLE' | 'SUSPENDED';
}

interface ResourceFormModalProps {
  isOpen: boolean;
  resource: Resource | null; // null = create mode
  zones: Zone[];
  departments: DepartmentSummary[];
  submitting?: boolean;
  /** Field errors returned by the server (ErrorResponse.fieldErrors), keyed by field name. */
  serverErrors?: Record<string, string>;
  /** Non-field error returned by the server, e.g. a failed business rule. */
  serverError?: string | null;
  onClose: () => void;
  onSubmit: (values: ResourceFormValues) => void;
}

const RESOURCE_TYPES: { value: ResourceType; label: string }[] = [
  { value: 'ROOM', label: 'Room' },
  { value: 'EQUIPMENT', label: 'Equipment' },
  { value: 'DESK', label: 'Desk' },
];

const inputClass =
  'w-full h-11 px-3.5 rounded-[6px] bg-[color-mix(in_srgb,var(--theme-page)_60%,transparent)] text-[color:var(--theme-ink)] text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-[var(--theme-secondary)] border-0';
const labelClass = 'block text-[11px] font-semibold text-[color:var(--theme-secondary)] uppercase tracking-widest mb-1';

const toFormValues = (resource: Resource | null, zones: Zone[]): ResourceFormValues => ({
  name: resource?.name ?? '',
  type: resource?.type ?? 'ROOM',
  capacity: resource?.capacity ?? 1,
  description: resource?.description ?? null,
  zoneId: resource?.zone?.id ?? zones[0]?.id ?? '',
  departmentId: resource?.department?.id ?? null,
  utilizationThreshold: resource?.utilizationThreshold ?? 85,
  initialStatus: 'AVAILABLE',
});

const validate = (values: ResourceFormValues): Record<string, string> => {
  const errors: Record<string, string> = {};
  const name = values.name.trim();
  if (!name) errors.name = 'Name is required.';
  else if (name.length > 100) errors.name = 'Name must be at most 100 characters.';
  if (!Number.isInteger(values.capacity) || values.capacity < 1 || values.capacity > 10000) {
    errors.capacity = 'Capacity must be a whole number between 1 and 10000.';
  }
  if (!values.zoneId) errors.zoneId = 'Zone is required.';
  if ((values.description ?? '').length > 2000) {
    errors.description = 'Description must be at most 2000 characters.';
  }
  if (
    Number.isNaN(values.utilizationThreshold) ||
    values.utilizationThreshold < 0 ||
    values.utilizationThreshold > 100
  ) {
    errors.utilizationThreshold = 'Threshold must be between 0 and 100.';
  }
  return errors;
};

export const ResourceFormModal: React.FC<ResourceFormModalProps> = ({
  isOpen,
  resource,
  zones,
  departments,
  submitting = false,
  serverErrors = {},
  serverError = null,
  onClose,
  onSubmit,
}) => {
  const [values, setValues] = useState<ResourceFormValues>(() => toFormValues(resource, zones));
  const [errors, setErrors] = useState<Record<string, string>>({});

  if (!isOpen) return null;

  const isEdit = resource !== null;

  const update = <K extends keyof ResourceFormValues>(key: K, value: ResourceFormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      const { [key]: _removed, ...rest } = prev;
      return rest;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors = validate(values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const description = values.description?.trim() || null;
    onSubmit({ ...values, name: values.name.trim(), description });
  };

  const shownErrors = { ...serverErrors, ...errors };
  const fieldError = (key: string) =>
    shownErrors[key] ? <p className="mt-1 text-[11px] text-[color:var(--theme-danger)] font-medium">{shownErrors[key]}</p> : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg bg-[var(--theme-card)] rounded-[8px] shadow-hero overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] flex items-center justify-between bg-[color-mix(in_srgb,var(--theme-page)_60%,transparent)]">
          <div>
            <span className="text-[10px] uppercase tracking-widest font-semibold text-[color:var(--theme-secondary)] block">
              Resource Asset Catalog
            </span>
            <h2 className="text-base font-bold text-[color:var(--theme-ink)] font-editorial">
              {isEdit ? `Edit "${resource.name}"` : 'Create a New Resource'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-[4px] flex items-center justify-center text-[color:var(--theme-secondary)] hover:text-[color:var(--theme-ink)] hover:bg-[var(--theme-track)] transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
          {serverError && (
            <div
              role="alert"
              className="p-3 rounded-[6px] bg-[var(--theme-danger-wash)] text-[color:var(--theme-danger)] text-xs font-semibold"
            >
              {serverError}
            </div>
          )}

          <div>
            <label className={labelClass}>Name</label>
            <input
              type="text"
              maxLength={100}
              placeholder="e.g. Boardroom West 301"
              value={values.name}
              onChange={(e) => update('name', e.target.value)}
              className={inputClass}
            />
            {fieldError('name')}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Type</label>
              <WorkspaceSelect aria-label="Resource type"
                value={values.type}
                onChange={(e) => update('type', e.target.value as ResourceType)}
                className={inputClass}
              >
                {RESOURCE_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </WorkspaceSelect>
            </div>
            <div>
              <label className={labelClass}>Capacity</label>
              <input
                type="number"
                min={1}
                max={10000}
                value={Number.isNaN(values.capacity) ? '' : values.capacity}
                onChange={(e) => update('capacity', e.target.valueAsNumber)}
                className={inputClass}
              />
              {fieldError('capacity')}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Zone</label>
              <WorkspaceSelect aria-label="Zone"
                value={values.zoneId}
                onChange={(e) => update('zoneId', e.target.value)}
                className={inputClass}
              >
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.building} · {z.floor} · {z.name}
                  </option>
                ))}
              </WorkspaceSelect>
              {fieldError('zoneId')}
            </div>
            <div>
              <label className={labelClass}>Owning Department</label>
              <WorkspaceSelect aria-label="Department"
                value={values.departmentId ?? ''}
                onChange={(e) => update('departmentId', e.target.value || null)}
                className={inputClass}
              >
                <option value="">Shared (company-wide)</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </WorkspaceSelect>
            </div>
          </div>
          <p className="text-[11px] text-[color:var(--theme-secondary)] -mt-2">
            Department only routes utilization reports and alerts — anyone can still book the resource.
          </p>

          <div className={`grid gap-3 ${isEdit ? 'grid-cols-1' : 'grid-cols-2'}`}>
            <div>
              <label className={labelClass}>Utilization Alert Threshold (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                step={0.5}
                value={Number.isNaN(values.utilizationThreshold) ? '' : values.utilizationThreshold}
                onChange={(e) => update('utilizationThreshold', e.target.valueAsNumber)}
                className={inputClass}
              />
              {fieldError('utilizationThreshold')}
            </div>
            {!isEdit && (
              <div>
                <label className={labelClass}>Initial Status</label>
                <WorkspaceSelect aria-label="Initial status"
                  value={values.initialStatus}
                  onChange={(e) => update('initialStatus', e.target.value as 'AVAILABLE' | 'SUSPENDED')}
                  className={inputClass}
                >
                  <option value="AVAILABLE">Available</option>
                  <option value="SUSPENDED">Suspended</option>
                </WorkspaceSelect>
              </div>
            )}
          </div>

          <div>
            <label className={labelClass}>Description</label>
            <textarea
              rows={3}
              maxLength={2000}
              placeholder="Equipment, amenities, access notes..."
              value={values.description ?? ''}
              onChange={(e) => update('description', e.target.value)}
              className="w-full px-3.5 py-3 rounded-[6px] bg-[color-mix(in_srgb,var(--theme-page)_60%,transparent)] text-[color:var(--theme-ink)] text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-[var(--theme-secondary)] border-0 resize-none"
            />
            {fieldError('description')}
          </div>

          {/* Modal Footer */}
          <div className="pt-3 border-t border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-[6px] text-[color:var(--theme-secondary)] hover:text-[color:var(--theme-ink)] hover:bg-[var(--theme-page)] font-semibold text-xs transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 rounded-[6px] bg-[#D97757] text-[#242424] font-semibold text-xs hover:opacity-95 shadow-card transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {submitting ? 'Saving…' : isEdit ? 'Save Changes' : 'Create Resource'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
