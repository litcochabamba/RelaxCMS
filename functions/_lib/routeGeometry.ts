/**
 * Geometría de rutas para «Cerca de todo»: limpia la línea que devuelve OSRM
 * antes de guardarla en la configuración del hotel.
 */

export type LngLat = [number, number];

const METERS_PER_DEGREE = 111320;

/** Proyección local en metros alrededor de `ref` (suficiente para una ciudad). */
function toMeters(point: LngLat, ref: LngLat): [number, number] {
  const cos = Math.cos((ref[1] * Math.PI) / 180);
  return [(point[0] - ref[0]) * METERS_PER_DEGREE * cos, (point[1] - ref[1]) * METERS_PER_DEGREE];
}

function segmentDistance(p: [number, number], a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Ramer–Douglas–Peucker: quita puntos que se apartan menos de `tolerance` metros. */
export function simplifyRoute(route: LngLat[], tolerance = 3): LngLat[] {
  if (route.length <= 2) return route.slice();
  const ref = route[0];
  const meters = route.map((point) => toMeters(point, ref));
  const keep = new Array<boolean>(route.length).fill(false);
  keep[0] = true;
  keep[route.length - 1] = true;
  const stack: Array<[number, number]> = [[0, route.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop() as [number, number];
    let farthest = -1;
    let max = tolerance;
    for (let i = start + 1; i < end; i += 1) {
      const distance = segmentDistance(meters[i], meters[start], meters[end]);
      if (distance > max) {
        max = distance;
        farthest = i;
      }
    }
    if (farthest !== -1) {
      keep[farthest] = true;
      stack.push([start, farthest], [farthest, end]);
    }
  }
  return route.filter((_, index) => keep[index]);
}

export function distanceMeters(a: LngLat, b: LngLat): number {
  const [x, y] = toMeters(b, a);
  return Math.hypot(x, y);
}

/**
 * OSRM ajusta los extremos a la calle más cercana. La línea guardada empieza
 * en la puerta del hostal y termina en el punto exacto del lugar.
 */
export function anchorRoute(route: LngLat[], from: LngLat, to: LngLat, gap = 3): LngLat[] {
  const result = route.slice();
  if (result.length === 0 || distanceMeters(result[0], from) > gap) result.unshift(from);
  if (distanceMeters(result[result.length - 1], to) > gap) result.push(to);
  return result;
}

export function roundRoute(route: LngLat[]): LngLat[] {
  const round = (value: number) => Math.round(value * 1e6) / 1e6;
  return route.map(([lng, lat]) => [round(lng), round(lat)]);
}
