import type { Env } from './env';
import { serviceRequest } from './supabase';

/**
 * Habitaciones ocupadas que publica RelaxPMS.
 *
 * La web las consulta al abrir una página que muestra disponibilidad (galería
 * o formulario de reserva). No hay polling ni botón de sincronizar: cada
 * consulta de disponibilidad pregunta al PMS en ese momento, y si el PMS no
 * responde la web sigue funcionando con las reservas de Supabase.
 *
 * La clave de la integración vive solo en el servidor. El navegador nunca
 * habla con RelaxPMS.
 */

export interface PmsOccupiedRoom {
  pms_room_id: number;
  room_type: string | null;
  room_name: string | null;
  /** Puede faltar: el PMS informa ocupaciones de estado sin fecha de entrada. */
  check_in: string | null;
  check_out: string | null;
  reason: 'stay' | 'reservation' | 'status' | 'maintenance' | 'out_of_service';
}

/** Horario general del hotel según el PMS (Configuración del hotel), «HH:MM». */
export interface PmsSchedule {
  check_in: string;
  check_out: string;
}

export interface PmsOccupancy {
  rooms: PmsOccupiedRoom[];
  /** null si el PMS es anterior a este campo o no pudo leer su configuración. */
  schedule: PmsSchedule | null;
}

export interface OccupiedRange {
  room_type: string;
  check_in: string;
  check_out: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIMEOUT_MS = 4000;

const clean = (value: unknown) => String(value ?? '').trim();

function isDate(value: unknown): value is string {
  return typeof value === 'string' && DATE.test(value);
}

function plusOneDay(date: string): string {
  const time = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(time)) return date;
  return new Date(time + 86_400_000).toISOString().slice(0, 10);
}

/** Mismo criterio visible que usa la galería y el formulario. */
function unitNumber(name: string): string {
  return name
    .replace(/^dep\.?\s*/i, '')
    .replace(/^n[.º°]?\s*/i, '')
    .replace(/^\./, '')
    .trim();
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

function readSchedule(value: unknown): PmsSchedule | null {
  const raw = value as { check_in?: unknown; check_out?: unknown } | null;
  const checkIn = clean(raw?.check_in);
  const checkOut = clean(raw?.check_out);
  return HHMM.test(checkIn) && HHMM.test(checkOut) ? { check_in: checkIn, check_out: checkOut } : null;
}

/**
 * Pide las ocupadas al PMS. Devuelve `null` si la integración no está
 * configurada o si el PMS no respondió: en los dos casos la disponibilidad
 * sigue con lo que hay en Supabase.
 */
export async function fetchPmsOccupiedRooms(env: Env): Promise<PmsOccupiedRoom[] | null> {
  return (await fetchPmsOccupancy(env))?.rooms ?? null;
}

/** Igual que `fetchPmsOccupiedRooms`, más el horario general del hotel. */
export async function fetchPmsOccupancy(env: Env): Promise<PmsOccupancy | null> {
  const base = clean(env.RELAXPMS_API_URL).replace(/\/+$/, '');
  const key = clean(env.RELAXPMS_API_KEY) || clean(env.INTEGRATIONS_API_KEY);
  if (!base || !key) return null;

  try {
    const response = await fetch(`${base}/api/integrations/v1/occupied-rooms`, {
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return null;

    const body = (await response.json().catch(() => null)) as
      | { data?: { rooms?: PmsOccupiedRoom[] | null; schedule?: unknown } | null }
      | null;
    const rows = body?.data?.rooms;
    if (!Array.isArray(rows)) return null;
    const schedule = readSchedule(body?.data?.schedule);

    /*
     * No se exige fecha de entrada: el PMS también informa habitaciones
     * ocupadas sin estadía con fechas (estado manual, limpieza o uso interno).
     * Filtrarlas acá las descartaba antes de que `pmsRangesForWindow` pudiera
     * tratarlas, y por eso el CMS las mostraba libres aunque el PMS las tenga
     * tomadas. Sin fecha de entrada, ese rango usa la ventana consultada.
     */
    const rooms = rows.filter(
      (room) =>
        Number.isFinite(Number(room?.pms_room_id)) &&
        Number(room.pms_room_id) > 0 &&
        (room.check_out == null || isDate(room.check_out))
    );
    return { rooms, schedule };
  } catch {
    return null;
  }
}

interface RoomLabelMaps {
  /** pms_id de la unidad → "Tipo · Habitación 13". */
  byPmsId: Map<number, string>;
  /** "Tipo · Habitación 13" → pms_id de la unidad. */
  byLabel: Map<string, number>;
}

/**
 * Traduce los ids del PMS al rótulo que usa la web (`tipos_habitacion` y
 * `unidades_habitacion` guardan `pms_id` justamente para esto).
 */
export async function loadPmsRoomLabels(env: Env, hotelId: string): Promise<RoomLabelMaps> {
  const byPmsId = new Map<number, string>();
  const byLabel = new Map<string, number>();

  const [types, units] = await Promise.all([
    serviceRequest<Array<{ id: string; name: string; grupo: string | null }>>(
      env,
      `tipos_habitacion?hotel_id=eq.${encodeURIComponent(hotelId)}&select=id,name,grupo`
    ),
    serviceRequest<Array<{ id: string; tipo_id: string; name: string; pms_id: number | null }>>(
      env,
      `unidades_habitacion?hotel_id=eq.${encodeURIComponent(hotelId)}&select=id,tipo_id,name,pms_id`
    ),
  ]);

  const typeById = new Map((types.data ?? []).map((type) => [type.id, type]));
  for (const unit of units.data ?? []) {
    const type = typeById.get(unit.tipo_id);
    const pmsId = Number(unit.pms_id);
    if (!type || !Number.isFinite(pmsId) || pmsId <= 0) continue;
    const prefix = type.grupo === 'departamento' ? 'Departamento' : 'Habitación';
    const label = `${type.name} · ${prefix} ${unitNumber(unit.name)}`.trim();
    byPmsId.set(pmsId, label);
    byLabel.set(label, pmsId);
  }

  return { byPmsId, byLabel };
}

/**
 * Convierte las ocupadas del PMS en rangos para la ventana consultada.
 *
 * Una ocupación sin fecha de salida (`status` sin estadía) bloquea solo el día
 * de hoy: mañana la habitación vuelve a ofrecerse, salvo que el PMS diga otra
 * cosa. Una estadía usa su salida estimada y una reserva del PMS
 * (`reservation`) sus propias fechas. Mantenimiento y fuera de servicio se
 * tratan aparte: bloquean cualquier fecha de la ventana.
 */
export function pmsRangesForWindow(
  rooms: PmsOccupiedRoom[],
  labels: RoomLabelMaps,
  checkIn: string,
  checkOut: string
): OccupiedRange[] {
  const out: OccupiedRange[] = [];
  for (const room of rooms) {
    const label = labels.byPmsId.get(Number(room.pms_room_id));
    if (!label) continue;

    // Mantenimiento y fuera de servicio bloquean toda la ventana consultada:
    // la unidad no vuelve a estar disponible hasta que el PMS cambie el estado.
    if (room.reason === 'maintenance' || room.reason === 'out_of_service') {
      out.push({ room_type: label, check_in: checkIn, check_out: checkOut });
      continue;
    }

    const from = isDate(room.check_in) ? room.check_in : checkIn;
    const until = isDate(room.check_out) ? room.check_out : plusOneDay(from);

    // Sin solapamiento con la ventana pedida: no bloquea esas fechas.
    if (!(until > checkIn && from < checkOut)) continue;
    out.push({ room_type: label, check_in: from, check_out: until });
  }
  return out;
}

/**
 * ¿Esta unidad está ocupada en el PMS para esas fechas?
 *
 * Se usa al guardar la solicitud: el formulario ya la deshabilita, pero dos
 * personas pueden enviar a la vez. Si no se puede mapear el rótulo o el PMS no
 * responde, no se bloquea (la reserva sigue su curso normal).
 */
export async function isPmsRoomOccupied(
  env: Env,
  hotelId: string,
  roomLabel: string,
  checkIn: string,
  checkOut: string
): Promise<boolean> {
  const occupied = await fetchPmsOccupiedRooms(env);
  if (!occupied?.length) return false;

  const labels = await loadPmsRoomLabels(env, hotelId);
  const pmsId = labels.byLabel.get(roomLabel);
  if (!pmsId) return false;

  const matches = occupied.filter((room) => Number(room.pms_room_id) === pmsId);
  return pmsRangesForWindow(matches, labels, checkIn, checkOut).length > 0;
}

/** Día de hoy en La Paz («YYYY-MM-DD»): el del hotel, no el de UTC. */
export function hotelToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/La_Paz',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

interface NowRange {
  from: string;
  until: string;
}

/**
 * Estado de cada unidad AHORA, para la galería.
 *
 * Las fechas responden «¿está libre en estas noches?»; esto responde «¿cómo
 * está hoy?». Una estadía que sale hoy sigue ocupando la habitación hasta la
 * hora de salida, así que cuenta como ocupada ahora aunque esa noche ya se
 * pueda vender. Por eso cada unidad ocupada trae el día desde el que se puede
 * reservar (encadenando una reserva que empiece justo cuando termina otra), o
 * `null` si no tiene fecha prevista: mantenimiento, fuera de servicio, o una
 * estadía vencida que sigue abierta en el PMS.
 *
 * Solo viajan rótulos y días; nunca la hora real de salida de un huésped.
 */
export function buildNowState(
  webRows: Array<{ room_type: string | null; check_in: string; check_out: string }>,
  pmsRooms: PmsOccupiedRoom[] | null,
  labels: RoomLabelMaps | null,
  today: string
): { busy: string[]; freeFrom: Array<{ room_type: string; free_from: string | null }> } {
  const ranges = new Map<string, NowRange[]>();
  const indefinite = new Set<string>();
  const add = (label: string | null | undefined, from: string, until: string) => {
    if (!label || !isDate(from) || !isDate(until) || until < today) return;
    ranges.set(label, [...(ranges.get(label) || []), { from, until }]);
  };

  for (const row of webRows) add(row.room_type, row.check_in, row.check_out);

  for (const room of pmsRooms ?? []) {
    const label = labels?.byPmsId.get(Number(room.pms_room_id));
    if (!label) continue;
    const dated = isDate(room.check_out);
    if (room.reason === 'maintenance' || room.reason === 'out_of_service' || !dated) {
      indefinite.add(label);
      continue;
    }
    add(label, isDate(room.check_in) ? room.check_in : today, room.check_out as string);
  }

  const busy = new Set<string>(indefinite);
  for (const [label, list] of ranges) {
    // Inclusivo en la salida: el día que sale, el huésped sigue adentro.
    if (list.some((range) => range.from <= today && today <= range.until)) busy.add(label);
  }

  const freeFrom = Array.from(busy, (label) => {
    if (indefinite.has(label)) return { room_type: label, free_from: null };
    const list = [...(ranges.get(label) || [])].sort((a, b) => a.from.localeCompare(b.from));
    let day = today;
    // Semiabierto para reservar: la noche del día de salida ya se puede vender.
    for (let guard = 0; guard < 400; guard += 1) {
      const blocking = list.find((range) => range.from <= day && day < range.until);
      if (!blocking) break;
      day = blocking.until;
    }
    return { room_type: label, free_from: day };
  });

  return { busy: Array.from(busy), freeFrom };
}
