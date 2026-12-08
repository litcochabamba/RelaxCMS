import { json, readSession, type Env } from '../../_lib/env';
import { serviceRequest } from '../../_lib/supabase';
import { denyUnless } from '../../_lib/permissions';
import {
  addReply,
  closeConversation,
  listConversations,
  loadThread,
  UUID,
} from '../../_lib/messages';

/**
 * Mensajes de Contacto en el panel (módulo «Mensajes» de Roles y permisos).
 *
 *   GET    ?hotel_id=…           lista                      → Ver
 *   GET    ?id=…                 conversación               → Ver
 *   POST   { id, body }          responder (solo registrados) → Crear
 *   PATCH  { id, action }        'read' | 'close'           → Editar
 *   DELETE ?id=…                 eliminar                   → Eliminar
 */
export async function handleAdminMessages(request: Request, env: Env): Promise<Response> {
  const session = await readSession(env, request);
  if (!session) return json({ error: 'Sesión no válida o expirada' }, 401);

  const action =
    request.method === 'GET' ? 'view' : request.method === 'POST' ? 'create' : request.method === 'PATCH' ? 'edit' : 'delete';
  const denied = await denyUnless(env, session, 'messages', action);
  if (denied) return denied;

  const url = new URL(request.url);

  if (request.method === 'GET') {
    const id = (url.searchParams.get('id') || '').trim();
    if (id) {
      if (!UUID.test(id)) return json({ error: 'Mensaje no válido' }, 400);
      return loadThread(env, id);
    }
    const hotelId = (url.searchParams.get('hotel_id') || '').trim();
    if (!UUID.test(hotelId)) return json({ error: 'Hotel no válido' }, 400);
    return listConversations(env, `hotel_id=eq.${encodeURIComponent(hotelId)}`, 300, 'No se pudieron cargar los mensajes');
  }

  if (request.method === 'DELETE') {
    const id = (url.searchParams.get('id') || '').trim();
    if (!UUID.test(id)) return json({ error: 'Mensaje no válido' }, 400);
    const removed = await serviceRequest(env, `consultas?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (removed.error) return json({ error: 'No se pudo eliminar el mensaje' }, 400);
    return json({ data: null, error: null });
  }

  const body = (await request.json().catch(() => null)) as { id?: string; body?: string; action?: string } | null;
  const id = (body?.id || '').trim();
  if (!UUID.test(id)) return json({ error: 'Mensaje no válido' }, 400);

  if (request.method === 'POST') {
    const user = await serviceRequest<{ name: string | null }[]>(
      env,
      `usuarios?id=eq.${encodeURIComponent(session.sub)}&select=name&limit=1`
    );
    return addReply(
      env,
      id,
      '',
      { author: 'staff', author_id: session.sub, author_name: user.data?.[0]?.name || 'Hotel', body: body?.body || '' },
      'replied'
    );
  }

  if (request.method === 'PATCH') {
    if (body?.action === 'close') return closeConversation(env, id);
    if (body?.action === 'read') {
      // Solo pasa a «leído» lo que estaba pendiente; no toca respondidos ni cerrados.
      await serviceRequest(env, `consultas?id=eq.${encodeURIComponent(id)}&status=eq.pending`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'read' }),
      });
      return json({ data: null, error: null });
    }
    return json({ error: 'Acción no válida' }, 400);
  }

  return json({ error: 'Método no permitido' }, 405);
}

export const onRequest = ({ request, env }: { request: Request; env: Env }) => handleAdminMessages(request, env);
