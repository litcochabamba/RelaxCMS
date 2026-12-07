import { useId } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowUpRight } from 'lucide-react';
import { useHotelConfig, useHotels } from '../../hooks/useQueries';
import { useHotelDataStore } from '../../store/hotelStore';

/**
 * Cabecera de las páginas internas (Galería, Promociones, Contacto), estilo
 * «Cósmico»: una tarjeta redondeada del color del tema con un botón circular
 * que muerde el borde inferior y lleva a la página siguiente.
 *
 * El estilo es global (Panel de control › Apariencia › Cabecera de páginas):
 *  - 'plain' (por defecto): fondo del color del tema, sin imagen.
 *  - 'image': cada página muestra su imagen (`<página>_header_image`, editable
 *    desde el panel flotante) con un velo del color del tema encima.
 */
export const PAGE_HEADER_STYLE_KEY = 'page_header_style';
export type PageHeaderStyle = 'plain' | 'image';
export const DEFAULT_PAGE_HEADER_STYLE: PageHeaderStyle = 'plain';
export const DEFAULT_PAGE_HEADER_IMAGE = `${import.meta.env.BASE_URL}header/images/example1.webp`;

export const isPageHeaderStyle = (value: unknown): value is PageHeaderStyle =>
  value === 'plain' || value === 'image';

type ConfigEntry = { key: string; value: string };

interface PageHeaderProps {
  title: string;
  description: string;
  /** Clave de configuración con la URL de la imagen de esta página. */
  imageKey: string;
  /** Destino del botón circular; `ring` es el texto que gira (ya repetido). */
  next: { to: string; label: string; ring: string };
}

export default function PageHeader({ title, description, imageKey, next }: PageHeaderProps) {
  const { hotelId: storeHotelId } = useHotelDataStore();
  const { data: hotels } = useHotels();
  const hotelId = (Array.isArray(hotels) ? hotels[0]?.id : undefined) || storeHotelId || '';
  const { data: configsData = [] } = useHotelConfig(hotelId);
  const configs = (Array.isArray(configsData) ? configsData : []) as ConfigEntry[];
  const value = (key: string) => configs.find((config) => config.key === key)?.value?.trim() || '';

  const style = value(PAGE_HEADER_STYLE_KEY);
  const withImage = (isPageHeaderStyle(style) ? style : DEFAULT_PAGE_HEADER_STYLE) === 'image';
  const image = withImage ? value(imageKey) || DEFAULT_PAGE_HEADER_IMAGE : '';

  // useId devuelve «:r1:»; los dos puntos no sirven dentro de href="#…".
  const ringId = `ring-${useId().replace(/:/g, '')}`;

  return (
    <header
      className="relative isolate mx-3 mt-3 flex min-h-[268px] flex-col justify-end rounded-[28px] px-5 pb-[100px] pt-20 text-white md:px-12 md:pb-[72px]"
      style={
        image
          ? undefined
          : {
              background:
                'radial-gradient(120% 140% at 85% 0%, color-mix(in srgb, var(--brand-secondary) 86%, white), var(--brand-secondary) 60%)',
            }
      }
    >
      {image && (
        <div className="absolute inset-0 -z-10 overflow-hidden rounded-[28px]" aria-hidden="true">
          <img src={image} alt="" className="h-full w-full object-cover" />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(90deg, color-mix(in srgb, var(--brand-secondary) 85%, transparent), color-mix(in srgb, var(--brand-secondary) 35%, transparent) 70%, color-mix(in srgb, var(--brand-secondary) 20%, transparent))',
            }}
          />
        </div>
      )}

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="grid gap-3 md:max-w-[min(560px,calc(50%-100px))]"
      >
        <h1 className="font-serif text-title">{title}</h1>
        <p className="text-body text-white/80">{description}</p>
      </motion.div>

      {/* Un círculo del color de la página «muerde» el borde inferior. */}
      <div className="absolute -bottom-[70px] left-1/2 z-10 grid h-[156px] w-[156px] -translate-x-1/2 place-items-center rounded-full bg-white">
        <Link
          to={next.to}
          aria-label={next.label}
          className="group relative grid h-[124px] w-[124px] place-items-center rounded-full text-[#d4af37] transition-transform duration-300 hover:scale-105 focus-visible:scale-105"
          style={{ backgroundColor: 'var(--brand-secondary)' }}
        >
          <svg
            viewBox="0 0 124 124"
            className="absolute inset-0 h-full w-full animate-[spin_18s_linear_infinite] motion-reduce:animate-none"
            aria-hidden="true"
          >
            <defs>
              <path id={ringId} d="M62 62m-47 0a47 47 0 1 1 94 0a47 47 0 1 1-94 0" />
            </defs>
            <text fontSize="10.5" letterSpacing="2" fill="#fff">
              <textPath href={`#${ringId}`}>{next.ring}</textPath>
            </text>
          </svg>
          <ArrowUpRight className="h-6 w-6 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
        </Link>
      </div>
    </header>
  );
}
