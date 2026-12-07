import { json, readSession, type Env } from '../../_lib/env';
import { anchorRoute, roundRoute, simplifyRoute, type LngLat } from '../../_lib/routeGeometry';

/**
 * Calcula la ruta por calle desde el hostal hasta un lugar de «Cerca de
 * todo» (solo personal). El CMS la pide una vez, al guardar el lugar, y la
 * guarda; el sitio público nunca llama a este endpoint.
 *
 *   POST /api/admin/route
 *   { from: {lat,lng}, to: {lat,lng}, via?: {lat,lng} | null, mode: 'car' | 'walk' }
 *
 * Usa los servidores públicos de OSRM sobre OpenStreetMap, que ya resuelven
 * el camino más corto por la red de calles (respetando sentidos de
 * circulación en auto).
 */

const OSRM_CAR = 'https://router.project-osrm.org/route/v1/driving/';
const OSRM_FOOT = 'https://routing.openstreetmap.de/routed-foot/route/v1/driving/';
/** Un lugar «cercano» a más de esta distancia en línea recta es un error de carga. */
const MAX_STRAIGHT_KM = 80;

interface Point {
  lat: number;
  lng: number;
}

function readPoint(value: unknown): Point | null {
  if (!value || typeof value !== 'object') return null;
  const { lat, lng } = value as { lat?: unknown; lng?: unknown };
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

const toLngLat = (point: Point): LngLat => [point.lng, point.lat];

function straightKm(a: Point, b: Point): number {
  const cos = Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot((b.lng - a.lng) * 111.32 * cos, (b.lat - a.lat) * 111.32);
}

export async function handleRoute(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  const session = await readSession(env, request);
  if (!session) return json({ error: 'Sesión no válida o expirada' }, 401);
  if (session.role !== 'admin' && session.role !== 'moderator') {
    return json({ error: 'La cuenta no tiene permisos de administración' }, 403);
  }

  const body = (await request.json().catch(() => null)) as
    | { from?: unknown; to?: unknown; via?: unknown; mode?: unknown }
    | null;
  const from = readPoint(body?.from);
  const to = readPoint(body?.to);
  const via = body?.via == null ? null : readPoint(body.via);
  if (!from || !to || (body?.via != null && !via)) return json({ error: 'Coordenadas no válidas' }, 400);
  if (straightKm(from, to) > MAX_STRAIGHT_KM || (via && straightKm(from, via) > MAX_STRAIGHT_KM)) {
    return json({ error: `El lugar está a más de ${MAX_STRAIGHT_KM} km del hostal. Revisa las coordenadas.` }, 400);
  }

  const mode = body?.mode === 'walk' ? 'walk' : 'car';
  const points = [from, ...(via ? [via] : []), to].map((point) => `${point.lng},${point.lat}`).join(';');
  const url = `${mode === 'walk' ? OSRM_FOOT : OSRM_CAR}${points}?overview=full&geometries=geojson`;

  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': 'RelaxWeb/1.0 (hostalrelax.com)' },
      signal: AbortSignal.timeout(12000),
    });
    const data = (await response.json().catch(() => null)) as
      | { code?: string; routes?: Array<{ geometry?: { coordinates?: unknown } }> }
      | null;
    const coordinates = data?.routes?.[0]?.geometry?.coordinates;
    if (!response.ok || data?.code !== 'Ok' || !Array.isArray(coordinates)) {
      return json({ error: 'El servicio de rutas no encontró un camino entre esos puntos.' }, 502);
    }

    const line = coordinates.filter(
      (point): point is LngLat =>
        Array.isArray(point) && point.length >= 2 && Number.isFinite(point[0]) && Number.isFinite(point[1])
    ).map((point) => [point[0], point[1]] as LngLat);
    if (line.length < 2) return json({ error: 'La ruta llegó vacía.' }, 502);

    const route = roundRoute(simplifyRoute(anchorRoute(line, toLngLat(from), toLngLat(to)), 3));
    return json({ data: { route }, error: null });
  } catch {
    return json({ error: 'No se pudo consultar el servicio de rutas. Intenta de nuevo.' }, 502);
  }
}

export const onRequestPost = ({ request, env }: { request: Request; env: Env }) => handleRoute(request, env);
