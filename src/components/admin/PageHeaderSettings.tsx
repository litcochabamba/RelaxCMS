import { Check, Image as ImageIcon, Loader2, PanelTop, Square } from 'lucide-react';
import toast from 'react-hot-toast';
import { useHotels, useHotelConfig, useUpsertHotelConfig } from '../../hooks/useQueries';
import {
  DEFAULT_PAGE_HEADER_STYLE,
  isPageHeaderStyle,
  PAGE_HEADER_STYLE_KEY,
  type PageHeaderStyle,
} from '../layout/PageHeader';
import type { Hotel, HotelConfig } from '../../types';

const OPTIONS: Array<{ id: PageHeaderStyle; name: string; description: string; Icon: typeof Square }> = [
  {
    id: 'plain',
    name: 'Sin imagen',
    description: 'Fondo del color del sistema (Azul noche o Grafito cálido).',
    Icon: Square,
  },
  {
    id: 'image',
    name: 'Con imagen',
    description: 'Cada página muestra su imagen con un velo del color del sistema.',
    Icon: ImageIcon,
  },
];

/**
 * Estilo de la cabecera de Galería, Promociones y Contacto. Es un ajuste
 * general del sitio (se guarda en la base, no por usuario).
 */
export default function PageHeaderSettings() {
  const { data: hotels } = useHotels();
  const hotel = (Array.isArray(hotels) ? hotels[0] : undefined) as Hotel | undefined;
  const hotelId = hotel?.id || '';
  const { data: configs = [], isLoading } = useHotelConfig(hotelId);
  const upsertConfig = useUpsertHotelConfig();

  const saved = (Array.isArray(configs) ? (configs as HotelConfig[]) : []).find(
    (config) => config.key === PAGE_HEADER_STYLE_KEY
  )?.value;
  const current: PageHeaderStyle = isPageHeaderStyle(saved) ? saved : DEFAULT_PAGE_HEADER_STYLE;

  const choose = async (style: PageHeaderStyle) => {
    if (!hotelId || style === current || upsertConfig.isPending) return;
    try {
      await upsertConfig.mutateAsync({ hotelId, key: PAGE_HEADER_STYLE_KEY, value: style, group: 'apariencia' });
      toast.success('Cabecera de páginas actualizada');
    } catch {
      toast.error('No se pudo guardar la cabecera');
    }
  };

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6">
      <h3 className="text-subtitle font-serif text-gray-900 mb-1 flex items-center gap-2">
        <PanelTop className="w-5 h-5 text-gray-600" />
        Cabecera de páginas
      </h3>
      <p className="text-label text-gray-500 mb-4">
        Se aplica a la cabecera de Galería, Promociones y Contacto.
      </p>

      {isLoading ? (
        <div className="flex items-center gap-2 py-4 text-label text-gray-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          Cargando...
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4" role="radiogroup" aria-label="Cabecera de páginas">
          {OPTIONS.map(({ id, name, description, Icon }) => {
            const active = id === current;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => choose(id)}
                disabled={upsertConfig.isPending}
                className={`text-left rounded-xl border p-4 transition-colors disabled:opacity-60 ${
                  active ? 'border-gray-900 ring-2 ring-gray-900/10' : 'border-gray-300 hover:border-gray-500'
                }`}
              >
                <span
                  className="relative flex h-12 items-end overflow-hidden rounded-lg px-3 pb-2"
                  style={{ backgroundColor: 'var(--brand-secondary)' }}
                  aria-hidden="true"
                >
                  {id === 'image' && (
                    <img
                      src={`${import.meta.env.BASE_URL}header/images/example1.webp`}
                      alt=""
                      className="absolute inset-0 h-full w-full object-cover opacity-45"
                    />
                  )}
                  <span className="relative h-1.5 w-16 rounded-full bg-white/80" />
                </span>
                <span className="mt-3 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-body font-medium text-gray-900">
                    <Icon className="w-4 h-4 text-gray-500" />
                    {name}
                  </span>
                  {active && (
                    <span className="inline-flex items-center gap-1 text-label text-gray-700">
                      <Check className="w-4 h-4" />
                      En uso
                    </span>
                  )}
                </span>
                <span className="mt-1 block text-label text-gray-500">{description}</span>
              </button>
            );
          })}
        </div>
      )}

      <p className="text-label text-gray-400 mt-3">
        Con «Con imagen», cada página usa la imagen que cargues en su sección «Encabezado» del panel flotante.
        Si una página no tiene imagen, se usa una de ejemplo.
      </p>
    </div>
  );
}
