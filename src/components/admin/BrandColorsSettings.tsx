import { useEffect, useState } from 'react';
import { Droplet, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { useHotels, useUpdateHotel } from '../../hooks/useQueries';
import { HOTEL_FALLBACKS } from '../../store/hotelStore';
import type { Hotel } from '../../types';

/**
 * Colores de marca que se aplican en la web pública. El secundario no va aquí:
 * menú, pie de página y botones oscuros siguen al «Color del sistema».
 *  - Primario: cinta de promociones, pines de atractivos y detalles de promociones.
 *  - Acento: dorado del botones, campo resaltado, enlaces activos e íconos sociales.
 */
const FIELDS = [
  {
    key: 'primary_color',
    cssVar: '--brand-primary',
    label: 'Color primario',
    hint: 'Cinta de promociones, pines de atractivos y detalles de promociones.',
    fallback: HOTEL_FALLBACKS.primaryColor,
  },
  {
    key: 'accent_color',
    cssVar: '--brand-accent',
    label: 'Color de acento',
    hint: 'Dorado del botones, campo resaltado, enlaces activos e íconos sociales.',
    fallback: HOTEL_FALLBACKS.accentColor,
  },
] as const;

type Key = (typeof FIELDS)[number]['key'];
const HEX = /^#[0-9a-fA-F]{6}$/;

export default function BrandColorsSettings() {
  const { data: hotels, isLoading } = useHotels();
  const hotel = (Array.isArray(hotels) ? hotels[0] : undefined) as Hotel | undefined;
  const updateHotel = useUpdateHotel();

  const saved: Record<Key, string> = {
    primary_color: hotel?.primary_color || HOTEL_FALLBACKS.primaryColor,
    accent_color: hotel?.accent_color || HOTEL_FALLBACKS.accentColor,
  };
  const [values, setValues] = useState<Record<Key, string>>(saved);

  // Al cargar o guardar, el formulario vuelve a los valores de la base.
  useEffect(() => {
    setValues(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hotel?.primary_color, hotel?.accent_color]);

  // Vista previa en vivo; si se sale sin guardar, vuelven los colores guardados.
  useEffect(() => {
    const root = document.documentElement;
    FIELDS.forEach(({ key, cssVar }) => {
      if (HEX.test(values[key])) root.style.setProperty(cssVar, values[key]);
    });
  }, [values]);
  useEffect(
    () => () => {
      const root = document.documentElement;
      FIELDS.forEach(({ key, cssVar }) => root.style.setProperty(cssVar, saved[key]));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hotel?.primary_color, hotel?.accent_color]
  );

  const dirty = FIELDS.some(({ key }) => values[key].toLowerCase() !== saved[key].toLowerCase());
  const invalid = FIELDS.some(({ key }) => !HEX.test(values[key]));

  const save = async () => {
    if (!hotel?.id || !dirty || invalid) return;
    try {
      await updateHotel.mutateAsync({ id: hotel.id, data: { primary_color: values.primary_color, accent_color: values.accent_color } });
      toast.success('Colores de marca actualizados');
    } catch {
      toast.error('No se pudieron guardar los colores');
    }
  };

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6">
      <h3 className="text-subtitle font-serif text-gray-900 mb-1 flex items-center gap-2">
        <Droplet className="w-5 h-5 text-gray-600" />
        Colores de marca
      </h3>
      <p className="text-label text-gray-500 mb-4">
        Detalles de color de la web. Los cambios se ven al momento y se aplican al guardar.
      </p>

      {isLoading ? (
        <div className="flex items-center gap-2 py-4 text-label text-gray-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          Cargando...
        </div>
      ) : (
        <div className="space-y-5">
          {FIELDS.map(({ key, label, hint, fallback }) => (
            <div key={key}>
              <label htmlFor={`brand-${key}`} className="block text-label font-medium text-gray-700 mb-1">{label}</label>
              <p className="text-label text-gray-400 mb-2">{hint}</p>
              <div className="flex gap-3">
                <input
                  type="color"
                  aria-label={`${label}: selector`}
                  value={HEX.test(values[key]) ? values[key] : fallback}
                  onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))}
                  className="w-12 h-12 shrink-0 rounded-lg border border-gray-200 cursor-pointer"
                />
                <input
                  id={`brand-${key}`}
                  type="text"
                  value={values[key]}
                  onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value.trim() }))}
                  className={`min-w-0 flex-1 px-4 py-3 border rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-gray-900/10 ${
                    HEX.test(values[key]) ? 'border-gray-200 focus:border-gray-900' : 'border-red-300 focus:border-red-500'
                  }`}
                />
              </div>
            </div>
          ))}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={save}
              disabled={!dirty || invalid || updateHotel.isPending}
              className="inline-flex items-center gap-2 px-4 py-2 bg-gray-900 text-white text-label font-medium rounded-lg hover:bg-gray-800 transition-colors disabled:opacity-50"
            >
              {updateHotel.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              Guardar colores
            </button>
            {dirty && (
              <button
                type="button"
                onClick={() => setValues(saved)}
                className="px-4 py-2 text-label text-gray-600 rounded-lg hover:bg-gray-100 transition-colors"
              >
                Descartar
              </button>
            )}
            {invalid && <span className="text-label text-red-500">Usa el formato #RRGGBB.</span>}
          </div>
        </div>
      )}
    </div>
  );
}
