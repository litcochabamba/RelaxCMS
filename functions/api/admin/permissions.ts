import { json, readSession, type Env } from '../../_lib/env';
import { serviceRequest } from '../../_lib/supabase';
import { loadModeratorPermissions } from '../../_lib/permissions';
import { PERMISSIONS_CONFIG_KEY, sanitizePermissions } from '../../../src/shared/permissions';

/**
 * Roles y permisos del panel.
 *
 *   GET  /api/admin/permissions  → { role, moderator }   (personal del panel)
 *   PUT  /api/admin/permissions  { hotel_id, moderator } (solo Administrador)
 *
 * El Administrador siempre tiene todo; acá solo se guarda lo del Responsable.
 */
export async function handlePermissions(request: Request, env: Env): Promise<Response> {
  const session = await readSession(env, request);
  if (!session) return json({ error: 'Sesión no válida o expirada' }, 401);
  if (session.role !== 'admin' && session.role !== 'moderator') {
    return json({ error: 'La cuenta no tiene permisos de administración' }, 403);
  }

  if (request.method === 'GET') {
    return json({ data: { role: session.role, moderator: await loadModeratorPermissions(env) }, error: null });
  }

  if (request.method !== 'PUT') return json({ error: 'Método no permitido' }, 405);
  if (session.role !== 'admin') return json({ error: 'Solo el Administrador cambia los permisos' }, 403);

  const body = (await request.json().catch(() => null)) as { hotel_id?: string; moderator?: unknown } | null;
  const hotelId = String(body?.hotel_id || '').trim();
  if (!/^[0-9a-f-]{36}$/i.test(hotelId)) return json({ error: 'Hotel no válido' }, 400);
  const moderator = sanitizePermissions(body?.moderator);
  const value = JSON.stringify({ moderator });

  const existing = await serviceRequest<{ id: string }[]>(
    env,
    `configuracion_hotel?hotel_id=eq.${hotelId}&key=eq.${PERMISSIONS_CONFIG_KEY}&select=id&limit=1`
  );
  if (existing.error) return json({ error: 'No se pudieron leer los permisos' }, 400);

  const saved = existing.data?.length
    ? await serviceRequest(env, `configuracion_hotel?id=eq.${existing.data[0].id}`, {
        method: 'PATCH',
        body: JSON.stringify({ value }),
      })
    : await serviceRequest(env, 'configuracion_hotel', {
        method: 'POST',
        body: JSON.stringify({ hotel_id: hotelId, key: PERMISSIONS_CONFIG_KEY, value, group: 'seguridad' }),
      });
  if (saved.error) return json({ error: 'No se pudieron guardar los permisos' }, 400);
  return json({ data: { role: session.role, moderator }, error: null });
}

export const onRequestGet = ({ request, env }: { request: Request; env: Env }) => handlePermissions(request, env);
export const onRequestPut = ({ request, env }: { request: Request; env: Env }) => handlePermissions(request, env);
