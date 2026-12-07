import { useEffect, useState } from 'react';
import { Clock, Loader2, Save } from 'lucide-react';
import toast from 'react-hot-toast';
import { useHotels, useHotelConfig, useRoomAvailabilityRanges, useUpsertHotelConfig } from '../../hooks/useQueries';
import type { Hotel, HotelConfig } from '../../types';

const DEFAULT_CHECKIN = '05:00';
const DEFAULT_CHECKOUT = '14:00';

/**
 * «05:00» → «5:00 a. m.», «14:00» → «2:00 p. m.».
 * El valor guardado sigue siendo HH:MM en 24 horas; esto sólo evita dudas al
 * leerlo (las 05:00 no son de la tarde, las 12:00 son el mediodía).
 */
function formatTime12(value: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return '';
  const hours = Number(match[1]);
  if (hours > 23) return '';
  const suffix = hours < 12 ? 'a. m.' : 'p. m.';
  return `${hours % 12 || 12}:${match[2]} ${suffix}`;
}

/** «YYYY-MM-DD» de hoy y mañana en La Paz, para consultar el horario del PMS. */
function laPazDays(): [string, string] {
  const format = (date: Date) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/La_Paz', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  const now = new Date();
  return [format(now), format(new Date(now.getTime() + 86_400_000))];
}

/**
 * Horarios por defecto que usa la barra de disponibilidad de la portada:
 * la entrada se propone para hoy a esa hora y la salida para el día
 * siguiente a la hora configurada.
 *
 * El horario lo manda RelaxPMS (Configuración del hotel): es donde se controla
 * cuándo una habitación pasa de ocupada a disponible. Si el PMS no responde,
 * se usan los valores guardados acá como respaldo.
 */
export default function StayScheduleSettings() {
  const { data: hotels } = useHotels();
  const hotel = (Array.isArray(hotels) ? hotels[0] : undefined) as Hotel | undefined;
  const hotelId = hotel?.id || '';
  const { data: configs = [], isLoading } = useHotelConfig(hotelId);
  const upsertConfig = useUpsertHotelConfig();
  const [today, tomorrow] = laPazDays();
  const { data: availability, isLoading: pmsLoading } = useRoomAvailabilityRanges(hotelId, today, tomorrow);
  const pmsSchedule = availability?.schedule ?? null;

  const [checkIn, setCheckIn] = useState(DEFAULT_CHECKIN);
  const [checkOut, setCheckOut] = useState(DEFAULT_CHECKOUT);

  useEffect(() => {
    const list = (Array.isArray(configs) ? configs : []) as HotelConfig[];
    if (list.length === 0) return;
    const value = (key: string, fallback: string) => list.find(config => config.key === key)?.value || fallback;
    setCheckIn(value('checkin_time', DEFAULT_CHECKIN));
    setCheckOut(value('checkout_time', DEFAULT_CHECKOUT));
  }, [configs]);

  const handleSave = async () => {
    if (!hotelId) return;
    try {
      await upsertConfig.mutateAsync({ hotelId, key: 'checkin_time', value: checkIn, group: 'reservas' });
      await upsertConfig.mutateAsync({ hotelId, key: 'checkout_time', value: checkOut, group: 'reservas' });
      toast.success('Horarios actualizados');
    } catch {
      toast.error('No se pudieron guardar los horarios');
    }
  };

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6">
      <h3 className="text-subtitle font-serif text-gray-900 mb-1 flex items-center gap-2">
        <Clock className="w-5 h-5 text-gray-600" />
        Horarios de la estancia
      </h3>
      <p className="text-label text-gray-500 mb-4">
        Horas sugeridas por defecto en la barra de disponibilidad de la portada.
      </p>

      {pmsSchedule ? (
        <>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[
              ['Entrada (check-in)', pmsSchedule.check_in],
              ['Salida (check-out)', pmsSchedule.check_out],
            ].map(([label, time]) => (
              <div key={label} className="rounded-lg border border-gray-200 px-4 py-3">
                <dt className="text-label text-gray-500">{label}</dt>
                <dd className="text-body font-medium text-gray-900">
                  {formatTime12(time)} <span className="text-label text-gray-400">({time})</span>
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-label text-gray-400 mt-3">
            Estos horarios vienen de RelaxPMS (Configuración del hotel) y se cambian allá. La web no
            muestra a nadie la hora de salida de una habitación ocupada: solo el día desde el que se
            puede reservar.
          </p>
        </>
      ) : isLoading || pmsLoading ? (
        <div className="flex items-center gap-2 py-4 text-label text-gray-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          Cargando horarios...
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="block text-label text-gray-500 mb-1">
              Entrada (check-in)
              {formatTime12(checkIn) && (
                <span className="ml-2 font-medium text-gray-900">{formatTime12(checkIn)}</span>
              )}
            </span>
            <input
              type="time"
              step={60}
              value={checkIn}
              onChange={(event) => setCheckIn(event.target.value)}
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-gray-900/10"
            />
          </label>
          <label className="block">
            <span className="block text-label text-gray-500 mb-1">
              Salida (check-out)
              {formatTime12(checkOut) && (
                <span className="ml-2 font-medium text-gray-900">{formatTime12(checkOut)}</span>
              )}
            </span>
            <input
              type="time"
              step={60}
              value={checkOut}
              onChange={(event) => setCheckOut(event.target.value)}
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-gray-900/10"
            />
          </label>
        </div>
      )}

      {pmsSchedule ? null : (
      <>
      <p className="text-label text-gray-400 mt-3">
        RelaxPMS no respondió: se usan estos horarios como respaldo. Se escriben en formato de 24
        horas (por ejemplo, 14:00 = 2:00 p. m.) y la salida se propone para el día siguiente.
      </p>

      <button
        type="button"
        onClick={handleSave}
        disabled={!hotelId || upsertConfig.isPending}
        className="mt-4 inline-flex items-center gap-2 px-4 py-2 bg-gray-900 text-white text-label font-medium rounded-lg hover:bg-gray-800 transition-colors disabled:opacity-50"
      >
        {upsertConfig.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
        Guardar horarios
      </button>
      </>
      )}
    </div>
  );
}
