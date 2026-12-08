import { sessionFetch } from './session';

/** Mensaje de Contacto (tabla `consultas`) visto desde el panel o desde Mi cuenta. */
export interface Conversation {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  message: string;
  status: 'pending' | 'read' | 'replied' | 'archived' | 'closed';
  /** Escribió con su cuenta iniciada: se le puede responder por acá. */
  registered: boolean;
  source: 'contact' | 'promotion';
  created_at: string;
  updated_at: string | null;
  closed_at: string | null;
  replies: number;
}

export interface ConversationMessage {
  id: string;
  author: 'client' | 'staff';
  author_name: string | null;
  body: string;
  created_at: string;
}

export interface Thread {
  conversation: Conversation;
  messages: ConversationMessage[];
}

export type MessagesScope = 'admin' | 'client';

async function request<T>(scope: MessagesScope, query: string, init: RequestInit = {}) {
  try {
    const response = await sessionFetch(`${import.meta.env.BASE_URL}api/${scope}/messages${query}`, {
      ...init,
      headers: init.body ? { 'Content-Type': 'application/json' } : undefined,
    });
    const body = (await response.json().catch(() => null)) as { data?: T; error?: string | null; detail?: string } | null;
    if (!response.ok) {
      // El detalle de la base ayuda a ver la causa real sin abrir la consola.
      const message = body?.error || 'No se pudo completar la operación';
      throw new Error(body?.detail ? `${message} (${body.detail})` : message);
    }
    return (body?.data ?? null) as T;
  } catch (error) {
    throw error instanceof Error ? error : new Error('No se pudo conectar con el servidor');
  }
}

export const messagesApi = {
  list: (scope: MessagesScope, hotelId?: string) =>
    request<Conversation[]>(scope, hotelId ? `?hotel_id=${encodeURIComponent(hotelId)}` : ''),
  thread: (scope: MessagesScope, id: string) => request<Thread>(scope, `?id=${encodeURIComponent(id)}`),
  reply: (scope: MessagesScope, id: string, body: string) =>
    request<ConversationMessage>(scope, '', { method: 'POST', body: JSON.stringify({ id, body }) }),
  close: (scope: MessagesScope, id: string) =>
    request<Conversation>(scope, '', { method: 'PATCH', body: JSON.stringify({ id, action: 'close' }) }),
  markRead: (id: string) => request<null>('admin', '', { method: 'PATCH', body: JSON.stringify({ id, action: 'read' }) }),
  remove: (id: string) => request<null>('admin', `?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
};
