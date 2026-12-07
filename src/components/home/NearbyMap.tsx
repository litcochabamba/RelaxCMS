import { useCallback, useEffect, useMemo, useRef, type KeyboardEvent } from 'react';
import { useReducedMotion } from 'framer-motion';
import {
  directionsUrl,
  formatDistance,
  routeLength,
  travelLabel,
  type LngLat,
  type NearbyConfig,
} from '../../utils/nearbyPlaces';

/**
 * «Cerca de todo»: pestañas con los lugares y un mapa propio (SVG) que dibuja
 * la ruta guardada desde el hostal. No usa mapas de terceros: el fondo es el
 * color del tema, con una cuadrícula de 250 m y las demás rutas en tenue.
 */

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Projected {
  path: string;
  points: Array<[number, number]>;
  end: [number, number];
  distance: number;
}

const METERS_PER_DEGREE = 111320;
const SCALE_STEPS = [50, 100, 200, 250, 500, 1000, 2000, 5000, 10000];

export const NEARBY_TAB_ID = (index: number) => `cerca-tab-${index}`;
const PANEL_ID = 'cerca-mapa';

function useProjection(config: NearbyConfig) {
  return useMemo(() => {
    const { lat, lng } = config.origin;
    const cos = Math.cos((lat * Math.PI) / 180);
    const project = ([x, y]: LngLat): [number, number] => [
      (x - lng) * METERS_PER_DEGREE * cos,
      -(y - lat) * METERS_PER_DEGREE,
    ];
    const places: Projected[] = config.places.map((place) => {
      const end = project([place.lng, place.lat]);
      const points = place.route.length >= 2 ? place.route.map(project) : [[0, 0] as [number, number], end];
      return {
        points,
        end,
        path: `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`,
        distance: place.route.length >= 2 ? routeLength(place.route) : 0,
      };
    });
    return places;
  }, [config]);
}

interface NearbyTabsProps {
  config: NearbyConfig;
  selected: number;
  onSelect: (index: number) => void;
}

export function NearbyTabs({ config, selected, onSelect }: NearbyTabsProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const distances = useMemo(() => config.places.map((place) => routeLength(place.route)), [config]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const count = config.places.length;
    let next = selected;
    if (event.key === 'ArrowRight') next = (selected + 1) % count;
    else if (event.key === 'ArrowLeft') next = (selected - 1 + count) % count;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = count - 1;
    else return;
    event.preventDefault();
    onSelect(next);
    listRef.current?.querySelector<HTMLButtonElement>(`#${NEARBY_TAB_ID(next)}`)?.focus();
  };

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label="Lugares cerca del hostal"
      onKeyDown={onKeyDown}
      className="flex gap-2 overflow-x-auto [scrollbar-width:none]"
    >
      {config.places.map((place, index) => {
        const active = index === selected;
        return (
          <button
            key={place.id}
            id={NEARBY_TAB_ID(index)}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={PANEL_ID}
            tabIndex={active ? 0 : -1}
            onClick={() => onSelect(index)}
            className={`min-w-[150px] flex-1 rounded-2xl px-4 py-3 text-left transition-colors duration-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${
              active ? '' : 'hover:bg-gray-900/5'
            }`}
            style={active ? { backgroundColor: 'var(--brand-secondary)' } : undefined}
          >
            <span className={`block text-body ${active ? 'text-white' : 'text-gray-900 opacity-70'}`}>{place.short}</span>
            <span className={`block text-label ${active ? 'text-white/70' : 'text-gray-500'}`}>
              {distances[index] > 0
                ? `${travelLabel(distances[index], place.mode)} · ${formatDistance(distances[index])}`
                : 'Ruta pendiente'}
            </span>
          </button>
        );
      })}
    </div>
  );
}

interface NearbyMapProps {
  config: NearbyConfig;
  selected: number;
  onSelect: (index: number) => void;
  hotelName: string;
  onShowAttractions: () => void;
  className?: string;
}

export default function NearbyMap({
  config,
  selected,
  onSelect,
  hotelName,
  onShowAttractions,
  className = '',
}: NearbyMapProps) {
  const reduce = useReducedMotion();
  const projected = useProjection(config);
  const mapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const routeRef = useRef<SVGPathElement>(null);
  const haloRef = useRef<SVGPathElement>(null);
  const marksRef = useRef<HTMLDivElement>(null);
  const infoRef = useRef<HTMLDivElement>(null);
  const scaleRef = useRef<HTMLSpanElement>(null);
  const scaleTextRef = useRef<HTMLSpanElement>(null);
  const box = useRef<Box | null>(null);
  const frame = useRef(0);

  const place = config.places[selected];
  const current = projected[selected];

  /** Encuadre que muestra la ruta entera por encima de la tarjeta de abajo. */
  const fit = useCallback((): Box | null => {
    const map = mapRef.current;
    if (!map || !map.clientWidth || !map.clientHeight) return null;
    const points: Array<[number, number]> = [[0, 0], ...(current ? current.points : [])];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of points) {
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    const span = Math.max(x1 - x0, y1 - y0, 300);
    const pad = span * 0.18;
    x0 -= pad; x1 += pad; y0 -= pad * 1.6; y1 += pad;
    if (x1 - x0 < 300) { const c = (x0 + x1) / 2; x0 = c - 150; x1 = c + 150; }
    if (y1 - y0 < 300) { const c = (y0 + y1) / 2; y0 = c - 150; y1 = c + 150; }
    const infoHeight = infoRef.current?.offsetHeight ?? 0;
    const usable = Math.max(0.45, (map.clientHeight - infoHeight - 28) / map.clientHeight);
    let w = x1 - x0;
    let h = (y1 - y0) / usable;
    const ratio = map.clientWidth / map.clientHeight;
    if (w / h < ratio) w = h * ratio;
    else h = w / ratio;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    return { x: cx - w / 2, y: cy - (h * usable) / 2, w, h };
  }, [current]);

  const paint = useCallback(() => {
    const map = mapRef.current;
    const svg = svgRef.current;
    const view = box.current;
    if (!map || !svg || !view) return;
    svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);
    const unit = view.w / map.clientWidth;
    routeRef.current?.setAttribute('stroke-width', String(5 * unit));
    haloRef.current?.setAttribute('stroke-width', String(11 * unit));

    // Marcadores en HTML, ubicados con la misma transformación que el SVG.
    const ctm = svg.getScreenCTM();
    const rect = map.getBoundingClientRect();
    if (ctm && marksRef.current) {
      const point = svg.createSVGPoint();
      marksRef.current.querySelectorAll<HTMLElement>('[data-mark]').forEach((mark) => {
        const index = Number(mark.dataset.mark);
        const [x, y] = index < 0 ? [0, 0] : projected[index]?.end ?? [0, 0];
        point.x = x;
        point.y = y;
        const screen = point.matrixTransform(ctm);
        mark.style.left = `${screen.x - rect.left}px`;
        mark.style.top = `${screen.y - rect.top}px`;
      });
    }

    // Escala: un largo «redondo» de unos 90 px.
    const step = SCALE_STEPS.find((value) => value >= 90 * unit * 0.7) ?? SCALE_STEPS[SCALE_STEPS.length - 1];
    if (scaleRef.current) scaleRef.current.style.width = `${step / unit}px`;
    if (scaleTextRef.current) scaleTextRef.current.textContent = step >= 1000 ? `${step / 1000} km` : `${step} m`;
  }, [projected]);

  const flyTo = useCallback(
    (target: Box | null, instant = false) => {
      cancelAnimationFrame(frame.current);
      if (!target) return;
      const from = box.current;
      if (!from || instant || reduce) {
        box.current = target;
        paint();
        return;
      }
      const start = performance.now();
      const duration = 900;
      const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
      const step = (now: number) => {
        const k = ease(Math.min(1, (now - start) / duration));
        box.current = {
          x: from.x + (target.x - from.x) * k,
          y: from.y + (target.y - from.y) * k,
          w: from.w * Math.pow(target.w / from.w, k),
          h: from.h * Math.pow(target.h / from.h, k),
        };
        paint();
        if (k < 1) frame.current = requestAnimationFrame(step);
      };
      frame.current = requestAnimationFrame(step);
    },
    [paint, reduce]
  );

  // Al elegir un lugar: se dibuja su ruta y el mapa la encuadra.
  useEffect(() => {
    const route = routeRef.current;
    if (route && current) {
      const length = route.getTotalLength();
      route.style.transition = 'none';
      route.style.strokeDasharray = String(length);
      route.style.strokeDashoffset = reduce ? '0' : String(length);
      route.getBoundingClientRect();
      if (!reduce) {
        route.style.transition = 'stroke-dashoffset 1.2s cubic-bezier(.4,0,.2,1) .25s';
        route.style.strokeDashoffset = '0';
      }
    }
    flyTo(fit());
  }, [current, fit, flyTo, reduce]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const observer = new ResizeObserver(() => flyTo(fit(), true));
    observer.observe(map);
    return () => observer.disconnect();
  }, [fit, flyTo]);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const distance = current?.distance ?? 0;

  return (
    <div
      ref={mapRef}
      id={PANEL_ID}
      role="tabpanel"
      aria-labelledby={config.places.length > 0 ? NEARBY_TAB_ID(selected) : undefined}
      aria-label={config.places.length > 0 ? undefined : `Ubicación de ${hotelName}`}
      className={`relative overflow-hidden rounded-3xl ${className}`}
      style={{ backgroundColor: 'var(--brand-secondary)' }}
    >
      <svg ref={svgRef} className="absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        <defs>
          <pattern id="cerca-grid" patternUnits="userSpaceOnUse" width="250" height="250">
            <path d="M250 0H0V250" fill="none" stroke="rgba(255,255,255,.07)" vectorEffect="non-scaling-stroke" />
          </pattern>
        </defs>
        <rect x="-60000" y="-60000" width="120000" height="120000" fill="url(#cerca-grid)" />
        <g fill="none" stroke="rgba(255,255,255,.16)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          {projected.map((item, index) =>
            index === selected ? null : <path key={config.places[index].id} d={item.path} vectorEffect="non-scaling-stroke" />
          )}
        </g>
        {current && (
          <>
            <path ref={haloRef} d={current.path} fill="none" stroke="rgba(0,0,0,.25)" strokeLinecap="round" strokeLinejoin="round" />
            <path ref={routeRef} d={current.path} fill="none" stroke="var(--brand-accent)" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}
      </svg>

      <div ref={marksRef} className="pointer-events-none absolute inset-0">
        <div data-mark="-1" className="absolute -translate-x-1/2 -translate-y-1/2">
          <span
            className="block h-[18px] w-[18px] rounded-full"
            style={{ backgroundColor: 'var(--brand-accent)', boxShadow: '0 0 0 8px rgba(212,175,55,.22)' }}
          />
          <span className="absolute left-1/2 top-[calc(100%+8px)] -translate-x-1/2 whitespace-nowrap text-body text-white">
            {hotelName}
          </span>
        </div>
        {config.places.map((item, index) => {
          const active = index === selected;
          return (
            <button
              key={item.id}
              type="button"
              data-mark={index}
              onClick={() => onSelect(index)}
              aria-label={item.name}
              tabIndex={-1}
              className="group pointer-events-auto absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center"
            >
              <span
                className={`block h-3 w-3 rounded-full transition-transform ${active ? 'scale-125' : 'opacity-75'}`}
                style={{
                  backgroundColor: active ? 'var(--brand-accent)' : '#fff',
                  boxShadow: active ? '0 0 0 6px rgba(212,175,55,.25)' : '0 0 0 4px rgba(255,255,255,.12)',
                }}
              />
              <span
                className={`pointer-events-none absolute bottom-[calc(100%+6px)] whitespace-nowrap rounded-full bg-white/95 px-2.5 py-0.5 text-label text-gray-900 transition-opacity ${
                  active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                }`}
              >
                {item.short}
              </span>
            </button>
          );
        })}
      </div>

      <div className="absolute left-4 top-4 grid gap-1 text-white/80" aria-hidden="true">
        <span ref={scaleTextRef} className="text-label" />
        <span ref={scaleRef} className="block h-1.5 border-x-[1.5px] border-b-[1.5px] border-white/70" />
      </div>
      <div className="absolute right-4 top-3.5 flex flex-col items-center gap-1 text-white/70" aria-hidden="true">
        <span className="text-label leading-none">N</span>
        <svg width="12" height="16" viewBox="0 0 12 16"><path d="M6 0 12 16 6 12 0 16Z" fill="currentColor" /></svg>
      </div>

      <div
        ref={infoRef}
        aria-live="polite"
        className="absolute inset-x-3.5 bottom-3.5 grid gap-x-4 gap-y-1 rounded-2xl bg-white/95 px-4 py-3.5 text-gray-900 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
      >
        {place ? (
          <>
            <p className="text-body text-gray-900">{place.name}</p>
            <div className="flex gap-4 sm:row-span-2 sm:flex-col sm:items-end sm:gap-1.5">
              <a
                href={directionsUrl(config.origin, place)}
                target="_blank"
                rel="noopener noreferrer"
                className="text-label underline underline-offset-4"
              >
                Cómo llegar ↗
              </a>
              {place.attraction && (
                <a
                  href="#atractivos"
                  onClick={(event) => {
                    event.preventDefault();
                    onShowAttractions();
                  }}
                  className="text-label underline underline-offset-4"
                >
                  Ver en atractivos ↓
                </a>
              )}
            </div>
            <p className="text-label text-gray-500">
              {[distance > 0 ? `${formatDistance(distance)} · ${travelLabel(distance, place.mode)}` : '', place.description]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </>
        ) : (
          <>
            <p className="text-body text-gray-900">{hotelName}</p>
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${config.origin.lat},${config.origin.lng}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-label underline underline-offset-4 sm:row-span-2"
            >
              Ver en Google Maps ↗
            </a>
          </>
        )}
      </div>
    </div>
  );
}
