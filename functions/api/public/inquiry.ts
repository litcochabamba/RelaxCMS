import { json, readSession, type Env } from '../../_lib/env';
import { checkInquiryAttempts } from '../../_lib/rateLimit';
import { serviceRequest } from '../../_lib/supabase';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const MAX_NAME = 120;
const MAX_EMAIL = 200;
const MAX_PHONE = 40;
const MAX_MESSAGE = 2000;

/**
 * Formulario de contacto de la portada. No pasa por el CRUD del CMS (ese exige
 * sesión y un visitante no la tiene): este endpoint valida los campos, limita
 * los envíos por IP e inserta en `consultas` con la clave secreta, dejando
 * siempre el estado `pending`.
 */
export async function handlePublicInquiry(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  const body = (await request.json().catch(() => null)) as
    | { hotel_id?: string; name?: string; email?: string; phone?: string; message?: string }
    | null;

  const hotelId = (body?.hotel_id || '').trim();
  const name = (body?.name || '').trim();
  const email = (body?.email || '').trim();
  const phone = (body?.phone || '').trim();
  const message = (body?.message || '').trim();

  if (!UUID.test(hotelId)) return json({ error: 'Hotel no válido' }, 400);
  if (!name || name.length > MAX_NAME) return json({ error: 'Nombre no válido' }, 400);
  if (!EMAIL.test(email) || email.length > MAX_EMAIL) return json({ error: 'Correo no válido' }, 400);
  if (phone.length > MAX_PHONE) return json({ error: 'Teléfono no válido' }, 400);
  if (message.length < 5 || message.length > MAX_MESSAGE) {
    return json({ error: 'El mensaje debe tener entre 5 y 2000 caracteres' }, 400);
  }

  const attempts = await checkInquiryAttempts(env, request);
  if (!attempts.allowed) {
    const minutes = Math.max(1, Math.ceil(attempts.retryAfterSeconds / 60));
    return json(
      {
        error: `Enviaste varios mensajes seguidos. Esperá ${minutes} minuto${
          minutes === 1 ? '' : 's'
        } y probá de nuevo.`,
      },
      429,
      { 'Retry-After': String(attempts.retryAfterSeconds) }
    );
  }

  const hotel = await serviceRequest<Array<{ id: string }>>(
    env,
    `hoteles?id=eq.${encodeURIComponent(hotelId)}&select=id&limit=1`
  );
  if (hotel.status === 503) return json({ error: 'Servicio no disponible. Probá más tarde.' }, 503);
  if (hotel.error || !hotel.data?.length) return json({ error: 'Hotel no encontrado' }, 404);

  // Con la sesión de un cliente activo, el mensaje queda en su cuenta y el
  // hotel puede seguir la conversación desde Mensajes. Sin sesión, es de un visitante.
  let clienteId: string | null = null;
  const session = await readSession(env, request);
  if (session?.role === 'client') {
    const client = await serviceRequest<Array<{ id: string; active: boolean | null }>>(
      env,
      `clientes?id=eq.${encodeURIComponent(session.sub)}&select=id,active&limit=1`
    );
    const row = client.data?.[0];
    if (row && row.active !== false) clienteId = row.id;
  }

  const inserted = await serviceRequest<Record<string, unknown>>(env, 'consultas', {
    method: 'POST',
    body: JSON.stringify({
      hotel_id: hotelId,
      ...(clienteId ? { cliente_id: clienteId } : {}),
      name,
      email,
      phone: phone || null,
      message,
      status: 'pending',
    }),
    prefer: 'return=minimal',
  });

  if (inserted.status === 503) return json({ error: 'Servicio no disponible. Probá más tarde.' }, 503);
  if (inserted.error) return json({ error: 'No se pudo guardar el mensaje' }, 400);
  return json({ error: null }, 201);
}

export const onRequestPost = ({ request, env }: { request: Request; env: Env }) =>
  handlePublicInquiry(request, env);
