import { json, readSession, type Env } from '../../_lib/env';
import { serviceRequest } from '../../_lib/supabase';
import {
  addReply,
  closeConversation,
  listConversations,
  loadThread,
  UUID,
} from '../../_lib/messages';

/**
 * Mensajes del cliente registrado (Mi cuenta › Mensajes). Todas las consultas
 * filtran por `cliente_id` de la sesión: solo ve y responde las suyas.
 *
 *   GET    → lista · GET ?id=… → conversación
 *   POST   { id, body }  → responder
 *   PATCH  { id, action: 'close' } → cerrar
 */
export async function handleClientMessages(request: Request, env: Env): Promise<Response> {
  const session = await readSession(env, request);
  if (!session) return json({ error: 'Sesión no válida o expirada' }, 401);
  if (session.role !== 'client') return json({ error: 'Esta sección es para clientes' }, 403);

  const own = `&cliente_id=eq.${encodeURIComponent(session.sub)}`;
  const url = new URL(request.url);

  if (request.method === 'GET') {
    const id = (url.searchParams.get('id') || '').trim();
    if (id) {
      if (!UUID.test(id)) return json({ error: 'Mensaje no válido' }, 400);
      return loadThread(env, id, own);
    }
    return listConversations(env, `cliente_id=eq.${encodeURIComponent(session.sub)}`, 100, 'No se pudieron cargar tus mensajes');
  }

  const body = (await request.json().catch(() => null)) as { id?: string; body?: string; action?: string } | null;
  const id = (body?.id || '').trim();
  if (!UUID.test(id)) return json({ error: 'Mensaje no válido' }, 400);

  if (request.method === 'POST') {
    const client = await serviceRequest<{ name: string | null; active: boolean | null }[]>(
      env,
      `clientes?id=eq.${encodeURIComponent(session.sub)}&select=name,active&limit=1`
    );
    const row = client.data?.[0];
    if (!row || row.active === false) return json({ error: 'La cuenta no está activa' }, 403);
    // Una respuesta del cliente vuelve a dejar la conversación pendiente para el hotel.
    return addReply(
      env,
      id,
      own,
      { author: 'client', author_id: session.sub, author_name: row.name || 'Cliente', body: body?.body || '' },
      'pending'
    );
  }

  if (request.method === 'PATCH') {
    if (body?.action !== 'close') return json({ error: 'Acción no válida' }, 400);
    return closeConversation(env, id, own);
  }

  return json({ error: 'Método no permitido' }, 405);
}

export const onRequest = ({ request, env }: { request: Request; env: Env }) => handleClientMessages(request, env);
