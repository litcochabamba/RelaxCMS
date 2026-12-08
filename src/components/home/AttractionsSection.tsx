import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { MapPin } from 'lucide-react';
import { useAttractionsWithImages, useHotelConfig, useHotels } from '../../hooks/useQueries';
import {
  parseFolderOverrides,
  resolveAttractionMedia,
  useAttractionsMedia,
  type AttractionMediaFile,
} from '../../hooks/useAttractionsMedia';
import Media from '../common/Media';
import {
  DEFAULT_NEARBY,
  NEARBY_PLACES_KEY,
  formatDistance,
  haversine,
  parseNearbyConfig,
  type LatLng,
} from '../../utils/nearbyPlaces';
import type { Attraction, AttractionImage, Hotel } from '../../types';

const DEMO_MEDIA = 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=1920&q=80';

interface SectionAttraction extends Attraction {
  media: AttractionMediaFile[];
}

interface AttractionLike extends Omit<Attraction, 'images'> {
  images?: AttractionImage[];
}

const fallbackAttractions: Array<
  Pick<Attraction, 'id' | 'title' | 'description' | 'location' | 'latitude' | 'longitude'> & {
    media: AttractionMediaFile[];
  }
> = [
  {
    id: '1',
    title: 'Cristo de la Concordia',
    description:
      'El Cristo de la Concordia es una estatua de Jesús ubicada en el cerro San Pedro, en la ciudad de Cochabamba, Bolivia. Con 34,20 metros de altura, es una de las estatuas de Jesús más grandes del mundo.',
    location: 'Cerro San Pedro, Cochabamba',
    latitude: -17.3843,
    longitude: -66.135,
    media: [{ name: 'cristo.jpg', url: DEMO_MEDIA, type: 'image' }],
  },
  {
    id: '2',
    title: 'Laguna Alalay',
    description:
      'La Laguna Alalay es un cuerpo de agua natural ubicado en el centro de Cochabamba. Es un espacio ideal para paseos, deportes y observación de aves.',
    location: 'Centro de Cochabamba',
    latitude: -17.4081,
    longitude: -66.139,
    media: [{ name: 'alalay.jpg', url: DEMO_MEDIA, type: 'image' }],
  },
];

function getConfigValue(configs: Array<{ key: string; value: string }>, key: string, fallback: string): string {
  const item = configs.find((config) => config.key === key);
  return item?.value || fallback;
}

/** Segundos que cada atractivo queda destacado (se ajusta por atractivo en el CMS). */
const DEFAULT_ROTATION_SECONDS = 10;
const MIN_ROTATION_SECONDS = 3;
const MAX_ROTATION_SECONDS = 30;

function clampRotation(value?: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_ROTATION_SECONDS;
  return Math.min(MAX_ROTATION_SECONDS, Math.max(MIN_ROTATION_SECONDS, Math.round(value)));
}

function parseDurations(value?: string | null): Record<string, number> {
  if (!value) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>)
        .map(([id, seconds]) => [id, Number(seconds)] as const)
        .filter(([, seconds]) => Number.isFinite(seconds) && seconds > 0)
    );
  } catch {
    return {};
  }
}

/*
 * Mosaico de rombos (diseño «Turismo · Mosaico»). Las posiciones están en un
 * lienzo de 1440 × 680 px: una red con el mismo espacio entre todos los rombos;
 * dos grandes (ocupan el lugar de cuatro chicos) y siete chicos. En pantallas
 * anchas los de arriba y abajo se salen de la sección sin recortarse; los del
 * borde derecho se cortan con la ventana. Si hay más o menos atractivos que rombos, se turnan.
 */
const CANVAS_W = 1440;
const CANVAS_H = 680;
const SMALL = 185;
const SLOTS: Array<[x: number, y: number, size: number]> = [
  [972, 300, SMALL],
  [1128, 456, SMALL],
  [1284, 612, SMALL],
  [1284, 300, SMALL],
  [1128, 144, SMALL],
  [1284, -12, SMALL],
  [816, 144, SMALL],
  [1440, 144, SMALL],
  [1440, 456, SMALL],
  [972, -12, SMALL],
];
/** Qué atractivo muestra cada rombo del mosaico y cuál de ellos es el destacado. */
interface Layout {
  assign: number[];
  featPos: number;
}
/** Reparto inicial: atractivos consecutivos desde `start`, con el destacado en el primer rombo. */
const layoutFor = (start: number, n: number): Layout => ({
  assign: Array.from({ length: SLOTS.length }, (_, i) => (n ? (start + i) % n : 0)),
  featPos: 0,
});
const shuffled = (values: number[]) => {
  const out = [...values];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};
/** Desde este ancho el texto va a la izquierda del mosaico; antes, debajo. */
const WIDE_FROM = 1280;

function coordsOf(item: Pick<Attraction, 'latitude' | 'longitude'>): LatLng | null {
  if (item.latitude === null || item.longitude === null) return null;
  const lat = Number(item.latitude);
  const lng = Number(item.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

function directionsUrl(origin: LatLng, item: SectionAttraction): string {
  const to = coordsOf(item);
  const destination = to ? `${to.lat},${to.lng}` : item.location || item.title;
  const params = new URLSearchParams({ api: '1', origin: `${origin.lat},${origin.lng}`, destination });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

/** Foto que representa al atractivo en su rombo: la primera imagen o, si solo hay video, el video. */
function coverOf(item: SectionAttraction): string {
  return (item.media.find((file) => file.type === 'image') || item.media[0])?.url || DEMO_MEDIA;
}

/*
 * Móvil y tablet (menos de WIDE_FROM): un rombo grande partido en cuatro
 * rombos simétricos que muestran, entre todos, la misma foto; debajo, la fila
 * de rombos chicos para elegir (cada uno con su botón «Ir» al mapa) y el
 * nombre, la ubicación y la descripción del atractivo elegido.
 */
const SPLIT = 256; // lado del rombo grande antes de girarlo
const SPLIT_GAP = 14;
const SPLIT_CELL = (SPLIT - SPLIT_GAP) / 2;
/** La foto de cada pieza se dibuja del tamaño de todo el rombo (su diagonal) y centrada en él. */
const SPLIT_PIC = Math.ceil(SPLIT * Math.SQRT2) + 4;
const SPLIT_CELLS: Array<[col: number, row: number]> = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
];

interface MobileAttractionsProps {
  title: string;
  attractions: SectionAttraction[];
  current?: SectionAttraction;
  cur: number;
  background: string;
  meta: string;
  origin: LatLng;
  reduce: boolean;
  onPick: (index: number) => void;
}

function MobileAttractions({ title, attractions, current, cur, background, meta, origin, reduce, onPick }: MobileAttractionsProps) {
  const cover = current ? coverOf(current) : DEMO_MEDIA;
  const fade = {
    initial: { opacity: 0 },
    animate: { opacity: 1 },
    exit: { opacity: 0 },
    transition: { duration: reduce ? 0 : 0.7 },
  };

  return (
    <>
      <div className="relative pb-4 pt-10" style={{ backgroundColor: 'rgb(var(--gray-900))' }}>
        {/* Fondo: la foto (o el video) del atractivo, apenas difuminada (agrandada un poco para
            que el borde borroso no se vea); solo un poco de sombra arriba y abajo */}
        <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
          <AnimatePresence mode="sync">
            <motion.div key={background} {...fade} className="absolute inset-0 scale-105 blur-[3px]">
              <Media src={background} alt="" />
            </motion.div>
          </AnimatePresence>
          <div
            className="absolute inset-x-0 top-0 h-40"
            style={{ background: 'linear-gradient(180deg, rgb(var(--gray-950) / .5), rgb(var(--gray-950) / 0))' }}
          />
          <div
            className="absolute inset-x-0 bottom-0 h-36"
            style={{ background: 'linear-gradient(0deg, rgb(var(--gray-950) / .45), rgb(var(--gray-950) / 0))' }}
          />
        </div>

        <h2
          id="atractivos-titulo"
          className="relative px-6 text-center font-serif text-title text-white"
          style={{ textShadow: '0 2px 12px rgba(0,0,0,.45)' }}
        >
          {title}
        </h2>

        {/* Rombo partido en cuatro */}
        <div className="relative flex h-[370px] items-center justify-center">
          <div
            role="img"
            aria-label={current?.title}
            className="relative grid grid-cols-2"
            style={{ width: SPLIT, height: SPLIT, gap: SPLIT_GAP, transform: 'rotate(45deg)' }}
          >
            {SPLIT_CELLS.map(([col, row]) => {
              const cx = SPLIT / 2 - col * (SPLIT_CELL + SPLIT_GAP);
              const cy = SPLIT / 2 - row * (SPLIT_CELL + SPLIT_GAP);
              return (
                <span
                  key={`${col}-${row}`}
                  className="relative block overflow-hidden rounded-lg bg-gray-900"
                  style={{ boxShadow: '0 14px 30px rgba(10,10,20,.4)' }}
                >
                  <AnimatePresence mode="sync">
                    <motion.img
                      key={cover}
                      src={cover}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      {...fade}
                      className="absolute max-w-none object-cover"
                      style={{
                        width: SPLIT_PIC,
                        height: SPLIT_PIC,
                        left: cx - SPLIT_PIC / 2,
                        top: cy - SPLIT_PIC / 2,
                        rotate: -45,
                      }}
                    />
                  </AnimatePresence>
                  <span
                    className="absolute inset-0 rounded-lg"
                    style={{ boxShadow: 'inset 0 0 0 3px rgb(var(--surface) / .92)' }}
                  />
                </span>
              );
            })}
          </div>
        </div>

        {/* Rombos chicos para elegir, cada uno con su botón «Ir» */}
        <div className="relative flex gap-1.5 overflow-x-auto px-4" style={{ scrollbarWidth: 'none' }} aria-label="Elegir atractivo">
          {attractions.map((item, index) => {
            const active = index === cur;
            return (
              <div key={item.id} className="relative h-[100px] w-[84px] flex-none">
                <button
                  type="button"
                  onClick={() => onPick(index)}
                  aria-label={`Ver ${item.title}`}
                  aria-current={active ? 'true' : undefined}
                  className="absolute inset-0 flex items-center justify-center focus-visible:[outline:3px_solid_var(--brand-accent)] focus-visible:-outline-offset-2"
                >
                  <span
                    className="relative block h-[52px] w-[52px] overflow-hidden rounded-md bg-gray-900 transition-transform duration-200"
                    style={{
                      transform: `rotate(45deg) scale(${active ? 1.12 : 1})`,
                      border: `3px solid ${active ? 'var(--brand-accent)' : 'rgb(var(--surface))'}`,
                      boxShadow: '0 6px 14px rgba(10,10,20,.35)',
                    }}
                  >
                    <img
                      src={coverOf(item)}
                      alt=""
                      loading="lazy"
                      className="absolute left-1/2 top-1/2 h-[142%] w-[142%] max-w-none object-cover"
                      style={{ transform: 'translate(-50%, -50%) rotate(-45deg)' }}
                    />
                  </span>
                </button>
                <a
                  href={directionsUrl(origin, item)}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Ir a ${item.title}: cómo llegar en el mapa`}
                  className="absolute left-0 top-1 z-10 inline-flex h-7 min-w-[36px] items-center justify-center rounded-full border border-white/70 bg-[var(--brand-secondary)] px-2.5 text-label leading-none text-white shadow-md transition-colors hover:bg-[var(--brand-accent)] hover:text-gray-900"
                >
                  Ir
                </a>
              </div>
            );
          })}
        </div>
      </div>

      {/* Texto del atractivo elegido */}
      <div className="px-6 pb-8 pt-6" aria-live="polite">
        <AnimatePresence mode="wait">
          {current ? (
            <motion.div
              key={current.id}
              initial={{ opacity: 0, y: reduce ? 0 : 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.35 }}
              className="flex max-w-[560px] flex-col gap-2"
            >
              <h3 className="font-serif text-subtitle text-gray-900">{current.title}</h3>
              {meta ? (
                <span className="inline-flex items-center gap-1.5 text-label text-gray-600">
                  <MapPin className="h-3.5 w-3.5 flex-none" style={{ color: 'var(--brand-primary)' }} aria-hidden="true" />
                  {meta}
                </span>
              ) : null}
              {current.description ? <p className="mt-1 text-body text-gray-600">{current.description}</p> : null}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </>
  );
}

export default function AttractionsSection() {
  const reduce = useReducedMotion();
  const sectionRef = useRef<HTMLElement | null>(null);
  const [width, setWidth] = useState(CANVAS_W);
  const [cur, setCur] = useState(0);
  const [paused, setPaused] = useState(false);
  // En móvil, al elegir un atractivo a mano se detiene el cambio automático.
  const [picked, setPicked] = useState(false);
  // Escritorio: cada rombo conserva su atractivo; solo cambia el destacado.
  const [layout, setLayout] = useState<Layout>(() => layoutFor(0, 0));
  // Cola mezclada: cada atractivo sale una vez antes de que se repita alguno.
  const queue = useRef<number[]>([]);

  const { data: hotels } = useHotels();
  const hotelId = (hotels as Hotel[] | null)?.[0]?.id || '';
  const { data: dbAttractions = [] } = useAttractionsWithImages(hotelId);
  const { data: configsData = [] } = useHotelConfig(hotelId);
  const { folders } = useAttractionsMedia();

  const configs = (Array.isArray(configsData) ? configsData : []) as Array<{ key: string; value: string }>;
  const title = getConfigValue(configs, 'attractions_title', 'Atractivos turísticos');
  const folderOverridesValue = getConfigValue(configs, 'attractions_media_folders', '');
  const folderOverrides = useMemo(() => parseFolderOverrides(folderOverridesValue), [folderOverridesValue]);
  const durationsValue = getConfigValue(configs, 'attractions_durations', '');
  const durations = useMemo(() => parseDurations(durationsValue), [durationsValue]);
  // El hostal es el mismo punto de partida que usa «Cerca de todo».
  const nearbyValue = getConfigValue(configs, NEARBY_PLACES_KEY, '');
  const origin = useMemo(() => (parseNearbyConfig(nearbyValue) || DEFAULT_NEARBY).origin, [nearbyValue]);

  const attractions: SectionAttraction[] = useMemo(() => {
    const rows = (Array.isArray(dbAttractions) ? dbAttractions : []) as AttractionLike[];
    if (rows.length === 0) {
      return fallbackAttractions.map((item) => ({
        ...item,
        hotel_id: hotelId,
        order: 0,
        active: true,
        created_at: '',
        updated_at: '',
      }));
    }
    return rows.map((row) => ({
      ...row,
      media: resolveAttractionMedia(row, folders, folderOverrides, DEMO_MEDIA),
    })) as SectionAttraction[];
  }, [dbAttractions, folders, folderOverrides, hotelId]);

  const n = attractions.length;
  const current = attractions[cur % Math.max(n, 1)];

  // Si cambia la cantidad de atractivos, el índice vuelve a entrar en rango.
  useEffect(() => {
    if (n > 0 && cur >= n) setCur(0);
  }, [cur, n]);

  useEffect(() => {
    const node = sectionRef.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const wide = width >= WIDE_FROM;

  // Al cambiar la cantidad de atractivos o pasar entre móvil y escritorio, el
  // mosaico se vuelve a repartir con el atractivo actual en el destacado.
  useEffect(() => {
    queue.current = [];
    setLayout(layoutFor(cur, n));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n, wide]);

  // Escritorio: el siguiente atractivo sale de la cola y aparece en un rombo al azar.
  const advanceDesktop = () => {
    let next = queue.current.filter((i) => i < n && i !== cur).shift();
    if (next === undefined) {
      queue.current = shuffled(Array.from({ length: n }, (_, i) => i).filter((i) => i !== cur));
      next = queue.current[0];
    }
    if (next === undefined) return;
    queue.current = queue.current.filter((i) => i !== next);
    const assign = layout.assign.map((i) => i % n);
    const others = SLOTS.map((_, i) => i).filter((i) => i !== layout.featPos);
    const target = others[Math.floor(Math.random() * others.length)];
    const seen = assign.findIndex((i) => i === next);
    if (seen >= 0) assign[seen] = assign[target];
    assign[target] = next;
    setLayout({ assign, featPos: target });
    setCur(next);
  };

  // Cambio automático: cada atractivo queda destacado su tiempo (10 s por defecto).
  const seconds = clampRotation(current ? durations[current.id] ?? DEFAULT_ROTATION_SECONDS : undefined);
  useEffect(() => {
    if (reduce || paused || (!wide && picked) || n < 2) return;
    const timer = window.setTimeout(() => {
      if (wide) advanceDesktop();
      else setCur((value) => (value + 1) % n);
    }, seconds * 1000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur, layout, n, paused, picked, reduce, seconds, wide]);

  // Tocar un rombo lo deja donde está y lo convierte en el destacado.
  const pickTile = (pos: number) => {
    const index = n ? layout.assign[pos] % n : 0;
    queue.current = queue.current.filter((i) => i !== index);
    setLayout({ ...layout, featPos: pos });
    setCur(index);
  };

  // Qué atractivo va en cada rombo.
  const tiles = SLOTS.map(([x, y, size], pos) => {
    const index = n ? layout.assign[pos] % n : 0;
    return { x, y, size, index, item: attractions[index], feat: pos === layout.featPos };
  });

  const mosaicH = CANVAS_H * Math.min(1, width / CANVAS_W);
  const scale = mosaicH / CANVAS_H;
  const background = current?.media.find((file) => file.type === 'video')?.url || (current ? coverOf(current) : DEMO_MEDIA);
  const coords = current ? coordsOf(current) : null;
  const distance = coords ? haversine([origin.lng, origin.lat], [coords.lng, coords.lat]) : null;
  const meta = current
    ? [current.location, distance !== null ? `${formatDistance(distance)} del hostal` : ''].filter(Boolean).join(' · ')
    : '';

  return (
    <section
      id="atractivos"
      ref={sectionRef}
      aria-labelledby="atractivos-titulo"
      // En pantallas anchas los rombos del borde se salen de la sección y se
      // dibujan encima de las vecinas (z-10); el fondo sí queda dentro.
      className={`relative isolate bg-white scroll-mt-20 ${wide ? 'z-10' : 'overflow-hidden'}`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      {wide ? (
        <>
          <h2 id="atractivos-titulo" className="sr-only">{title}</h2>

          {/* Fondo: la foto (o el video) del atractivo destacado, con un velo del color de la página */}
          <div className="absolute inset-0 -z-10" aria-hidden="true">
            <AnimatePresence mode="sync">
              <motion.div
                key={background}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: reduce ? 0 : 1 }}
                className="absolute inset-0"
              >
                <Media src={background} alt="" />
              </motion.div>
            </AnimatePresence>
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(90deg, rgb(var(--surface) / .85) 0%, rgb(var(--surface) / .75) 30%, rgb(var(--surface) / .15) 55%, rgb(var(--gray-900) / .10) 100%)',
              }}
            />
          </div>

          {/* Mosaico: lienzo de 1440 × 680 escalado, pegado al borde derecho */}
          <div className="absolute inset-0" style={{ height: mosaicH }}>
            <div
              className="absolute right-0 top-0"
              style={{ width: CANVAS_W, height: CANVAS_H, transform: `scale(${scale})`, transformOrigin: 'top right' }}
            >
              {tiles.map((tile, pos) =>
                tile.item ? (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => {
                      if (!tile.feat) pickTile(pos);
                    }}
                    aria-label={tile.feat ? `Destacado: ${tile.item.title}` : `Ver ${tile.item.title}`}
                    aria-current={tile.feat ? 'true' : undefined}
                    className="absolute overflow-hidden rounded-md bg-gray-900 transition-[filter] duration-300 hover:brightness-110 focus-visible:[outline:3px_solid_var(--brand-accent)] focus-visible:outline-offset-4"
                    style={{
                      left: tile.x - tile.size / 2,
                      top: tile.y - tile.size / 2,
                      width: tile.size,
                      height: tile.size,
                      transform: 'rotate(45deg)',
                      border: '3px solid rgb(var(--surface))',
                      zIndex: tile.feat ? 2 : 1,
                    }}
                  >
                    <span
                      className="absolute left-1/2 top-1/2 block"
                      style={{ width: '142%', height: '142%', transform: 'translate(-50%, -50%) rotate(-45deg)' }}
                    >
                      <AnimatePresence mode="sync">
                        <motion.span
                          key={coverOf(tile.item)}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: reduce ? 0 : 0.7, delay: reduce ? 0 : pos * 0.04 }}
                          className="absolute inset-0 block"
                        >
                          <Media src={coverOf(tile.item)} alt="" />
                        </motion.span>
                      </AnimatePresence>
                    </span>
                    {tile.feat ? (
                      <>
                        <span className="absolute inset-0 rounded-[4px] border-4 border-[var(--brand-accent)]" />
                      </>
                    ) : null}
                  </button>
                ) : null
              )}
            </div>
          </div>

          {/* Texto del atractivo destacado */}
          <div className="pointer-events-none relative container-wide flex items-center" style={{ height: mosaicH }}>
            <AnimatePresence mode="wait">
              {current ? (
                <motion.div
                  key={current.id}
                  initial={{ opacity: 0, y: reduce ? 0 : 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: reduce ? 0 : 0.35 }}
                  className="pointer-events-auto flex max-w-[460px] flex-col gap-3.5"
                  aria-live="polite"
                >
                  {meta ? <span className="text-label text-gray-600">{meta}</span> : null}
                  <h3 className="font-serif text-title leading-tight text-gray-900">{current.title}</h3>
                  {current.description ? (
                    <p className="text-body leading-relaxed text-gray-600">{current.description}</p>
                  ) : null}
                  <a
                    href={directionsUrl(origin, current)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[48px] items-center self-start rounded-full px-6 text-label text-white transition-transform hover:-translate-y-px"
                    style={{ backgroundColor: 'var(--brand-secondary)' }}
                  >
                    Cómo llegar ↗
                  </a>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
        </>
      ) : (
        <MobileAttractions
          title={title}
          attractions={attractions}
          current={current}
          cur={cur % Math.max(n, 1)}
          background={background}
          meta={meta}
          origin={origin}
          reduce={!!reduce}
          onPick={(index) => {
            setPicked(true);
            setCur(index);
          }}
        />
      )}
    </section>
  );
}
