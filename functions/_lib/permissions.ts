import { json, type Env, type SessionPayload } from './env';
import { serviceRequest } from './supabase';
import {
  hasPermission,
  parseStoredPermissions,
  PERMISSIONS_CONFIG_KEY,
  type PermissionAction,
  type RolePermissions,
} from '../../src/shared/permissions';

/** Permisos del Responsable guardados en la base (o los de fábrica). */
export async function loadModeratorPermissions(env: Env): Promise<RolePermissions> {
  const result = await serviceRequest<{ value: string | null }[]>(
    env,
    `configuracion_hotel?key=eq.${PERMISSIONS_CONFIG_KEY}&select=value&limit=1`
  );
  return parseStoredPermissions(result.data?.[0]?.value ?? null);
}

/** Devuelve una respuesta 403 si la sesión no puede hacer la acción en el módulo. */
export async function denyUnless(
  env: Env,
  session: SessionPayload,
  module: string,
  action: PermissionAction
): Promise<Response | null> {
  if (session.role === 'admin') return null;
  const permissions = session.role === 'moderator' ? await loadModeratorPermissions(env) : {};
  if (hasPermission(session.role, permissions, module, action)) return null;
  return json({ error: 'Tu rol no tiene permiso para esta acción' }, 403);
}
