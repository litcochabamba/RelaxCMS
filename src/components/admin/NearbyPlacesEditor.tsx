import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Loader2, MapPin, Plus, Route, Trash2 } from 'lucide-react';
import { useUpsertHotelConfig } from '../../hooks/useQueries';
import { computeNearbyRoute } from '../../api/client';
import {
  DEFAULT_NEARBY,
  NEARBY_MAX_PLACES,
  NEARBY_PLACES_KEY,
  formatCoordinatePair,
  formatDistance,
  parseCoordinatePair,
  parseNearbyConfig,
  routeLength,
  serializeNearbyConfig,
  travelLabel,
  type LatLng,
  type LngLat,
  type NearbyConfig,
  type NearbyMode,
  type NearbyPlace,
} from '../../utils/nearbyPlaces';

/**
 * Editor de «Cerca de todo» (sección Información). Cada lugar guarda su
 * coordenada y la ruta por calle desde el hostal. La ruta se pide al
 * servidor (OSRM, sobre OpenStreetMap) con «Calcular ruta» o, si quedó
 * pendiente, al guardar la sección; el sitio solo dibuja lo guardado.
 */

export interface NearbyPlacesEditorHandle {
  save: () => Promise<void>;
}

interface NearbyPlacesEditorProps {
  hotelId: string;
  value?: string;
}

interface PlaceDraft {
  key: string;
  id: string;
  name: string;
  short: string;
  description: string;
  mode: NearbyMode;
  coord: string;
  via: string;
  attraction: boolean;
  route: LngLat[];
  /** Datos con los que se calculó la ruta; si cambian, la ruta queda pendiente. */
  routeFor: string;
  busy: boolean;
  error: string;
}

const inputClass =
  'w-full px-3 py-2 border border-gray-200 rounded-lg text-label focus:outline-none focus:ring-2 focus:ring-gray-900/10';

function slug(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
}

function signature(origin: string, draft: Pick<PlaceDraft, 'coord' | 'via' | 'mode'>): string {
  const point = (text: string) => formatCoordinatePair(parseCoordinatePair(text));
  return [point(origin), point(draft.coord), point(draft.via), draft.mode].join('|');
}

function toDrafts(config: NearbyConfig): { origin: string; places: PlaceDraft[] } {
  const origin = formatCoordinatePair(config.origin);
  return {
    origin,
    places: config.places.map((place) => {
      const draft = {
        key: place.id,
        id: place.id,
        name: place.name,
        short: place.short === place.name ? '' : place.short,
        description: place.description,
        mode: place.mode,
        coord: formatCoordinatePair(place),
        via: formatCoordinatePair(place.via),
        attraction: place.attraction,
        route: place.route,
        routeFor: '',
        busy: false,
        error: '',
      };
      draft.routeFor = place.route.length >= 2 ? signature(origin, draft) : '';
      return draft;
    }),
  };
}

/** Vista previa de la ruta: sirve para notar desvíos raros antes de guardar. */
function RoutePreview({ route }: { route: LngLat[] }) {
  const path = useMemo(() => {
    if (route.length < 2) return null;
    const cos = Math.cos((route[0][1] * Math.PI) / 180);
    const points = route.map(([lng, lat]) => [lng * cos, -lat] as const);
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys);
    const size = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0) || 1;
    const scale = 100 / size;
    const d = points.map(([x, y]) => `${((x - x0) * scale).toFixed(1)} ${((y - y0) * scale).toFixed(1)}`);
    return { d: `M${d.join('L')}`, start: d[0], end: d[d.length - 1] };
  }, [route]);
  if (!path) return null;
  const [sx, sy] = path.start.split(' ');
  const [ex, ey] = path.end.split(' ');
  return (
    <svg viewBox="-8 -8 116 116" className="h-24 w-24 shrink-0 rounded-lg" style={{ backgroundColor: 'var(--brand-secondary)' }} aria-hidden="true">
      <path d={path.d} fill="none" stroke="var(--brand-accent)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={sx} cy={sy} r="5" fill="var(--brand-accent)" />
      <circle cx={ex} cy={ey} r="4" fill="#fff" />
    </svg>
  );
}

const NearbyPlacesEditor = forwardRef<NearbyPlacesEditorHandle, NearbyPlacesEditorProps>(
  function NearbyPlacesEditor({ hotelId, value }, ref) {
    const upsertConfig = useUpsertHotelConfig();
    const initial = useMemo(() => toDrafts(parseNearbyConfig(value) || DEFAULT_NEARBY), [value]);
    const [origin, setOrigin] = useState(initial.origin);
    const [places, setPlaces] = useState<PlaceDraft[]>(initial.places);
    const dirty = useRef(false);

    // Si llega otra versión guardada y no hay cambios sin guardar, se recarga.
    useEffect(() => {
      if (dirty.current) return;
      setOrigin(initial.origin);
      setPlaces(initial.places);
    }, [initial]);

    const originPoint = parseCoordinatePair(origin);

    const patch = (key: string, changes: Partial<PlaceDraft>) => {
      dirty.current = true;
      setPlaces((current) => current.map((place) => (place.key === key ? { ...place, ...changes } : place)));
    };

    const move = (index: number, offset: number) => {
      const target = index + offset;
      if (target < 0 || target >= places.length) return;
      dirty.current = true;
      setPlaces((current) => {
        const copy = current.slice();
        [copy[index], copy[target]] = [copy[target], copy[index]];
        return copy;
      });
    };

    const addPlace = () => {
      dirty.current = true;
      const key = `nuevo-${Date.now()}`;
      setPlaces((current) => [
        ...current,
        {
          key, id: '', name: '', short: '', description: '', mode: 'car', coord: '', via: '',
          attraction: false, route: [], routeFor: '', busy: false, error: '',
        },
      ]);
    };

    const removePlace = (key: string) => {
      dirty.current = true;
      setPlaces((current) => current.filter((place) => place.key !== key));
    };

    /** Pide la ruta al servidor. Devuelve la ruta o lanza un error legible. */
    const fetchRoute = async (draft: PlaceDraft): Promise<LngLat[]> => {
      const from = parseCoordinatePair(origin);
      const to = parseCoordinatePair(draft.coord);
      const via: LatLng | null = draft.via.trim() ? parseCoordinatePair(draft.via) : null;
      const label = draft.name.trim() || 'un lugar';
      if (!from) throw new Error('La ubicación del hostal no es válida (lat, lng).');
      if (!to) throw new Error(`La coordenada de «${label}» no es válida (lat, lng).`);
      if (draft.via.trim() && !via) throw new Error(`El punto de paso de «${label}» no es válido (lat, lng).`);
      const { route, error } = await computeNearbyRoute({ from, to, via, mode: draft.mode });
      if (!route) throw new Error(`«${label}»: ${error || 'no se pudo calcular la ruta'}`);
      return route;
    };

    const calculate = async (draft: PlaceDraft) => {
      patch(draft.key, { busy: true, error: '' });
      try {
        const route = await fetchRoute(draft);
        patch(draft.key, { busy: false, route, routeFor: signature(origin, draft) });
      } catch (error) {
        patch(draft.key, { busy: false, error: error instanceof Error ? error.message : 'Error al calcular' });
      }
    };

    useImperativeHandle(ref, () => ({
      save: async () => {
        if (!hotelId) return;
        const from = parseCoordinatePair(origin);
        if (!from) throw new Error('La ubicación del hostal no es válida. Usa el formato lat, lng.');

        const cleaned: NearbyPlace[] = [];
        const used = new Set<string>();
        for (const draft of places) {
          const name = draft.name.trim();
          if (!name) throw new Error('Hay un lugar de «Cerca de todo» sin nombre.');
          const point = parseCoordinatePair(draft.coord);
          if (!point) throw new Error(`La coordenada de «${name}» no es válida. Usa el formato lat, lng.`);
          const via = draft.via.trim() ? parseCoordinatePair(draft.via) : null;
          if (draft.via.trim() && !via) throw new Error(`El punto de paso de «${name}» no es válido.`);

          // Rutas pendientes: se calculan ahora, una por una.
          let route = draft.route;
          const current = signature(origin, draft);
          if (draft.routeFor !== current || route.length < 2) {
            route = await fetchRoute(draft);
            patch(draft.key, { route, routeFor: current, error: '' });
          }

          let id = draft.id || slug(name) || `lugar-${cleaned.length + 1}`;
          while (used.has(id)) id = `${id}-${cleaned.length + 1}`;
          used.add(id);
          cleaned.push({
            id,
            name,
            short: draft.short.trim() || name,
            description: draft.description.trim(),
            mode: draft.mode,
            lat: point.lat,
            lng: point.lng,
            via,
            attraction: draft.attraction,
            route,
          });
        }

        await upsertConfig.mutateAsync({
          hotelId,
          key: NEARBY_PLACES_KEY,
          value: serializeNearbyConfig({ origin: from, places: cleaned }),
          group: 'sections',
        });
        dirty.current = false;
      },
    }));

    return (
      <div className="space-y-3">
        <div className="flex items-baseline justify-between">
          <p className="text-label font-medium text-gray-500 uppercase tracking-wider">Cerca de todo</p>
          <span className="text-label text-gray-400">{places.length} de {NEARBY_MAX_PLACES} lugares</span>
        </div>
        <p className="text-label text-gray-400 -mt-1">
          Lugares del mapa de la sección, con la ruta por calle desde el hostal. Copia las coordenadas
          desde Google Maps (clic derecho sobre el lugar) con el formato «lat, lng». La ruta se calcula
          con OpenStreetMap; si da una vuelta rara, agrega un punto de paso por la calle que prefieras.
        </p>

        <div>
          <label className="block text-label font-medium text-gray-700 mb-1">Ubicación del hostal</label>
          <input
            type="text"
            value={origin}
            onChange={(event) => {
              dirty.current = true;
              setOrigin(event.target.value);
            }}
            className={inputClass}
            placeholder="-17.4145, -66.1556"
          />
          {!originPoint && <p className="text-label text-amber-600 mt-1">Formato esperado: lat, lng</p>}
        </div>

        {places.map((draft, index) => {
          const point = parseCoordinatePair(draft.coord);
          const viaInvalid = draft.via.trim() !== '' && !parseCoordinatePair(draft.via);
          const fresh = draft.route.length >= 2 && draft.routeFor === signature(origin, draft);
          const distance = fresh ? routeLength(draft.route) : 0;

          return (
            <div key={draft.key} className="border border-gray-100 rounded-xl p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-label font-medium text-gray-900 truncate">
                  {draft.name.trim() || `Lugar ${index + 1}`}
                </p>
                <div className="flex gap-1">
                  <button type="button" onClick={() => move(index, -1)} disabled={index === 0} title="Subir"
                    className="w-7 h-7 rounded-lg bg-gray-50 flex items-center justify-center text-gray-500 hover:bg-gray-100 disabled:opacity-30">
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => move(index, 1)} disabled={index === places.length - 1} title="Bajar"
                    className="w-7 h-7 rounded-lg bg-gray-50 flex items-center justify-center text-gray-500 hover:bg-gray-100 disabled:opacity-30">
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => removePlace(draft.key)} title="Eliminar lugar"
                    className="w-7 h-7 rounded-lg bg-gray-50 flex items-center justify-center text-red-400 hover:bg-red-50 hover:text-red-600">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="col-span-2">
                  <label className="block text-label text-gray-500 mb-1">Nombre</label>
                  <input type="text" value={draft.name} maxLength={80} className={inputClass}
                    onChange={(event) => patch(draft.key, { name: event.target.value })}
                    placeholder="Terminal de Buses Cochabamba" />
                </div>
                <div>
                  <label className="block text-label text-gray-500 mb-1">Nombre en la pestaña</label>
                  <input type="text" value={draft.short} maxLength={40} className={inputClass}
                    onChange={(event) => patch(draft.key, { short: event.target.value })}
                    placeholder="Igual al nombre" />
                </div>
                <div>
                  <label className="block text-label text-gray-500 mb-1">Cómo se llega</label>
                  <div className="grid grid-cols-2 gap-1 rounded-lg bg-gray-100 p-0.5">
                    {(['car', 'walk'] as const).map((mode) => (
                      <button key={mode} type="button" onClick={() => patch(draft.key, { mode })}
                        className={`px-1 py-1.5 rounded-md text-label font-medium transition-colors ${
                          draft.mode === mode ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                        }`}>
                        {mode === 'car' ? 'En auto' : 'A pie'}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="col-span-2">
                  <label className="block text-label text-gray-500 mb-1">Descripción corta</label>
                  <input type="text" value={draft.description} maxLength={160} className={inputClass}
                    onChange={(event) => patch(draft.key, { description: event.target.value })}
                    placeholder="Salidas a todo el país." />
                </div>
                <div>
                  <label className="block text-label text-gray-500 mb-1">Coordenada</label>
                  <input type="text" value={draft.coord} className={inputClass}
                    onChange={(event) => patch(draft.key, { coord: event.target.value })}
                    placeholder="lat, lng" />
                  {draft.coord.trim() !== '' && !point && (
                    <p className="text-label text-amber-600 mt-1">Formato esperado: lat, lng</p>
                  )}
                </div>
                <div>
                  <label className="block text-label text-gray-500 mb-1">Pasar por (opcional)</label>
                  <input type="text" value={draft.via} className={inputClass}
                    onChange={(event) => patch(draft.key, { via: event.target.value })}
                    placeholder="lat, lng" />
                  {viaInvalid && <p className="text-label text-amber-600 mt-1">Formato esperado: lat, lng</p>}
                </div>
                <label className="col-span-2 flex items-center gap-2 text-label text-gray-700">
                  <input type="checkbox" checked={draft.attraction}
                    onChange={(event) => patch(draft.key, { attraction: event.target.checked })} />
                  Es un atractivo turístico (la tarjeta enlaza a Atractivos turísticos)
                </label>
              </div>

              <div className="flex items-center gap-3">
                {fresh && <RoutePreview route={draft.route} />}
                <div className="min-w-0 flex-1 space-y-2">
                  <p className={`text-label ${draft.error ? 'text-red-600' : fresh ? 'text-green-600' : 'text-gray-400'}`}>
                    {draft.error
                      ? draft.error
                      : fresh
                        ? `Ruta lista: ${formatDistance(distance)} · ${travelLabel(distance, draft.mode)}`
                        : 'Ruta pendiente: se calcula al guardar o con el botón.'}
                  </p>
                  <button type="button" onClick={() => calculate(draft)} disabled={draft.busy || !point || !originPoint || viaInvalid}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gray-100 text-label font-medium text-gray-700 hover:bg-gray-200 disabled:opacity-50">
                    {draft.busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Route className="w-3.5 h-3.5" />}
                    {fresh ? 'Volver a calcular' : 'Calcular ruta'}
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {places.length < NEARBY_MAX_PLACES ? (
          <button type="button" onClick={addPlace}
            className="w-full flex items-center justify-center gap-2 p-3 border-2 border-dashed border-gray-200 rounded-xl text-gray-500 hover:border-gray-900 hover:text-gray-900 transition-all">
            <Plus className="w-4 h-4" />
            <span className="text-label font-medium">Agregar lugar</span>
          </button>
        ) : (
          <p className="flex items-center gap-1.5 text-label text-gray-400">
            <MapPin className="w-3.5 h-3.5" /> Llegaste al máximo de {NEARBY_MAX_PLACES} lugares.
          </p>
        )}
      </div>
    );
  }
);

export default NearbyPlacesEditor;
