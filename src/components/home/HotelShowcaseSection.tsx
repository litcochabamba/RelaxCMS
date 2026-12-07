import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useHotels, useHotelConfig } from '../../hooks/useQueries';
import Media from '../common/Media';
import NearbyMap, { NearbyTabs } from './NearbyMap';
import { DEFAULT_NEARBY, NEARBY_PLACES_KEY, parseNearbyConfig } from '../../utils/nearbyPlaces';
import type { Hotel, HotelConfig } from '../../types';

/**
 * Sección de Información de Inicio («Tu descanso ideal…»): el texto del hotel
 * y «Cerca de todo», el mapa con las rutas reales desde el hostal. Las fotos
 * y videos de los conjuntos del CMS quedan a los costados del mapa y se van
 * turnando de a uno.
 */

export interface ShowcaseImageSet {
  id: string;
  /** [principal, secundaria]; un espacio vacío es "". */
  images: [string, string];
}

export const DEFAULT_INFO_TITLE = 'El hotel más seguro y mejor valorado de Cochabamba.';

export const DEFAULT_INFO_DESCRIPTION = `Su seguridad y comodidad son nuestra prioridad, por lo que nuestro meticuloso proceso de selección garantiza que cada hotel cumpla con estrictos estándares de calidad. Ya sea que nos visite por negocios o por placer, confíe en nosotros para brindarle una estadía que combine la máxima seguridad y un servicio excepcional.\n\nDescubra Cochabamba como nunca antes con nuestra cuidada selección de alojamientos que cuentan con ubicaciones privilegiadas y medidas de seguridad inigualables. Desde encantadores hoteles boutique hasta lujosas opciones en el centro de la ciudad, hemos hecho el trabajo preliminar para presentarle una variedad de opciones que le garantizan una estadía sin preocupaciones.`;

export const DEFAULT_INFO_IMAGE_SETS: ShowcaseImageSet[] = [
  {
    id: 'hotel-1',
    images: [
      'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=800&q=80',
      'https://images.unsplash.com/photo-1582719508461-905c673771fd?w=600&q=80',
    ],
  },
];

/**
 * Lee los conjuntos de imágenes guardados como JSON en la configuración.
 * Devuelve null cuando no hay nada válido para usar los valores por defecto.
 *
 * Antes un espacio podía ser un mapa (`mainMap` / `secondaryMap`). Ese modo
 * ya no existe porque la sección tiene su propio mapa; si un espacio estaba
 * en modo mapa, la imagen que quedó guardada debajo no se mostraba, así que
 * se lee como vacío y no reaparece de golpe.
 */
export function parseInfoImageSets(raw?: string | null): ShowcaseImageSet[] | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;

    const sets = parsed
      .map((entry, index): ShowcaseImageSet | null => {
        if (!entry || typeof entry !== 'object') return null;
        const record = entry as {
          id?: unknown;
          main?: unknown;
          secondary?: unknown;
          mainMap?: unknown;
          secondaryMap?: unknown;
        };
        const read = (value: unknown, map: unknown) =>
          typeof map === 'string' ? '' : typeof value === 'string' ? value.trim() : '';
        const main = read(record.main, record.mainMap);
        const secondary = read(record.secondary, record.secondaryMap);
        if (!main && !secondary) return null;
        return {
          id: typeof record.id === 'string' && record.id ? record.id : `info-${index + 1}`,
          images: [main, secondary],
        };
      })
      .filter((set): set is ShowcaseImageSet => set !== null);

    return sets.length > 0 ? sets : null;
  } catch {
    return null;
  }
}

function getConfigValue(configs: HotelConfig[], key: string): string {
  return configs.find((config) => config.key === key)?.value || '';
}

/** Cuántos espacios de foto hay a cada lado del mapa según cuántas fotos haya. */
function slotLayout(count: number): [number, number] {
  if (count >= 4) return [2, 2];
  if (count === 3) return [2, 1];
  if (count === 2) return [1, 1];
  return [count, 0];
}

function PhotoSlot({ src, className = '' }: { src: string; className?: string }) {
  return (
    <div className={`relative min-h-0 overflow-hidden rounded-3xl ${className}`} style={{ backgroundColor: 'var(--brand-secondary)' }}>
      <AnimatePresence mode="sync">
        <motion.div
          key={src}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.8, ease: 'easeInOut' }}
          className="absolute inset-0"
        >
          <Media src={src} alt="" />
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function AttractionsButton({ onClick, className = 'inline-flex' }: { onClick: () => void; className?: string }) {
  return (
    <a
      href="#atractivos"
      onClick={(event) => {
        event.preventDefault();
        onClick();
      }}
      className={`${className} min-h-[48px] items-center justify-center rounded-full px-6 text-label transition-transform hover:-translate-y-px`}
      style={{ backgroundColor: 'var(--brand-accent)', color: 'var(--brand-secondary)' }}
    >
      Ver atractivos turísticos
    </a>
  );
}

export default function HotelShowcaseSection() {
  const reduce = useReducedMotion();
  const { data: hotels } = useHotels();
  const hotelList = (Array.isArray(hotels) ? hotels : []) as Hotel[];
  const hotelId = hotelList[0]?.id || '';
  const hotelName = hotelList[0]?.name || 'Hostal Relax II';
  const { data: configsData } = useHotelConfig(hotelId);
  const configs = (Array.isArray(configsData) ? configsData : []) as HotelConfig[];

  const title = getConfigValue(configs, 'info_title') || DEFAULT_INFO_TITLE;
  const description = getConfigValue(configs, 'info_description') || DEFAULT_INFO_DESCRIPTION;
  const paragraphs = description.split('\n\n').map((text) => text.trim()).filter(Boolean);
  const rawSets = getConfigValue(configs, 'info_image_sets');
  const rawNearby = getConfigValue(configs, NEARBY_PLACES_KEY);

  // Todas las fotos y videos de los conjuntos, en orden y sin repetir.
  const photos = useMemo(() => {
    const sets = parseInfoImageSets(rawSets) || DEFAULT_INFO_IMAGE_SETS;
    return Array.from(new Set(sets.flatMap((set) => set.images).filter(Boolean)));
  }, [rawSets]);

  // Memorizado por el texto guardado: el mapa solo se reanima si cambian los datos.
  const nearby = useMemo(() => parseNearbyConfig(rawNearby) || DEFAULT_NEARBY, [rawNearby]);

  const [selected, setSelected] = useState(0);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (selected >= nearby.places.length) setSelected(0);
  }, [selected, nearby.places.length]);

  // Fotos a los costados: cada 4,5 s cambia un espacio por una foto que no se esté viendo.
  const [left, right] = slotLayout(photos.length);
  const slots = left + right;
  const [shown, setShown] = useState<number[]>([]);
  useEffect(() => {
    setShown(Array.from({ length: slots }, (_, index) => index));
  }, [slots, photos]);
  useEffect(() => {
    if (reduce || photos.length <= slots || slots === 0) return;
    let tick = 0;
    let next = slots;
    const timer = window.setInterval(() => {
      const slot = tick % slots;
      const photo = next % photos.length;
      tick += 1;
      next += 1;
      setShown((current) => {
        if (current.length !== slots) return current;
        const copy = current.slice();
        copy[slot] = photo;
        return copy;
      });
    }, 4500);
    return () => window.clearInterval(timer);
  }, [reduce, photos.length, slots]);

  const photoAt = (slot: number) => photos[shown[slot] ?? slot] || '';

  const showAttractions = () => {
    document.getElementById('atractivos')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  };

  const columns = right > 0
    ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,2.4fr)_minmax(0,1fr)]'
    : left > 0
      ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,2.4fr)]'
      : 'lg:grid-cols-1';

  return (
    <section className="pt-24 pb-12 lg:pt-32 lg:pb-16 bg-white">
      <div className="container-wide space-y-7">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-16 items-start">
          <h2 className="text-title font-serif text-gray-900 leading-[1.1]">{title}</h2>
          <div className="space-y-4">
            {paragraphs.slice(0, 1).map((paragraph) => (
              <p key={paragraph} className="text-body text-gray-500 leading-relaxed">{paragraph}</p>
            ))}
            {paragraphs.length > 1 && (
              <>
                <div
                  id="info-mas"
                  className={`grid transition-[grid-template-rows] duration-500 ${expanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
                >
                  <div className="overflow-hidden space-y-4" aria-hidden={!expanded}>
                    {paragraphs.slice(1).map((paragraph) => (
                      <p key={paragraph} className="text-body text-gray-500 leading-relaxed">{paragraph}</p>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  aria-expanded={expanded}
                  aria-controls="info-mas"
                  onClick={() => setExpanded((value) => !value)}
                  className="text-label text-gray-900 underline underline-offset-4"
                >
                  {expanded ? 'Leer menos' : 'Leer más'}
                </button>
              </>
            )}
          </div>
        </div>

        {nearby.places.length > 0 && <NearbyTabs config={nearby} selected={selected} onSelect={setSelected} />}

        <div className={`grid grid-cols-1 gap-2 ${columns} lg:h-[560px]`}>
          {left > 0 && (
            <div className={`hidden lg:grid gap-2 min-h-0 ${left === 2 ? 'grid-rows-[1.35fr_1fr]' : ''}`}>
              {Array.from({ length: left }, (_, index) => (
                <PhotoSlot key={index} src={photoAt(index)} />
              ))}
            </div>
          )}

          <NearbyMap
            config={nearby}
            selected={Math.min(selected, Math.max(0, nearby.places.length - 1))}
            onSelect={setSelected}
            hotelName={hotelName}
            onShowAttractions={showAttractions}
            className="h-[440px] lg:h-auto"
          />

          {right > 0 && (
            <div className={`hidden lg:grid gap-2 min-h-0 ${right === 2 ? 'grid-rows-[1fr_1fr_auto]' : 'grid-rows-[1fr_auto]'}`}>
              {Array.from({ length: right }, (_, index) => (
                <PhotoSlot key={index} src={photoAt(left + index)} />
              ))}
              {/* El botón cierra la columna, alineado con el borde inferior del mapa */}
              <AttractionsButton onClick={showAttractions} className="flex w-full" />
            </div>
          )}

          {/* En pantallas chicas, dos fotos debajo del mapa */}
          {slots > 0 && (
            <div className={`grid gap-2 lg:hidden ${slots > 1 ? 'grid-cols-2' : ''}`}>
              <PhotoSlot src={photoAt(0)} className="h-[150px]" />
              {slots > 1 && <PhotoSlot src={photoAt(left)} className="h-[150px]" />}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-label text-gray-500">
            Rutas por calle según OpenStreetMap. Los tiempos son aproximados y sin tráfico.
          </p>
          <AttractionsButton onClick={showAttractions} className={right > 0 ? 'inline-flex lg:hidden' : 'inline-flex'} />
        </div>
      </div>
    </section>
  );
}
