import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Loader2, Lock, RotateCcw, Save, ShieldCheck } from 'lucide-react';
import { permissionsApi } from '../../../api/client';
import { useHotels } from '../../../hooks/useQueries';
import { PERMISSIONS_QUERY_KEY, usePermissions } from '../../../hooks/usePermissions';
import {
  DEFAULT_MODERATOR,
  PERMISSION_ACTIONS,
  PERMISSION_MODULES,
  type PermissionAction,
  type PermissionModule,
  type RolePermissions,
} from '../../../shared/permissions';
import type { Hotel } from '../../../types';

type RoleId = 'admin' | 'moderator';

const ROLES: { id: RoleId; label: string; description: string }[] = [
  {
    id: 'admin',
    label: 'Administrador',
    description: 'Tiene todos los permisos en todas las vistas, también en las que se agreguen más adelante.',
  },
  {
    id: 'moderator',
    label: 'Responsable',
    description: 'Solo ve y hace lo que marques acá. Los cambios rigen desde que se guardan.',
  },
];

const GROUPS = ['Operación', 'Sitio web', 'Administración'] as const;

const sameMatrix = (a: RolePermissions, b: RolePermissions) =>
  PERMISSION_MODULES.every(
    (module) => [...(a[module.id] ?? [])].sort().join() === [...(b[module.id] ?? [])].sort().join()
  );

export default function RolesSection() {
  const queryClient = useQueryClient();
  const { data: hotels } = useHotels();
  const hotelId = ((Array.isArray(hotels) ? hotels[0] : undefined) as Hotel | undefined)?.id || '';
  const { moderator: saved } = usePermissions();

  const [role, setRole] = useState<RoleId>('moderator');
  const [draft, setDraft] = useState<RolePermissions>(saved);
  const [saving, setSaving] = useState(false);

  // Al llegar lo guardado (o tras guardar), el borrador parte de ahí.
  useEffect(() => setDraft(saved), [saved]);

  const isAdminRole = role === 'admin';
  const dirty = !isAdminRole && !sameMatrix(draft, saved);
  const modulesByGroup = useMemo(
    () => GROUPS.map((group) => ({ group, modules: PERMISSION_MODULES.filter((module) => module.group === group) })),
    []
  );

  const isChecked = (module: PermissionModule, action: PermissionAction) =>
    isAdminRole || (draft[module.id]?.includes(action) ?? false);

  // Sin «Ver» no puede haber otra acción; marcar cualquier acción marca «Ver».
  const toggle = (module: PermissionModule, action: PermissionAction) => {
    setDraft((current) => {
      const actions = new Set(current[module.id] ?? []);
      if (actions.has(action)) {
        if (action === 'view') actions.clear();
        else actions.delete(action);
      } else {
        actions.add(action);
        actions.add('view');
      }
      const next = { ...current };
      const list = module.actions.filter((item) => actions.has(item));
      if (list.length) next[module.id] = list;
      else delete next[module.id];
      return next;
    });
  };

  const toggleRow = (module: PermissionModule) =>
    setDraft((current) => {
      const next = { ...current };
      if ((current[module.id]?.length ?? 0) === module.actions.length) delete next[module.id];
      else next[module.id] = [...module.actions];
      return next;
    });

  const handleSave = async () => {
    if (!hotelId) return;
    setSaving(true);
    const result = await permissionsApi.save(hotelId, draft);
    setSaving(false);
    if (result.error || !result.data) {
      toast.error(result.error || 'No se pudieron guardar los permisos');
      return;
    }
    queryClient.setQueryData(PERMISSIONS_QUERY_KEY, result.data);
    toast.success('Permisos del Responsable guardados');
  };

  return (
    <div className="space-y-6">
      {/* Selector de rol */}
      <section className="rounded-xl border border-gray-200 bg-white p-6">
        <h2 className="flex items-center gap-2 font-serif text-subtitle text-gray-900">
          <ShieldCheck className="h-5 w-5 text-[var(--brand-accent)]" />
          Roles y permisos
        </h2>
        <p className="mt-1 text-label text-gray-500">
          Elegí un rol para ver o ajustar a qué módulos accede y qué puede hacer en cada uno.
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-[minmax(0,280px)_1fr] sm:items-center">
          <label className="block">
            <span className="mb-2 block text-label text-gray-600">Rol</span>
            <select
              value={role}
              onChange={(event) => setRole(event.target.value as RoleId)}
              className="w-full rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-body text-gray-900 focus:border-[var(--brand-accent)] focus:outline-none focus:ring-2 focus:ring-[color-mix(in_srgb,var(--brand-accent)_35%,transparent)]"
            >
              {ROLES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <p className="text-label text-gray-500 sm:pt-7">{ROLES.find((item) => item.id === role)?.description}</p>
        </div>
      </section>

      {/* Matriz de permisos */}
      <section className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50">
                <th className="px-6 py-3 text-label font-medium text-gray-500">Módulo</th>
                {PERMISSION_ACTIONS.map((action) => (
                  <th key={action.id} className="w-28 px-3 py-3 text-center text-label font-medium text-gray-500">
                    {action.label}
                  </th>
                ))}
                {!isAdminRole && <th className="w-24 px-3 py-3 text-center text-label font-medium text-gray-500">Todo</th>}
              </tr>
            </thead>
            <tbody>
              {modulesByGroup.map(({ group, modules }) => (
                <GroupRows
                  key={group}
                  group={group}
                  modules={modules}
                  isAdminRole={isAdminRole}
                  isChecked={isChecked}
                  onToggle={toggle}
                  onToggleRow={toggleRow}
                  draft={draft}
                />
              ))}
              <tr className="border-t border-gray-200">
                <td className="px-6 py-4" colSpan={isAdminRole ? 5 : 6}>
                  <p className="flex items-center gap-2 text-label text-gray-500">
                    <Lock className="h-4 w-4 shrink-0" />
                    Usuarios y Roles y permisos son siempre exclusivos del Administrador.
                  </p>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {!isAdminRole && (
          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-gray-200 px-6 py-4">
            <button
              type="button"
              onClick={() => setDraft(DEFAULT_MODERATOR)}
              className="inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-label text-gray-600 transition-colors hover:text-gray-900"
            >
              <RotateCcw className="h-4 w-4" />
              Valores de fábrica
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={!dirty || saving || !hotelId}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--brand-accent)] px-5 py-2.5 text-label font-semibold text-[var(--brand-secondary)] transition-all hover:brightness-110 disabled:opacity-40"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Guardar cambios
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

function GroupRows({
  group,
  modules,
  isAdminRole,
  isChecked,
  onToggle,
  onToggleRow,
  draft,
}: {
  group: string;
  modules: PermissionModule[];
  isAdminRole: boolean;
  isChecked: (module: PermissionModule, action: PermissionAction) => boolean;
  onToggle: (module: PermissionModule, action: PermissionAction) => void;
  onToggleRow: (module: PermissionModule) => void;
  draft: RolePermissions;
}) {
  return (
    <>
      <tr>
        <td colSpan={isAdminRole ? 5 : 6} className="px-6 pb-2 pt-5 text-label uppercase tracking-[0.12em] text-[var(--brand-accent)]">
          {group}
        </td>
      </tr>
      {modules.map((module) => {
        const rowFull = (draft[module.id]?.length ?? 0) === module.actions.length;
        return (
          <tr key={module.id} className="border-b border-gray-100 last:border-b-0">
            <td className="px-6 py-3">
              <p className="text-label text-gray-900">{module.label}</p>
              {module.hint && <p className="text-label text-gray-500">{module.hint}</p>}
            </td>
            {PERMISSION_ACTIONS.map((action) => (
              <td key={action.id} className="px-3 py-3 text-center">
                {module.actions.includes(action.id) ? (
                  <input
                    type="checkbox"
                    checked={isChecked(module, action.id)}
                    disabled={isAdminRole}
                    onChange={() => onToggle(module, action.id)}
                    aria-label={`${action.label} · ${module.label}`}
                    className="h-4 w-4 cursor-pointer accent-[var(--brand-accent)] disabled:cursor-default disabled:opacity-70"
                  />
                ) : (
                  <span className="text-label text-gray-400" title="No aplica en este módulo">—</span>
                )}
              </td>
            ))}
            {!isAdminRole && (
              <td className="px-3 py-3 text-center">
                <input
                  type="checkbox"
                  checked={rowFull}
                  onChange={() => onToggleRow(module)}
                  aria-label={`Todos los permisos · ${module.label}`}
                  className="h-4 w-4 cursor-pointer accent-[var(--brand-accent)]"
                />
              </td>
            )}
          </tr>
        );
      })}
    </>
  );
}
