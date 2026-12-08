import { json, readSession, type Env } from '../../_lib/env';
import { serviceRequest } from '../../_lib/supabase';
import { denyUnless } from '../../_lib/permissions';

const STATUSES = ['pending', 'confirmed', 'cancelled', 'completed'] as const;
type Status = (typeof STATUSES)[number];

/** Estados desde los que se puede llegar a cada uno. Cancelada y completada son finales. */
const ALLOWED_FROM: Record<Status, Status[]> = {
  pending: [],
  confirmed: ['pending'],
  cancelled: ['pending', 'confirmed'],
  completed: ['confirmed'],
};
/** Solo estas se pueden borrar: una activa se cancela primero, así RelaxPMS se entera por el cambio de estado. */
const DELETABLE: Status[] = ['cancelled', 'completed'];

const STATUS_LABEL: Record<Status, string> = {
  pending: 'pendiente',
  confirmed: 'confirmada',
  cancelled: 'cancelada',
  completed: 'completada',
};

const COLUMNS = [
  'id',
  'hotel_id',
  'cliente_id',
  'guest_name',
  'guest_email',
  'guest_phone',
  'check_in',
  'check_out',
  'adults',
  'children_count',
  'room_type',
  'message',
  'status',
  'created_at',
].join(',');

async function authorize(request: Request, env: Env) {
  const session = await readSession(env, request);
  if (!session) return json({ error: 'Sesión no válida o expirada' }, 401);
  // Leer = Ver; cambiar el estado = Editar; borrar = Eliminar (Reservas en Roles y permisos).
  const action = request.method === 'GET' ? 'view' : request.method === 'DELETE' ? 'delete' : 'edit';
  return denyUnless(env, session, 'reservations', action);
}

/**
 * Reservas del panel.
 *
 * Se leen y escriben con la clave secreta porque `reservas` guarda datos
 * personales de los huéspedes y no es legible con la clave anónima desde el
 * navegador. Solo se permite cambiar el estado y solo a valores conocidos.
 */
export async function handleAdminReservations(request: Request, env: Env): Promise<Response> {
  const denied = await authorize(request, env);
  if (denied) return denied;

  if (request.method === 'GET') {
    const hotelId = new URL(request.url).searchParams.get('hotel_id') || '';
    if (!hotelId) return json({ error: 'Falta hotel_id' }, 400);

    const result = await serviceRequest<Record<string, unknown>[]>(
      env,
      `reservas?select=${COLUMNS}&hotel_id=eq.${encodeURIComponent(hotelId)}&order=created_at.desc&limit=200`
    );
    if (result.error) return json({ error: 'No se pudieron cargar las reservas' }, 400);
    return json({ data: result.data ?? [], error: null });
  }

  if (request.method === 'DELETE') {
    const id = (new URL(request.url).searchParams.get('id') || '').trim();
    if (!id) return json({ error: 'Falta la reserva' }, 400);

    const removed = await serviceRequest<Record<string, unknown>[]>(
      env,
      `reservas?id=eq.${encodeURIComponent(id)}&status=in.(${DELETABLE.join(',')})&select=id`,
      { method: 'DELETE', prefer: 'return=representation' }
    );
    if (removed.status === 503) return json({ error: 'Servicio no disponible. Probá más tarde.' }, 503);
    if (removed.error) return json({ error: 'No se pudo eliminar la reserva' }, 400);
    if (removed.data?.length) return json({ data: null, error: null });

    const exists = await serviceRequest<{ id: string }[]>(env, `reservas?id=eq.${encodeURIComponent(id)}&select=id&limit=1`);
    if (!exists.data?.length) return json({ error: 'La reserva ya no existe' }, 404);
    return json({ error: 'Solo se pueden eliminar reservas canceladas o completadas. Cancélala primero.' }, 409);
  }

  if (request.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  const body = (await request.json().catch(() => null)) as
    | { id?: string; status?: string }
    | null;
  const id = (body?.id || '').trim();
  const status = (body?.status || '').trim() as Status;

  if (!id) return json({ error: 'Falta la reserva' }, 400);
  if (!STATUSES.includes(status)) return json({ error: 'Estado no válido' }, 400);

  // El cambio solo se aplica si la reserva está en un estado desde el que se permite:
  // una cancelada ya no se confirma, y una completada ya no se cancela.
  const from = ALLOWED_FROM[status];
  if (!from.length) return json({ error: 'Estado no válido' }, 400);

  const updated = await serviceRequest<Record<string, unknown>[]>(
    env,
    `reservas?id=eq.${encodeURIComponent(id)}&status=in.(${from.join(',')})&select=id,status`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
      prefer: 'return=representation',
    }
  );

  if (updated.status === 503) return json({ error: 'Servicio no disponible. Probá más tarde.' }, 503);
  if (updated.error) return json({ error: 'No se pudo actualizar la reserva' }, 400);
  if (updated.data?.length) return json({ data: updated.data[0], error: null });

  const current = await serviceRequest<{ status: Status }[]>(
    env,
    `reservas?id=eq.${encodeURIComponent(id)}&select=status&limit=1`
  );
  const row = current.data?.[0];
  if (!row) return json({ error: 'La reserva ya no existe' }, 404);
  return json({ error: `La reserva está ${STATUS_LABEL[row.status] ?? row.status}: ya no admite ese cambio.` }, 409);
}

export const onRequestGet = ({ request, env }: { request: Request; env: Env }) =>
  handleAdminReservations(request, env);

export const onRequestPost = ({ request, env }: { request: Request; env: Env }) =>
  handleAdminReservations(request, env);

export const onRequestDelete = ({ request, env }: { request: Request; env: Env }) =>
  handleAdminReservations(request, env);
