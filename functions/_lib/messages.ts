import { json, type Env } from './env';
import { serviceRequest } from './supabase';

/**
 * Mensajes de Contacto (`consultas`) y su conversación (`consulta_mensajes`).
 * Lo comparten el panel (/api/admin/messages) y la cuenta del cliente
 * (/api/client/messages); cada endpoint decide qué filas puede tocar.
 */

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const MAX_REPLY = 2000;

/** Marca de las consultas que llegan desde una promoción (ver promotion-inquiry). */
const PROMOTION_MARKER = 'promotion-inquiry';

/**
 * Error de la base al leer o escribir Mensajes. Si faltan las columnas o la
 * tabla nuevas (no se ejecutó src/supabase/mensajes.sql), lo dice claro en vez
 * de un «No se pudo…» genérico.
 */
export function dbError(error: string | null, fallback: string, status = 400): Response {
  const text = String(error || '');
  if (/(cliente_id|closed_at|consulta_mensajes).*(does not exist|could not find|no existe)|(does not exist|could not find|no existe).*(cliente_id|closed_at|consulta_mensajes)/i.test(text)) {
    return json(
      {
        error: 'Falta preparar la base para Mensajes: ejecutá src/supabase/mensajes.sql en el SQL Editor de Supabase.',
        detail: text.slice(0, 300),
      },
      503
    );
  }
  return json({ error: fallback, detail: text.slice(0, 300) }, status);
}

export const CONVERSATION_COLUMNS =
  'id,name,email,phone,message,status,cliente_id,admin_notes,created_at,updated_at,closed_at';

export interface ConversationRow {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  message: string;
  status: string;
  cliente_id: string | null;
  admin_notes: string | null;
  created_at: string;
  updated_at: string | null;
  closed_at: string | null;
  consulta_mensajes?: { count: number }[];
}

export interface MessageRow {
  id: string;
  author: 'client' | 'staff';
  author_name: string | null;
  body: string;
  created_at: string;
}

/** Lo que recibe el navegador: sin notas internas y con el origen explícito. */
export function toConversation(row: ConversationRow) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    message: row.message,
    status: row.status,
    registered: !!row.cliente_id,
    source: row.admin_notes === PROMOTION_MARKER ? 'promotion' : 'contact',
    created_at: row.created_at,
    updated_at: row.updated_at,
    closed_at: row.closed_at,
    replies: row.consulta_mensajes?.[0]?.count ?? 0,
  };
}

/**
 * Lista de conversaciones con su cantidad de respuestas. Se cuentan con una
 * segunda consulta en vez de `consulta_mensajes(count)` embebido: el conteo
 * embebido depende de que PostgREST tenga habilitadas las funciones de
 * agregación y la relación cargada en su caché, y si no, la lista entera falla.
 */
export async function listConversations(
  env: Env,
  filter: string,
  limit: number,
  fallback: string
): Promise<Response> {
  const list = await serviceRequest<ConversationRow[]>(
    env,
    `consultas?${filter}&select=${CONVERSATION_COLUMNS}&order=updated_at.desc.nullslast&limit=${limit}`
  );
  if (list.status === 503) return json({ error: 'Servicio no disponible. Probá más tarde.' }, 503);
  if (list.error) return dbError(list.error, fallback);
  const rows = list.data ?? [];

  const counts = new Map<string, number>();
  if (rows.length) {
    const ids = rows.map((row) => row.id).join(',');
    const replies = await serviceRequest<{ consulta_id: string }[]>(
      env,
      `consulta_mensajes?consulta_id=in.(${ids})&select=consulta_id`
    );
    // Si el conteo falla, la lista igual se muestra (con 0 respuestas).
    for (const reply of replies.data ?? []) {
      counts.set(reply.consulta_id, (counts.get(reply.consulta_id) ?? 0) + 1);
    }
  }
  return json({
    data: rows.map((row) => ({ ...toConversation(row), replies: counts.get(row.id) ?? 0 })),
    error: null,
  });
}

/** Conversación completa. `filter` restringe (p. ej. al cliente dueño). */
export async function loadThread(env: Env, id: string, filter = ''): Promise<Response> {
  const conversation = await serviceRequest<ConversationRow[]>(
    env,
    `consultas?id=eq.${encodeURIComponent(id)}${filter}&select=${CONVERSATION_COLUMNS}&limit=1`
  );
  if (conversation.status === 503) return json({ error: 'Servicio no disponible. Probá más tarde.' }, 503);
  if (conversation.error) return dbError(conversation.error, 'No se pudo cargar el mensaje');
  const row = conversation.data?.[0];
  if (!row) return json({ error: 'El mensaje ya no existe' }, 404);

  const messages = await serviceRequest<MessageRow[]>(
    env,
    `consulta_mensajes?consulta_id=eq.${encodeURIComponent(id)}` +
      '&select=id,author,author_name,body,created_at&order=created_at.asc&limit=500'
  );
  if (messages.error) return dbError(messages.error, 'No se pudo cargar la conversación');

  return json({ data: { conversation: toConversation(row), messages: messages.data ?? [] }, error: null });
}

/** Agrega una respuesta si la conversación sigue abierta y es de un cliente registrado. */
export async function addReply(
  env: Env,
  id: string,
  filter: string,
  reply: { author: 'client' | 'staff'; author_id: string; author_name: string; body: string },
  nextStatus: string
): Promise<Response> {
  const body = reply.body.trim();
  if (!body || body.length > MAX_REPLY) return json({ error: 'El mensaje debe tener entre 1 y 2000 caracteres' }, 400);

  const current = await serviceRequest<ConversationRow[]>(
    env,
    `consultas?id=eq.${encodeURIComponent(id)}${filter}&select=id,status,cliente_id&limit=1`
  );
  if (current.error) return dbError(current.error, 'No se pudo enviar el mensaje');
  const row = current.data?.[0];
  if (!row) return json({ error: 'El mensaje ya no existe' }, 404);
  if (row.status === 'closed') return json({ error: 'La conversación está cerrada' }, 409);
  if (!row.cliente_id) {
    return json({ error: 'Quien escribió no tiene cuenta: respondé por WhatsApp' }, 409);
  }

  const inserted = await serviceRequest<MessageRow[]>(env, 'consulta_mensajes', {
    method: 'POST',
    body: JSON.stringify({ consulta_id: id, ...reply, body }),
    prefer: 'return=representation',
  });
  if (inserted.error || !inserted.data?.length) return dbError(inserted.error, 'No se pudo enviar el mensaje');

  await serviceRequest(env, `consultas?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ status: nextStatus }),
  });
  return json({ data: inserted.data[0], error: null }, 201);
}

/** Cierra la conversación: ya no admite respuestas ni se consulta en segundo plano. */
export async function closeConversation(env: Env, id: string, filter = ''): Promise<Response> {
  const updated = await serviceRequest<ConversationRow[]>(
    env,
    `consultas?id=eq.${encodeURIComponent(id)}${filter}&select=${CONVERSATION_COLUMNS}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status: 'closed', closed_at: new Date().toISOString() }),
      prefer: 'return=representation',
    }
  );
  if (updated.error) return dbError(updated.error, 'No se pudo cerrar el mensaje');
  if (!updated.data?.length) return json({ error: 'El mensaje ya no existe' }, 404);
  return json({ data: toConversation(updated.data[0]), error: null });
}
