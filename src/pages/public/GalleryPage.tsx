import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import {
  BedDouble,
  Camera,
  Building2,
  Loader2,
  Users,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import PageHeader from '../../components/layout/PageHeader';
import { bookingApi, clientApi } from '../../api/client';
import { useAuthStore } from '../../store/authStore';
import CountryPhoneInput from '../../components/common/CountryPhoneInput';
import { useCountryCodes } from '../../hooks/useCountryCodes';
import {
  useHotelConfig,
  useHotels,
  useRoomAvailabilityRanges,
  useRoomTypes,
  useRoomUnits,
} from '../../hooks/useQueries';
import type { Hotel, RoomGroup, RoomTypeInventory, RoomUnit } from '../../types';

const SECTIONS: Array<{
  id: RoomGroup;
  label: string;
  singular: string;
  description: string;
  Icon: typeof BedDouble;
}> = [
  {
    id: 'habitacion',
    label: 'Habitaciones',
    singular: 'Habitación',
    description: 'Espacios cómodos pensados para descansar después de un día en Cochabamba.',
    Icon: BedDouble,
  },
  {
    id: 'departamento',
    label: 'Departamentos',
    singular: 'Departamento',
    description: 'Ambientes amplios con capacidad para familias y grupos, con todas las comodidades.',
    Icon: Building2,
  },
];

function getConfigValue(configs: Array<{ key: string; value: string }>, key: string, fallback: string) {
  const item = configs.find((config) => config.key === key);
  return item?.value || fallback;
}

function unitNumber(name: string) {
  return name
    .replace(/^dep\.?\s*/i, '')
    .replace(/^n[.º°]?\s*/i, '')
    .replace(/^\./, '')
    .trim();
}

function formatPrice(price: number | null) {
  if (price === null || price === undefined || price <= 0) return null;
  return `Bs. ${price.toLocaleString('es-BO', { maximumFractionDigits: 0 })}`;
}

/** Mismo rótulo con el que se guarda la unidad en `reservas.room_type`. */
function roomUnitLabel(type: RoomTypeInventory, unit: RoomUnit) {
  const prefix = type.grupo === 'departamento' ? 'Departamento' : 'Habitación';
  return `${prefix} ${unitNumber(unit.name)}`.trim();
}

function addDays(date: string, days: number): string {
  const time = Date.parse(`${date}T00:00:00Z`);
  return Number.isNaN(time) ? isoDaysFromNow(days) : new Date(time + days * 86_400_000).toISOString().slice(0, 10);
}

/** Hoy en La Paz («YYYY-MM-DD»), no en UTC: desde las 20:00 UTC ya es mañana. */
function hotelToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/La_Paz',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/** «07/12»: día y mes, para el mosaico de una unidad. */
function shortDate(value: string): string {
  const [, month, day] = value.split('-');
  return month && day ? `${day}/${month}` : value;
}

function isoDaysFromNow(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

function formatDay(value: string): string {
  const [year, month, day] = value.split('-');
  return year && month && day ? `${day}/${month}/${year}` : value;
}

/** «2026-10-23 → 2026-10-27»: las fechas en que la unidad ya está tomada. */
function capacityLabel(type: RoomTypeInventory) {
  const min = type.min_capacity;
  const max = type.max_capacity;
  if (!min && !max) return null;
  if (!max || min === max) return `Para ${max || min} personas`;
  return `Para ${min} a ${max} personas`;
}

function unitCountLabel(type: RoomTypeInventory, count: number, singular: string) {
  const plural = singular === 'Habitación' ? 'habitaciones' : 'departamentos';
  return `${count} ${count === 1 ? singular.toLowerCase() : plural}`;
}

/** El color del tema con transparencia (Azul noche o Grafito cálido). */
const tone = (percent: number) => `color-mix(in srgb, var(--brand-secondary) ${percent}%, transparent)`;

interface TypeViewerProps {
  type: RoomTypeInventory;
  units: RoomUnit[];
  singular: string;
  showNumbers: boolean;
  occupiedByUnit: (unit: RoomUnit) => Array<{ check_in: string; check_out: string }>;
  isBusy: (unit: RoomUnit) => boolean;
  freeFrom: (unit: RoomUnit) => string | null;
  onReserve: (unit: RoomUnit) => void;
}

/**
 * Tarjeta de un tipo (estilo «Visor»): alto fijo, foto de fondo y, dentro, las
 * unidades. La portada es la foto del tipo o, si no tiene, la de la primera
 * unidad con foto. Al elegir una unidad, la tarjeta muestra su foto (traída de
 * RelaxPMS) y se habilita la reserva de esa unidad.
 */
function TypeViewer({
  type,
  units,
  singular,
  showNumbers,
  occupiedByUnit,
  isBusy,
  freeFrom,
  onReserve,
}: TypeViewerProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = units.find((unit) => unit.id === selectedId) ?? null;

  const price = formatPrice(type.price);
  const capacity = capacityLabel(type);
  const freeCount = units.filter((unit) => !isBusy(unit)).length;
  const withPhoto = units.some((unit) => unit.image_url);
  const cover = type.image_url || units.find((unit) => unit.image_url)?.image_url || null;
  const photo = selected?.image_url || cover;

  const features = useMemo(() => {
    const counts = new Map<string, number>();
    units.forEach((unit) =>
      unit.amenities.forEach((amenity) => counts.set(amenity, (counts.get(amenity) || 0) + 1))
    );
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([amenity]) => amenity);
  }, [units]);

  const label = (unit: RoomUnit) => {
    const number = unitNumber(unit.name);
    return showNumbers && number ? number : String(units.indexOf(unit) + 1);
  };

  const selectedBusy = selected ? isBusy(selected) : false;
  const selectedFree = selected ? freeFrom(selected) : null;
  const selectedRange = selected ? occupiedByUnit(selected)[0] ?? null : null;

  return (
    <motion.article
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.45 }}
      className="relative isolate grid h-[760px] grid-rows-[auto_1fr_auto] overflow-hidden rounded-[30px] p-4 text-white sm:p-6 md:h-[600px]"
      style={{ backgroundColor: 'var(--brand-secondary)' }}
    >
      {/* Foto: fundido entre la portada y la foto de la unidad elegida. */}
      <AnimatePresence initial={false}>
        {photo ? (
          <motion.img
            key={photo}
            src={photo}
            alt={selected ? `${singular} ${label(selected)}` : type.name}
            loading="lazy"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.6 }}
            className="absolute inset-0 -z-20 h-full w-full object-cover"
          />
        ) : null}
      </AnimatePresence>
      {!photo ? (
        <div className="absolute inset-0 -z-20 flex items-center justify-center text-white/20" aria-hidden="true">
          <BedDouble className="h-24 w-24" strokeWidth={1} />
        </div>
      ) : null}
      <div
        className="absolute inset-0 -z-10"
        aria-hidden="true"
        style={{
          background: `linear-gradient(90deg, ${tone(72)}, ${tone(12)} 65%), linear-gradient(0deg, ${tone(70)}, transparent 50%)`,
        }}
      />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <h3 className="max-w-[16ch] font-serif text-subtitle uppercase leading-tight md:text-title">{type.name}</h3>
        {features.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 md:justify-end">
            {features.map((feature) => (
              <span
                key={feature}
                className="rounded-full border border-white/50 bg-white/10 px-3 py-1 text-label backdrop-blur-sm"
              >
                {feature}
              </span>
            ))}
          </div>
        ) : null}
      </div>
      <div />

      <div className="grid items-end gap-4 md:grid-cols-[minmax(0,1fr)_minmax(320px,440px)]">
        {/* Información del tipo y de la unidad elegida */}
        <div
          className="grid max-w-[460px] gap-3 rounded-3xl border border-white/10 p-4 backdrop-blur-md sm:p-5"
          style={{ backgroundColor: tone(82) }}
        >
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-label text-white/80">
            {capacity ? (
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5" strokeWidth={1.8} />
                {capacity}
              </span>
            ) : null}
            <span>
              {unitCountLabel(type, units.length, singular)}
              {freeCount < units.length ? ` · ${freeCount} libres` : ''}
            </span>
          </div>
          {price ? (
            <p className="flex items-baseline gap-2 text-label text-white/75">
              desde
              <span className="font-serif text-subtitle" style={{ color: 'var(--brand-accent)' }}>
                {price}
              </span>
              por noche
            </p>
          ) : (
            <p className="text-label text-white/75">Consultar tarifa</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-3">
            {selected ? (
              <p className="text-label text-white/85">
                <span className="block text-body font-medium text-white">
                  {singular} {label(selected)}
                </span>
                <span title={selectedRange ? `Ocupada hasta el ${formatDay(selectedRange.check_out)}` : undefined}>
                  {selectedBusy
                    ? selectedFree
                      ? `Ocupada · reservable desde el ${formatDay(selectedFree)}`
                      : 'Ocupada · por ahora no se puede reservar'
                    : 'Disponible'}
                  {selected.floor ? ` · ${selected.floor}` : ''}
                </span>
              </p>
            ) : (
              <p className="text-label text-white/80">Elige una unidad para ver su foto y reservarla.</p>
            )}
            <button
              type="button"
              onClick={() => selected && onReserve(selected)}
              disabled={!selected || (selectedBusy && !selectedFree)}
              className="min-h-[44px] rounded-full px-5 text-label font-semibold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:bg-white/15 disabled:text-white/60"
              style={
                !selected || (selectedBusy && !selectedFree)
                  ? undefined
                  : { backgroundColor: 'var(--brand-accent)', color: 'var(--brand-secondary)' }
              }
            >
              {!selected
                ? 'Reservar'
                : selectedBusy && !selectedFree
                  ? 'No disponible'
                  : `Reservar${price ? ` · ${price}` : ''}`}
            </button>
          </div>
        </div>

        {/* Unidades */}
        <div className="grid gap-3 rounded-3xl border border-white/30 bg-white/15 p-3 backdrop-blur-lg sm:p-4">
          <div className="flex items-center justify-between gap-2 text-label">
            <span className="text-body font-medium">Unidades</span>
            <span className="flex gap-3 text-white/80">
              <span className="inline-flex items-center gap-1.5">
                <i className="inline-block h-2 w-2 rounded-full bg-emerald-300" aria-hidden="true" />
                libre
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="inline-block h-2 w-2 rounded-full bg-orange-300" aria-hidden="true" />
                ocupada
              </span>
            </span>
          </div>
          <ul className="grid max-h-[150px] grid-cols-3 gap-1.5 overflow-y-auto sm:grid-cols-4 md:max-h-[208px]">
            {units.map((unit) => {
              const busy = isBusy(unit);
              const unitFree = busy ? freeFrom(unit) : null;
              const active = unit.id === selectedId;
              return (
                <li key={unit.id}>
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedId(active ? null : unit.id)}
                    className={`grid h-full min-h-[64px] w-full content-start justify-items-center gap-1 rounded-2xl border px-1.5 py-2 transition-colors ${
                      active
                        ? 'border-white bg-white'
                        : 'border-white/30 bg-white/10 hover:bg-white/20'
                    }`}
                    style={active ? { color: 'var(--brand-secondary)' } : undefined}
                  >
                    <span className="text-body font-semibold leading-none">{label(unit)}</span>
                    <span className="inline-flex items-center gap-1 text-label opacity-85">
                      <i
                        className={`inline-block h-2 w-2 rounded-full ${busy ? 'bg-orange-300' : 'bg-emerald-300'}`}
                        aria-hidden="true"
                      />
                      {busy ? (unitFree ? `Desde ${shortDate(unitFree)}` : 'Ocupada') : 'Libre'}
                    </span>
                    {unit.image_url ? <Camera className="h-3 w-3 opacity-70" aria-label="con foto" /> : null}
                  </button>
                </li>
              );
            })}
          </ul>
          {withPhoto ? (
            <p className="inline-flex items-center gap-1.5 text-label text-white/75">
              <Camera className="h-3 w-3" aria-hidden="true" />
              tiene foto propia; las demás muestran la del tipo.
            </p>
          ) : null}
        </div>
      </div>
    </motion.article>
  );
}

interface GalleryReservationProps {
  hotelId: string;
  type: RoomTypeInventory;
  unit: RoomUnit;
  /** Día en que la unidad queda libre: se propone como fecha de ingreso. */
  from?: string | null;
  onClose: () => void;
}

/**
 * Reserva de una unidad concreta desde la galería.
 *
 * Manda al MISMO endpoint que el formulario de la home
 * (`POST /api/public/reservation`), así que la solicitud bloquea la unidad y
 * genera el aviso de recepción en RelaxPMS por el camino de siempre.
 */
function GalleryReservation({ hotelId, type, unit, from = null, onClose }: GalleryReservationProps) {
  const queryClient = useQueryClient();
  const { isAuthenticated, user } = useAuthStore();
  const isClient = isAuthenticated && user?.role === 'client';
  const { data: countries = [] } = useCountryCodes();

  const suggested = from || isoDaysFromNow(1);
  const [checkIn, setCheckIn] = useState(suggested);
  const [checkOut, setCheckOut] = useState(addDays(suggested, 2));
  const [name, setName] = useState('');
  const [countryIso, setCountryIso] = useState('');
  const [countryDial, setCountryDial] = useState('');
  const [phone, setPhone] = useState('');
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const phoneTouched = useRef(false);

  // País por defecto: Bolivia, o el primero configurado por el hotel.
  useEffect(() => {
    if (countryDial || countries.length === 0) return;
    const fallback = countries.find((country) => country.iso === 'BO') || countries[0];
    setCountryIso(fallback.iso);
    setCountryDial(fallback.dial);
  }, [countries, countryDial]);

  // Con sesión de cliente se completa nombre y teléfono; la solicitud queda
  // vinculada a la cuenta, igual que en la home.
  useEffect(() => {
    if (!isClient) return;
    let active = true;
    clientApi.me().then((result) => {
      if (!active || result.error) return;
      const client = (
        result.data as {
          client?: {
            name?: string;
            phone?: string | null;
            country_iso?: string | null;
            country_dial?: string | null;
          };
        } | null
      )?.client;
      if (!client) return;
      setName((current) => current || client.name || '');
      if (phoneTouched.current) return;
      const matched = countries.find(
        (country) =>
          (client.country_iso && country.iso === client.country_iso) ||
          (client.country_dial && country.dial === client.country_dial)
      );
      const dial = client.country_dial || matched?.dial || countryDial;
      const digits = (client.phone || '').replace(/\D/g, '');
      const dialDigits = (dial || '').replace(/\D/g, '');
      if (dial) setCountryDial(dial);
      setCountryIso(client.country_iso || matched?.iso || countryIso);
      setPhone(dialDigits && digits.startsWith(dialDigits) ? digits.slice(dialDigits.length) : digits);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isClient, countries.length]);

  const unitLabel = roomUnitLabel(type, unit);

  const submit = useCallback(
    async (event: React.FormEvent) => {
      event.preventDefault();
      if (!hotelId) {
        toast.error('El hotel todavía no está configurado');
        return;
      }
      if (checkOut <= checkIn) {
        toast.error('La fecha de salida debe ser posterior a la de ingreso');
        return;
      }
      if (phone.replace(/\D/g, '').length < 6) {
        toast.error('Ingresá un número de celular válido');
        return;
      }
      setSubmitting(true);
      const { error } = await bookingApi.create({
        hotel_id: hotelId,
        guest_name: name.trim(),
        guest_phone: `${countryDial} ${phone}`.trim(),
        check_in: checkIn,
        check_out: checkOut,
        adults,
        children_count: children,
        room_type: type.name,
        room_unit: unitLabel,
        message: message.trim(),
      });
      setSubmitting(false);
      if (error) {
        toast.error(error);
        // Otra persona pudo tomarla mientras el formulario estaba abierto.
        queryClient.invalidateQueries({ queryKey: ['roomAvailability'] });
        return;
      }
      queryClient.invalidateQueries({ queryKey: ['roomAvailability'] });
      toast.success('Solicitud enviada. El hotel se va a contactar con vos.');
      setSent(true);
    },
    [
      hotelId, checkIn, checkOut, name, countryDial, phone, adults, children, message,
      type.name, unitLabel, queryClient,
    ]
  );

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-6">
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl"
        role="dialog"
        aria-modal="true"
        aria-label={`Reservar ${unitLabel}`}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-label font-medium uppercase tracking-[0.25em] text-gray-400">Reservar</p>
            <h3 className="mt-1 font-serif text-subtitle text-gray-900">{type.name}</h3>
            <p className="mt-1 text-label text-gray-500">
              {unitLabel}{unit.floor ? ` · ${unit.floor}` : ''}
              {type.price ? ` · Bs. ${type.price.toLocaleString('es-BO', { maximumFractionDigits: 0 })} por noche` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-full p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {sent ? (
          <div className="mt-6 rounded-2xl border border-green-200 bg-green-50 p-5">
            <p className="text-label font-medium uppercase tracking-[0.25em] text-green-700">Solicitud recibida</p>
            <p className="mt-2 text-label text-gray-700">
              Guardamos tu pedido para {unitLabel} del {formatDay(checkIn)} al {formatDay(checkOut)}.
              Te la apartamos mientras recepción la revisa. La disponibilidad puede cambiar a último
              momento (por ejemplo, si un huésped extiende su estadía), así que te escribiremos por
              WhatsApp para confirmarla.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-4 w-full rounded-lg bg-gray-900 px-4 py-3 text-label font-semibold uppercase tracking-wider text-white hover:bg-gray-800"
            >
              Cerrar
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-4">
            {from && from > hotelToday() ? (
              <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-label text-amber-900">
                Esta habitación se libera el {formatDay(from)}. Puedes reservarla desde esa fecha; recepción te
                confirmará que esté lista.
              </p>
            ) : from ? (
              <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-label text-amber-900">
                Esta habitación se libera hoy. Puedes reservarla desde hoy; recepción te confirmará que esté lista.
              </p>
            ) : null}
            <div className="grid grid-cols-2 gap-3">
              <label className="text-label text-gray-700">
                <span className="mb-2 block font-medium">Fecha ingreso *</span>
                <input
                  type="date"
                  required
                  value={checkIn}
                  min={isoDaysFromNow(0)}
                  onChange={(event) => setCheckIn(event.target.value)}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-gray-900 focus:border-gray-900 focus:outline-none"
                />
              </label>
              <label className="text-label text-gray-700">
                <span className="mb-2 block font-medium">Fecha salida *</span>
                <input
                  type="date"
                  required
                  value={checkOut}
                  min={checkIn || isoDaysFromNow(0)}
                  onChange={(event) => setCheckOut(event.target.value)}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-gray-900 focus:border-gray-900 focus:outline-none"
                />
              </label>
            </div>

            <label className="block text-label text-gray-700">
              <span className="mb-2 block font-medium">Nombre completo *</span>
              <input
                type="text"
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Tu nombre"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-gray-900 focus:border-gray-900 focus:outline-none"
              />
            </label>

            <div className="text-label text-gray-700">
              <span className="mb-2 block font-medium">Teléfono *</span>
              <CountryPhoneInput
                countries={countries}
                iso={countryIso}
                dial={countryDial}
                phone={phone}
                onCountryChange={(country) => {
                  setCountryIso(country.iso);
                  setCountryDial(country.dial);
                }}
                onPhoneChange={(value) => {
                  phoneTouched.current = true;
                  setPhone(value);
                }}
                placeholder="Número de celular"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="text-label text-gray-700">
                <span className="mb-2 block font-medium">Adultos</span>
                <select
                  value={adults}
                  onChange={(event) => setAdults(Number(event.target.value))}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-gray-900 focus:border-gray-900 focus:outline-none"
                >
                  {Array.from({ length: 8 }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </label>
              <label className="text-label text-gray-700">
                <span className="mb-2 block font-medium">Niños</span>
                <select
                  value={children}
                  onChange={(event) => setChildren(Number(event.target.value))}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-gray-900 focus:border-gray-900 focus:outline-none"
                >
                  {Array.from({ length: 7 }, (_, i) => i).map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block text-label text-gray-700">
              <span className="mb-2 block font-medium">Mensaje</span>
              <textarea
                rows={2}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="Solicitudes especiales..."
                className="w-full resize-none rounded-lg border border-gray-200 px-3 py-2 text-gray-900 focus:border-gray-900 focus:outline-none"
              />
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-gray-900 px-4 py-3 text-label font-semibold uppercase tracking-wider text-white transition-colors hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? 'Enviando...' : 'Enviar solicitud'}
            </button>
            <p className="text-center text-label text-gray-400">
              Apartamos la habitación para ti en cuanto envías la solicitud. La disponibilidad puede
              cambiar a último momento (por ejemplo, si un huésped extiende su estadía), así que recepción
              te escribirá por WhatsApp para confirmarla.
            </p>
          </form>
        )}
      </motion.div>
    </div>
  );
}

export default function GalleryPage() {
  const { data: hotels } = useHotels();
  const hotelList = (Array.isArray(hotels) ? hotels : []) as Hotel[];
  const hotelId = hotelList[0]?.id || '';
  const { data: typesData, isLoading: typesLoading } = useRoomTypes(hotelId);
  const { data: unitsData, isLoading: unitsLoading } = useRoomUnits(hotelId);
  const { data: configsData = [] } = useHotelConfig(hotelId);

  const types = (Array.isArray(typesData) ? typesData : []) as RoomTypeInventory[];
  const units = (Array.isArray(unitsData) ? unitsData : []) as RoomUnit[];
  const configs = (Array.isArray(configsData) ? configsData : []) as Array<{ key: string; value: string }>;

  const showNumbers = getConfigValue(configs, 'gallery_unit_numbers', 'show') !== 'hide';
  // Encabezado editable desde el panel flotante (sección «Encabezado»).
  const galleryTitle = getConfigValue(configs, 'gallery_title', 'Galería');
  const galleryDescription = getConfigValue(
    configs,
    'gallery_description',
    'Conoce nuestras habitaciones y departamentos. Elegí un tipo para ver sus unidades disponibles.'
  );
  const [reserving, setReserving] = useState<{ typeId: string; unitId: string } | null>(null);
  const isLoading = typesLoading || unitsLoading;

  /*
   * Ocupación de TODAS las unidades en una ventana amplia (hoy → +90 días).
   * La galería no pregunta fechas antes de reservar, así que muestra la unidad
   * como ocupada si tiene cualquier estadía en ese rango, con las fechas
   * tomadas a la vista. Al reservar se elige el rango exacto, y el servidor
   * vuelve a rechazar cualquier choque de fechas.
   */
  const today = hotelToday();
  const horizon = addDays(today, 90);
  const { data: availability } = useRoomAvailabilityRanges(hotelId, today, horizon, true);
  const ranges = availability?.ranges ?? [];
  const occupiedLabels = availability?.rooms ?? [];

  const occupiedByUnit = useCallback(
    (type: RoomTypeInventory, unit: RoomUnit) =>
      ranges.filter((range) => range.room_type === `${type.name} · ${roomUnitLabel(type, unit)}`),
    [ranges]
  );

  /*
   * La unidad ocupada se sabe siempre (`rooms`), pero las fechas solo llegan
   * con sesión de personal: el servidor no las manda a visitantes ni a
   * clientes registrados.
   */
  /*
   * «Ocupada» es el estado de HOY, no «tiene alguna estadía en los próximos
   * 90 días»: una unidad libre hoy y reservada para el 20 se muestra libre (el
   * servidor rechaza igual las fechas que choquen). Una estadía que sale hoy
   * sigue contando como ocupada, con su día de liberación.
   */
  const busyNow = availability?.now.busy ?? occupiedLabels;
  const isBusy = useCallback(
    (type: RoomTypeInventory, unit: RoomUnit) =>
      busyNow.includes(`${type.name} · ${roomUnitLabel(type, unit)}`),
    [busyNow]
  );

  /*
   * Día en que cada unidad tomada vuelve a estar libre: lo que permite reservar
   * hacia adelante sin publicar el rango de la estadía en curso.
   */
  const freeFromLabels = new Map<string, string | null>(
    (availability?.now.freeFrom ?? []).map((item) => [item.room_type, item.free_from])
  );
  const freeFromOf = (type: RoomTypeInventory, unit: RoomUnit): string | null =>
    freeFromLabels.get(`${type.name} · ${roomUnitLabel(type, unit)}`) ?? null;

  const unitsByType = useMemo(() => {
    const map = new Map<string, RoomUnit[]>();
    units.forEach((unit) => {
      if (!map.has(unit.tipo_id)) map.set(unit.tipo_id, []);
      map.get(unit.tipo_id)!.push(unit);
    });
    return map;
  }, [units]);

  const reservingType = reserving
    ? types.find((type) => type.id === reserving.typeId) ?? null
    : null;
  const reservingUnit = reservingType
    ? (unitsByType.get(reservingType.id) || []).find((unit) => unit.id === reserving?.unitId) ?? null
    : null;

  const sections = useMemo(
    () =>
      SECTIONS.map((section) => ({
        ...section,
        types: types.filter((type) => type.grupo === section.id && (unitsByType.get(type.id)?.length || 0) > 0),
      })).filter((section) => section.types.length > 0),
    [types, unitsByType]
  );

  return (
    <div className="min-h-screen bg-white pb-16">
      <PageHeader
        title={galleryTitle}
        description={galleryDescription}
        imageKey="gallery_header_image"
        next={{ to: '/promociones', label: 'Ir a Promociones', ring: 'VER PROMOCIONES · VER PROMOCIONES · ' }}
      />
      <div className="container-wide mt-28">

        {isLoading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
            <span className="ml-3 text-gray-500">Cargando habitaciones...</span>
          </div>
        ) : sections.length === 0 ? (
          <div className="py-20 text-center">
            <p className="text-body text-gray-400">Próximamente publicaremos nuestras habitaciones y departamentos.</p>
          </div>
        ) : (
          <div className="space-y-16">
            {sections.map((section) => {
              const totalUnits = section.types.reduce(
                (sum, type) => sum + (unitsByType.get(type.id)?.length || 0),
                0
              );
              return (
                <section key={section.id} id={section.id} className="scroll-mt-28">
                  <motion.div
                    initial={{ opacity: 0, y: 16 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.5 }}
                    className="mb-7 flex flex-wrap items-end justify-between gap-4"
                  >
                    <div className="flex items-center gap-4">
                      <span
                        className="inline-flex h-12 w-12 items-center justify-center rounded-2xl text-white"
                        style={{ backgroundColor: 'var(--brand-secondary)' }}
                      >
                        <section.Icon className="h-5 w-5" strokeWidth={1.6} />
                      </span>
                      <div>
                        <h2 className="font-serif text-subtitle text-gray-900">{section.label}</h2>
                        <p className="mt-1 max-w-xl text-label text-gray-500">{section.description}</p>
                      </div>
                    </div>
                    <span className="rounded-full bg-gray-50 px-3 py-1 text-label font-medium uppercase tracking-[0.2em] text-gray-500">
                      {section.types.length} {section.types.length === 1 ? 'tipo' : 'tipos'} · {totalUnits}{' '}
                      {section.id === 'habitacion' ? 'habitaciones' : 'departamentos'}
                    </span>
                  </motion.div>

                  {/* Una tarjeta por tipo, de alto fijo, con sus unidades dentro. */}
                  <div className="space-y-5">
                    {section.types.map((type) => (
                      <TypeViewer
                        key={type.id}
                        type={type}
                        units={unitsByType.get(type.id) || []}
                        singular={section.singular}
                        showNumbers={showNumbers}
                        occupiedByUnit={(unit) => occupiedByUnit(type, unit)}
                        isBusy={(unit) => isBusy(type, unit)}
                        freeFrom={(unit) => freeFromOf(type, unit)}
                        onReserve={(unit) => setReserving({ typeId: type.id, unitId: unit.id })}
                      />
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}

      </div>

      {reservingType && reservingUnit ? (
        <GalleryReservation
          hotelId={hotelId}
          type={reservingType}
          unit={reservingUnit}
          from={freeFromOf(reservingType, reservingUnit)}
          onClose={() => setReserving(null)}
        />
      ) : null}
    </div>
  );
}
