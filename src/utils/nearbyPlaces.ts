/**
 * «Cerca de todo»: lugares alrededor del hostal con su ruta por calle.
 *
 * Se guardan como JSON en la configuración del hotel (`nearby_places`). La
 * ruta se calcula una sola vez, al guardar el lugar en el CMS, con el servicio
 * de rutas de OpenStreetMap (OSRM), y queda guardada como una lista de puntos
 * [lng, lat]. El sitio solo la dibuja: no consulta ningún servicio externo en
 * cada visita. La distancia se mide sobre esa misma línea y el tiempo es una
 * estimación con una velocidad urbana fija.
 */

export type NearbyMode = 'car' | 'walk';
export type LngLat = [number, number];

export interface LatLng {
  lat: number;
  lng: number;
}

export interface NearbyPlace {
  id: string;
  /** Nombre completo (tarjeta del mapa). */
  name: string;
  /** Nombre corto para la pestaña y la etiqueta del mapa. */
  short: string;
  description: string;
  mode: NearbyMode;
  lat: number;
  lng: number;
  /** Punto de paso opcional para forzar la calle por donde va la ruta. */
  via: LatLng | null;
  /** Si es un atractivo turístico, la tarjeta enlaza a esa sección. */
  attraction: boolean;
  /** Ruta por calle desde el hostal; vacía mientras no se calcule. */
  route: LngLat[];
}

export interface NearbyConfig {
  origin: LatLng;
  places: NearbyPlace[];
}

export const NEARBY_PLACES_KEY = 'nearby_places';
export const NEARBY_MAX_PLACES = 8;
export const NEARBY_MAX_ROUTE_POINTS = 2000;

/** Velocidades para estimar el tiempo: ciudad en auto y a pie. */
export const CAR_KMH = 22;
export const WALK_KMH = 4.5;

const EARTH_RADIUS = 6371008.8;

function isLat(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 90;
}

function isLng(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 180;
}

/** Distancia en metros entre dos puntos [lng, lat]. */
export function haversine(a: LngLat, b: LngLat): number {
  const toRad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * toRad;
  const dLng = (b[0] - a[0]) * toRad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * toRad) * Math.cos(b[1] * toRad) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Largo de la ruta en metros. */
export function routeLength(route: LngLat[]): number {
  let total = 0;
  for (let i = 1; i < route.length; i += 1) total += haversine(route[i - 1], route[i]);
  return total;
}

export function travelMinutes(distance: number, mode: NearbyMode): number {
  const kmh = mode === 'walk' ? WALK_KMH : CAR_KMH;
  return Math.max(1, Math.round((distance / 1000 / kmh) * 60));
}

/** «380 m», «2,0 km». */
export function formatDistance(distance: number): string {
  if (distance < 1000) return `${Math.round(distance / 10) * 10} m`;
  return `${(distance / 1000).toFixed(1).replace('.', ',')} km`;
}

/** «5 min en auto», «5 min a pie». */
export function travelLabel(distance: number, mode: NearbyMode): string {
  return `${travelMinutes(distance, mode)} min ${mode === 'walk' ? 'a pie' : 'en auto'}`;
}

/**
 * Lee «-17.4145, -66.1556» tal como lo copia Google Maps (también acepta
 * punto y coma o espacios como separador).
 */
export function parseCoordinatePair(text: string): LatLng | null {
  const parts = text.trim().split(/\s*[,;]\s*|\s+/).filter(Boolean);
  if (parts.length !== 2) return null;
  const lat = Number(parts[0]);
  const lng = Number(parts[1]);
  return isLat(lat) && isLng(lng) ? { lat, lng } : null;
}

export function formatCoordinatePair(point: LatLng | null): string {
  return point ? `${point.lat}, ${point.lng}` : '';
}

/** Enlace de Google Maps con la ruta desde el hostal hasta el lugar. */
export function directionsUrl(origin: LatLng, place: Pick<NearbyPlace, 'lat' | 'lng' | 'mode'>): string {
  const params = new URLSearchParams({
    api: '1',
    origin: `${origin.lat},${origin.lng}`,
    destination: `${place.lat},${place.lng}`,
    travelmode: place.mode === 'walk' ? 'walking' : 'driving',
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

function readPoint(value: unknown): LatLng | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as { lat?: unknown; lng?: unknown };
  return isLat(record.lat) && isLng(record.lng) ? { lat: record.lat, lng: record.lng } : null;
}

function readRoute(value: unknown): LngLat[] {
  if (!Array.isArray(value)) return [];
  const route: LngLat[] = [];
  for (const point of value.slice(0, NEARBY_MAX_ROUTE_POINTS)) {
    if (!Array.isArray(point) || point.length !== 2 || !isLng(point[0]) || !isLat(point[1])) return [];
    route.push([point[0], point[1]]);
  }
  return route.length >= 2 ? route : [];
}

function readText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** Lee la configuración guardada; null si no hay nada válido. */
export function parseNearbyConfig(raw?: string | null): NearbyConfig | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const record = parsed as { origin?: unknown; places?: unknown };
    const origin = readPoint(record.origin);
    if (!origin || !Array.isArray(record.places)) return null;

    const places = record.places
      .slice(0, NEARBY_MAX_PLACES)
      .map((entry, index): NearbyPlace | null => {
        if (!entry || typeof entry !== 'object') return null;
        const item = entry as Record<string, unknown>;
        const point = readPoint(item);
        const name = readText(item.name, 80);
        if (!point || !name) return null;
        return {
          id: readText(item.id, 60) || `lugar-${index + 1}`,
          name,
          short: readText(item.short, 40) || name,
          description: readText(item.description, 160),
          mode: item.mode === 'walk' ? 'walk' : 'car',
          lat: point.lat,
          lng: point.lng,
          via: readPoint(item.via),
          attraction: item.attraction === true,
          route: readRoute(item.route),
        };
      })
      .filter((place): place is NearbyPlace => place !== null);

    return { origin, places };
  } catch {
    return null;
  }
}

export function serializeNearbyConfig(config: NearbyConfig): string {
  return JSON.stringify({
    origin: config.origin,
    places: config.places.map((place) => ({
      id: place.id,
      name: place.name,
      short: place.short,
      description: place.description,
      mode: place.mode,
      lat: place.lat,
      lng: place.lng,
      via: place.via,
      attraction: place.attraction,
      route: place.route,
    })),
  });
}

/**
 * Valores iniciales: Hostal Relax II y los lugares que ya están medidos. Las
 * rutas se calcularon con OSRM sobre OpenStreetMap, igual que lo hace el CMS.
 */
export const DEFAULT_NEARBY: NearbyConfig = {
  origin: { lat: -17.41450137310046, lng: -66.1556245445754 },
  places: [
    {
      id: 'aeropuerto',
      name: 'Aeropuerto Jorge Wilstermann',
      short: 'Aeropuerto',
      description: 'Vuelos nacionales e internacionales.',
      mode: 'car',
      lat: -17.420987,
      lng: -66.180174,
      via: null,
      attraction: false,
      route: [[-66.155623,-17.414572],[-66.156741,-17.414597],[-66.156755,-17.414352],[-66.158298,-17.423574],[-66.159225,-17.427518],[-66.160935,-17.433402],[-66.162105,-17.43323],[-66.162096,-17.433776],[-66.16227,-17.433954],[-66.164042,-17.434238],[-66.164398,-17.434155],[-66.174999,-17.425044],[-66.175406,-17.425183],[-66.183208,-17.431362],[-66.183664,-17.431104],[-66.184057,-17.430453],[-66.18521,-17.429705],[-66.184742,-17.42875],[-66.184915,-17.427811],[-66.184812,-17.423381],[-66.180747,-17.423828],[-66.180188,-17.423149],[-66.180174,-17.420987]],
    },
    {
      id: 'terminal',
      name: 'Terminal de Buses Cochabamba',
      short: 'Terminal de buses',
      description: 'Salidas a todo el país.',
      mode: 'car',
      lat: -17.40250753036313,
      lng: -66.15761605260904,
      via: null,
      attraction: false,
      route: [[-66.155623,-17.414572],[-66.155958,-17.414581],[-66.156651,-17.414608],[-66.156741,-17.414597],[-66.156725,-17.414506],[-66.15672,-17.41436],[-66.156719,-17.414257],[-66.156641,-17.413835],[-66.156602,-17.413617],[-66.156508,-17.413103],[-66.156479,-17.412942],[-66.156432,-17.412667],[-66.156417,-17.412577],[-66.156382,-17.412512],[-66.156342,-17.412422],[-66.156265,-17.412016],[-66.156171,-17.411738],[-66.156038,-17.41132],[-66.156007,-17.411225],[-66.155954,-17.411043],[-66.155973,-17.410807],[-66.155994,-17.410651],[-66.156066,-17.410112],[-66.156204,-17.409276],[-66.156325,-17.408398],[-66.156391,-17.407897],[-66.156403,-17.407758],[-66.156419,-17.407471],[-66.156451,-17.407307],[-66.156568,-17.406875],[-66.156628,-17.406555],[-66.156675,-17.406292],[-66.15688,-17.405149],[-66.156981,-17.404592],[-66.157069,-17.404069],[-66.157239,-17.402905],[-66.156722,-17.402821],[-66.156617,-17.402825],[-66.156654,-17.40237],[-66.156667,-17.402209],[-66.156736,-17.400878],[-66.157393,-17.400974],[-66.157589,-17.401002],[-66.157575,-17.401154],[-66.157522,-17.401575],[-66.157482,-17.402012],[-66.157432,-17.402488],[-66.157616,-17.402508]],
    },
    {
      id: 'telas-verito',
      name: 'Boutique Telas Verito',
      short: 'Telas Verito',
      description: 'Tienda de telas a pocas cuadras.',
      mode: 'walk',
      lat: -17.412257149210422,
      lng: -66.15647108191753,
      via: null,
      attraction: false,
      route: [[-66.155623,-17.414572],[-66.155958,-17.414581],[-66.156651,-17.414608],[-66.156741,-17.414597],[-66.156725,-17.414506],[-66.156719,-17.414257],[-66.156641,-17.413835],[-66.156508,-17.413103],[-66.156432,-17.412667],[-66.156382,-17.412512],[-66.156471,-17.412257]],
    },
    {
      id: 'laguna-alalay',
      name: 'Laguna Alalay',
      short: 'Laguna Alalay',
      description: 'Llegas por la Av. 6 de Agosto.',
      mode: 'car',
      lat: -17.40599278627934,
      lng: -66.14453544602526,
      via: null,
      attraction: true,
      route: [[-66.155623,-17.414572],[-66.156741,-17.414597],[-66.156512,-17.413479],[-66.155526,-17.413301],[-66.153502,-17.412252],[-66.150773,-17.410439],[-66.149981,-17.410514],[-66.149904,-17.409757],[-66.147756,-17.408367],[-66.145113,-17.406489],[-66.144737,-17.40652],[-66.144944,-17.406218],[-66.144535,-17.405993]],
    },
    {
      id: 'cristo-concordia',
      name: 'Cristo de la Concordia',
      short: 'Cristo de la Concordia',
      description: 'Inicio de las gradas para subir a pie.',
      mode: 'car',
      lat: -17.38773159742816,
      lng: -66.14025146990943,
      via: null,
      attraction: true,
      route: [[-66.155623,-17.414572],[-66.156741,-17.414597],[-66.156512,-17.413479],[-66.155526,-17.413301],[-66.153502,-17.412252],[-66.150773,-17.410439],[-66.149981,-17.410514],[-66.149904,-17.409757],[-66.145045,-17.406435],[-66.145791,-17.404564],[-66.147062,-17.402652],[-66.14713,-17.40213],[-66.146637,-17.4015],[-66.139765,-17.400143],[-66.135929,-17.399232],[-66.135643,-17.398924],[-66.135746,-17.39723],[-66.136992,-17.392658],[-66.137532,-17.391938],[-66.139594,-17.390604],[-66.140844,-17.387791],[-66.140251,-17.387732]],
    },
  ],
};
