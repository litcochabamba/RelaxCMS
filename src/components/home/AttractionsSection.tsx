import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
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
const BIG = 406;
const SLOTS: Array<[x: number, y: number, size: number]> = [
  [972, 456, BIG],
  [1284, 768, BIG],
  [1284, 300, SMALL],
  [1128, 144, SMALL],
  [1284, -12, SMALL],
  [816, 144, SMALL],
  [1440, 144, SMALL],
  [1440, 456, SMALL],
  [972, -12, SMALL],
];
/** El destacado se turna entre los dos rombos grandes. */
const SPOTS = [0, 1];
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

export default function AttractionsSection() {
  const reduce = useReducedMotion();
  const sectionRef = useRef<HTMLElement | null>(null);
  const [width, setWidth] = useState(CANVAS_W);
  const [cur, setCur] = useState(0);
  const [paused, setPaused] = useState(false);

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

  // Cambio automático: cada atractivo queda destacado su tiempo (10 s por defecto).
  const seconds = clampRotation(current ? durations[current.id] ?? DEFAULT_ROTATION_SECONDS : undefined);
  useEffect(() => {
    if (reduce || paused || n < 2) return;
    const timer = window.setTimeout(() => setCur((value) => (value + 1) % n), seconds * 1000);
    return () => window.clearTimeout(timer);
  }, [cur, n, paused, reduce, seconds]);

  // Qué atractivo va en cada rombo: todos avanzan juntos y el destacado salta
  // entre los grandes. Tocar un rombo trae su atractivo al destacado.
  const M = SLOTS.length;
  const featured = SPOTS[cur % SPOTS.length];
  const tiles = SLOTS.map(([x, y, size], pos) => {
    const index = n ? (cur + ((pos - featured + M) % M)) % n : 0;
    return { x, y, size, index, item: attractions[index], feat: pos === featured };
  });

  const wide = width >= WIDE_FROM;
  const mosaicH = wide ? CANVAS_H * Math.min(1, width / CANVAS_W) : Math.min(600, Math.max(360, width * 0.62));
  const scale = mosaicH / CANVAS_H;
  const background = current?.media.find((file) => file.type === 'video')?.url || (current ? coverOf(current) : DEMO_MEDIA);
  const coords = current ? coordsOf(current) : null;
  const distance = coords ? haversine([origin.lng, origin.lat], [coords.lng, coords.lat]) : null;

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
            background: wide
              ? 'linear-gradient(90deg, rgb(var(--surface) / .96) 0%, rgb(var(--surface) / .9) 30%, rgb(var(--surface) / .35) 55%, rgb(var(--gray-900) / .25) 100%)'
              : 'linear-gradient(180deg, rgb(var(--gray-900) / .2) 0%, rgb(var(--surface) / .5) 45%, rgb(var(--surface) / .96) 60%)',
          }}
        />
      </div>

      {/* Mosaico: lienzo de 1440 × 680 escalado, pegado al borde derecho */}
      <div className={wide ? 'absolute inset-0' : 'relative overflow-hidden'} style={{ height: mosaicH }}>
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
                  if (!tile.feat) setCur(tile.index);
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
                  zIndex: tile.size === BIG ? 2 : 1,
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
                    <span
                      className="absolute left-1/2 top-1/2 w-3/5 text-center font-serif text-subtitle leading-tight text-white"
                      style={{ transform: 'translate(-50%, -50%) rotate(-45deg)', textShadow: '0 2px 12px rgba(0,0,0,.75)' }}
                    >
                      {tile.item.title}
                    </span>
                  </>
                ) : null}
              </button>
            ) : null
          )}
        </div>
      </div>

      {/* Texto del atractivo destacado */}
      <div
        className={wide ? 'pointer-events-none relative container-wide flex items-center' : 'relative container-wide py-10'}
        style={wide ? { height: mosaicH } : undefined}
      >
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
              {current.location || distance !== null ? (
                <span className="text-label text-gray-600">
                  {[current.location, distance !== null ? `${formatDistance(distance)} del hostal` : '']
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              ) : null}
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
    </section>
  );
}
