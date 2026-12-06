import { Check, Loader2, Palette } from 'lucide-react';
import toast from 'react-hot-toast';
import { useHotels, useHotelConfig, useUpsertHotelConfig } from '../../hooks/useQueries';
import { applyTone, DEFAULT_TONE, isToneId, TONE_CONFIG_KEY, TONES, type ToneId } from '../../theme/tones';
import type { Hotel, HotelConfig } from '../../types';

/**
 * Elige el tono oscuro de todo el sistema (web pública, panel y cuenta de
 * cliente): botones, textos oscuros, navbar, footer y bordes.
 */
export default function ThemeToneSettings() {
  const { data: hotels } = useHotels();
  const hotel = (Array.isArray(hotels) ? hotels[0] : undefined) as Hotel | undefined;
  const hotelId = hotel?.id || '';
  const { data: configs = [], isLoading } = useHotelConfig(hotelId);
  const upsertConfig = useUpsertHotelConfig();

  const saved = (Array.isArray(configs) ? (configs as HotelConfig[]) : []).find(
    (config) => config.key === TONE_CONFIG_KEY
  )?.value;
  const current: ToneId = isToneId(saved) ? saved : DEFAULT_TONE;

  const choose = async (tone: ToneId) => {
    if (!hotelId || tone === current || upsertConfig.isPending) return;
    applyTone(tone, hotel?.secondary_color);
    try {
      await upsertConfig.mutateAsync({ hotelId, key: TONE_CONFIG_KEY, value: tone, group: 'apariencia' });
      toast.success('Color del sistema actualizado');
    } catch {
      applyTone(current, hotel?.secondary_color);
      toast.error('No se pudo guardar el color');
    }
  };

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6">
      <h3 className="text-subtitle font-serif text-gray-900 mb-1 flex items-center gap-2">
        <Palette className="w-5 h-5 text-gray-600" />
        Color del sistema
      </h3>
      <p className="text-label text-gray-500 mb-4">
        Cambia el tono oscuro de botones, textos, menú, pie de página y bordes en la web y en este panel.
      </p>

      {isLoading ? (
        <div className="flex items-center gap-2 py-4 text-label text-gray-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          Cargando...
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4" role="radiogroup" aria-label="Color del sistema">
          {TONES.map((tone) => {
            const active = tone.id === current;
            return (
              <button
                key={tone.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => choose(tone.id)}
                disabled={upsertConfig.isPending}
                className={`text-left rounded-xl border p-4 transition-colors disabled:opacity-60 ${
                  active ? 'border-gray-900 ring-2 ring-gray-900/10' : 'border-gray-300 hover:border-gray-500'
                }`}
              >
                <span className="flex h-12 overflow-hidden rounded-lg" aria-hidden="true">
                  {tone.swatches.map((color) => (
                    <span key={color} className="flex-1" style={{ backgroundColor: color }} />
                  ))}
                </span>
                <span className="mt-3 flex items-center justify-between gap-2">
                  <span className="text-body font-medium text-gray-900">{tone.name}</span>
                  {active && (
                    <span className="inline-flex items-center gap-1 text-label text-gray-700">
                      <Check className="w-4 h-4" />
                      En uso
                    </span>
                  )}
                </span>
                <span className="mt-1 block text-label text-gray-500">{tone.description}</span>
              </button>
            );
          })}
        </div>
      )}

      <p className="text-label text-gray-400 mt-3">
        Con «Azul noche», el menú y el pie de página usan el color secundario de los datos del hotel. Los
        colores que elegiste a mano en bloques o botones se mantienen, salvo el azul por defecto, que sigue al tono.
      </p>
    </div>
  );
}
