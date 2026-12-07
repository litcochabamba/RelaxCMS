import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { BadgeCheck, ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import { useHotelDataStore } from '../../store/hotelStore';
import { useAuthStore } from '../../store/authStore';
import { bookingApi, clientApi } from '../../api/client';
import CountryPhoneInput from '../common/CountryPhoneInput';
import { generateWhatsAppUrl, prepareWhatsApp } from '../../utils/helpers';
import { useCountryCodes } from '../../hooks/useCountryCodes';
import {
  useHotels,
  useHotelConfig,
  useRoomAvailabilityRanges,
  useRoomTypes,
  useRoomUnits,
} from '../../hooks/useQueries';
import type { RoomTypeInventory, RoomUnit } from '../../types';
import { StatusLegend, tone, UnitTile } from '../gallery/UnitTile';

/*
 * «Reserva una habitación» (Inicio): la foto del tipo —o de la unidad elegida—
 * ocupa todo el alto a la izquierda, con el tipo arriba y las habitaciones
 * abajo. A la derecha, el pase en color --surface reúne fechas, huéspedes,
 * datos y el envío. Su mitad de abajo (datos y envío) toma los colores del
 * aviso que va justo debajo (`foot`), si lo hay, para que se unan.
 *
 * Las reglas son las de siempre: la ocupación se consulta para las noches
 * pedidas; una unidad ocupada con fecha de liberación se puede elegir y la
 * llegada pasa a ese día (se conservan las noches); una sin fecha no se puede
 * elegir. El servidor vuelve a revisar todo al enviar.
 */

function unitNumber(name: string) {
  return name
    .replace(/^dep\.?\s*/i, '')
    .replace(/^n[.º°]?\s*/i, '')
    .replace(/^\./, '')
    .trim();
}

// Rótulo con el que se guarda la unidad en `reservas.room_type`
// ("Matrimonial VIP · Habitación 07"). Debe coincidir con el del servidor.
function roomUnitLabel(type: RoomTypeInventory, unit: RoomUnit) {
  const prefix = type.grupo === 'departamento' ? 'Departamento' : 'Habitación';
  return `${prefix} ${unitNumber(unit.name)}`.trim();
}

function formatDay(value: string): string {
  const [year, month, day] = value.split('-');
  return year && month && day ? `${day}/${month}/${year}` : value;
}

function addDays(date: string, days: number): string {
  const time = Date.parse(`${date}T00:00:00Z`);
  return Number.isNaN(time) ? date : new Date(time + days * 86_400_000).toISOString().slice(0, 10);
}

const WEEKDAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const weekday = (date: string) => WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()] ?? '';

/** Hoy en La Paz, no en UTC: desde las 20:00 de Bolivia UTC ya es mañana. */
function hotelToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/La_Paz',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function getConfigValue(configs: any[], key: string, fallback: string): string {
  const item = configs.find(c => c.key === key);
  return item?.value || fallback;
}

const MAX_NIGHTS = 30;

/** Contador − n + del pase. */
function Stepper({
  value,
  min,
  max,
  label,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  label: string;
  onChange: (next: number) => void;
}) {
  const button =
    'grid h-10 w-10 place-items-center rounded-full border border-gray-300 text-gray-900 transition-colors hover:bg-gray-100 disabled:opacity-40';
  return (
    <span className="inline-flex items-center gap-3">
      <button
        type="button"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        aria-label={`Menos ${label}`}
        className={button}
      >
        <Minus className="h-4 w-4" />
      </button>
      <span className="min-w-[1.25rem] text-center text-body text-gray-900" aria-live="polite">
        {value}
      </span>
      <button
        type="button"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        aria-label={`Más ${label}`}
        className={button}
      >
        <Plus className="h-4 w-4" />
      </button>
    </span>
  );
}

/** Celda del pase (2 × 2): rótulo arriba y control abajo. */
const CELL = 'grid content-start gap-1 text-label text-gray-500';
const FIELD =
  'w-full rounded-lg border border-gray-200 bg-white h-12 px-3 text-body text-gray-900 placeholder:text-gray-400 focus:border-gray-900 focus:outline-none';

/** Franja oscura sobre la foto, del color del tema. */
const SCRIM = { backgroundColor: tone(72) };

/** Colores del aviso o la cinta que va justo debajo de la sección. */
export interface BookingFoot {
  bg: string;
  fg: string;
}

export default function BookingSection({ foot = null }: { foot?: BookingFoot | null }) {
  const queryClient = useQueryClient();
  const { whatsapp, hotelId } = useHotelDataStore();
  const { data: hotels } = useHotels();
  const actualHotelId = hotels?.[0]?.id || hotelId || '';
  const { data: configs = [] } = useHotelConfig(actualHotelId);
  const { data: typesData = [] } = useRoomTypes(actualHotelId);
  const { data: unitsData = [] } = useRoomUnits(actualHotelId);

  const roomTypes = (Array.isArray(typesData) ? typesData : []) as RoomTypeInventory[];
  const units = (Array.isArray(unitsData) ? unitsData : []) as RoomUnit[];
  const availableTypes = roomTypes.filter((type) => units.some((unit) => unit.tipo_id === type.id));

  const today = hotelToday();
  const [form, setForm] = useState({
    nombre: '',
    adultos: 2,
    ninos: 0,
    fechaIngreso: today,
    noches: 2,
    habitacion: '',
    mensaje: '',
  });
  const [typeIndex, setTypeIndex] = useState(0);
  /** La llegada se movió al día en que se libera la unidad elegida. */
  const [moved, setMoved] = useState(false);
  const fechaSalida = addDays(form.fechaIngreso, form.noches);

  const { isAuthenticated, user } = useAuthStore();
  const isClient = isAuthenticated && user?.role === 'client';

  // País y número se guardan por separado para poder precargar los del cliente
  // y enviar el teléfono completo (+591…) al hotel.
  const { data: countries = [] } = useCountryCodes();
  const [countryIso, setCountryIso] = useState('');
  const [countryDial, setCountryDial] = useState('');
  const [phoneLocal, setPhoneLocal] = useState('');
  const [prefilled, setPrefilled] = useState(false);
  // Datos de la cuenta que se usan para precargar; el número se arma recién
  // cuando se conocen el país y el código de área.
  const clientPrefill = useRef<{
    name?: string;
    phone?: string | null;
    country_iso?: string | null;
    country_dial?: string | null;
  } | null>(null);
  const [prefillVersion, setPrefillVersion] = useState(0);
  const [phoneTouched, setPhoneTouched] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState<{ name: string; when: string; type: string; waUrl: string } | null>(
    null
  );

  useEffect(() => {
    if (typeIndex >= availableTypes.length) setTypeIndex(0);
  }, [typeIndex, availableTypes.length]);

  const selectedType = availableTypes[typeIndex] || null;
  const typeUnits = useMemo(
    () =>
      selectedType
        ? units
            .filter((unit) => unit.tipo_id === selectedType.id)
            .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'es', { numeric: true }))
        : [],
    [selectedType, units]
  );
  const guests = form.adultos + form.ninos;
  const capacity = selectedType ? selectedType.max_capacity || selectedType.min_capacity || 1 : 1;
  const fits = guests <= capacity;

  // Ocupación de las noches pedidas: una unidad ocupada esta semana pero libre
  // en la fecha elegida tiene que poder reservarse, igual que en el PMS.
  const { data: availability } = useRoomAvailabilityRanges(actualHotelId, form.fechaIngreso, fechaSalida);
  const occupied = new Set(availability?.rooms ?? []);
  const freeFromMap = new Map((availability?.freeFrom ?? []).map((item) => [item.room_type, item.free_from]));
  const unitState = (unit: RoomUnit) => {
    if (!selectedType) return { busy: false, freeFrom: null as string | null };
    const key = `${selectedType.name} · ${roomUnitLabel(selectedType, unit)}`;
    const busy = occupied.has(key);
    return { busy, freeFrom: busy ? freeFromMap.get(key) ?? null : null };
  };
  const freeCount = typeUnits.filter((unit) => !unitState(unit).busy).length;

  const selectedUnit = selectedType
    ? typeUnits.find((unit) => roomUnitLabel(selectedType, unit) === form.habitacion) ?? null
    : null;
  // Foto: la de la unidad elegida; si no, la del tipo; si no, la primera unidad con foto.
  const photo =
    selectedUnit?.image_url ||
    selectedType?.image_url ||
    typeUnits.find((unit) => unit.image_url)?.image_url ||
    null;

  const changeType = (step: number) => {
    if (availableTypes.length === 0) return;
    setTypeIndex((index) => (index + step + availableTypes.length) % availableTypes.length);
    setForm((current) => ({ ...current, habitacion: '' }));
    setMoved(false);
  };

  /** Elegir una unidad ocupada con fecha mueve la llegada a ese día y conserva las noches. */
  const pickUnit = (unit: RoomUnit) => {
    if (!selectedType) return;
    const label = roomUnitLabel(selectedType, unit);
    if (form.habitacion === label) {
      setForm((current) => ({ ...current, habitacion: '' }));
      setMoved(false);
      return;
    }
    const state = unitState(unit);
    if (state.busy && state.freeFrom) {
      setForm((current) => ({ ...current, habitacion: label, fechaIngreso: state.freeFrom as string }));
      setMoved(true);
      return;
    }
    setForm((current) => ({ ...current, habitacion: label }));
    setMoved(false);
  };

  // País por defecto para huéspedes nuevos: el primero configurado en el panel.
  useEffect(() => {
    if (countryDial || countries.length === 0) return;
    const fallback = countries.find((country) => country.iso === 'BO') || countries[0];
    setCountryIso(fallback.iso);
    setCountryDial(fallback.dial);
  }, [countries, countryDial]);

  // Si hay sesión de cliente, se completan nombre, celular y país con los de la
  // cuenta para que la solicitud quede vinculada sin volver a escribirlos.
  useEffect(() => {
    if (!isClient || !isAuthenticated) return;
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
      clientPrefill.current = client;
      setForm((current) => ({ ...current, nombre: current.nombre || client.name || '' }));
      setPrefilled(true);
      setPrefillVersion((version) => version + 1);
    });
    return () => {
      active = false;
    };
  }, [isClient, isAuthenticated]);

  // El teléfono guardado incluye el código de área; se separa para mostrarlo
  // junto al país. Si el cliente todavía no tocó el campo, se recalcula cuando
  // terminan de cargar los países.
  useEffect(() => {
    const client = clientPrefill.current;
    if (!client || phoneTouched) return;

    const matched = countries.find(
      (country) =>
        (client.country_iso && country.iso === client.country_iso) ||
        (client.country_dial && country.dial === client.country_dial)
    );
    const dial = client.country_dial || matched?.dial || countryDial;
    if (!dial) return;

    const digits = (client.phone || '').replace(/\D/g, '');
    const dialDigits = dial.replace(/\D/g, '');
    setCountryDial(dial);
    setCountryIso(client.country_iso || matched?.iso || countryIso);
    setPhoneLocal(
      dialDigits && digits.startsWith(dialDigits) ? digits.slice(dialDigits.length) : digits
    );
  }, [prefillVersion, countries, countryDial, countryIso, phoneTouched]);

  const ready =
    Boolean(selectedType && form.habitacion) &&
    fits &&
    form.nombre.trim().length > 1 &&
    phoneLocal.replace(/\D/g, '').length >= 6;
  const missing = !form.habitacion
    ? 'Elige una habitación'
    : !fits
      ? 'Elige un tipo para tu grupo'
      : 'Escribe tu nombre y celular';

  const whatsappMessage = () =>
    [
      'Hola, acabo de enviar una solicitud de reserva desde la página.',
      '',
      `Nombre: ${form.nombre}`,
      `Celular: ${countryDial} ${phoneLocal}`.trim(),
      `Habitación: ${selectedType?.name ?? ''} · ${form.habitacion}`,
      `Llegada: ${formatDay(form.fechaIngreso)}`,
      `Salida: ${formatDay(fechaSalida)}`,
      `Adultos: ${form.adultos} · Niños: ${form.ninos}`,
      form.mensaje.trim() ? `Mensaje: ${form.mensaje.trim()}` : '',
    ]
      .filter((line, index) => line || index === 1)
      .join('\n');

  const submit = async () => {
    if (!actualHotelId || !selectedType) {
      toast.error('El hotel todavía no está configurado');
      return;
    }
    if (!ready || submitting) return;
    if (occupied.has(`${selectedType.name} · ${form.habitacion}`)) {
      toast.error('Esa habitación ya está reservada en esas fechas. Elige otra.');
      return;
    }

    // WhatsApp se prepara dentro del clic: al terminar el envío se abre el chat
    // con el pedido (app en celular, WhatsApp Web en computadora).
    const wa = whatsapp ? prepareWhatsApp() : null;
    setSubmitting(true);
    const { error } = await bookingApi.create({
      hotel_id: actualHotelId,
      guest_name: form.nombre,
      guest_phone: `${countryDial} ${phoneLocal}`.trim(),
      check_in: form.fechaIngreso,
      check_out: fechaSalida,
      adults: form.adultos,
      children_count: form.ninos,
      room_type: selectedType.name,
      room_unit: form.habitacion,
      message: form.mensaje,
    });
    setSubmitting(false);

    if (error) {
      wa?.cancel();
      toast.error(error);
      return;
    }

    const waUrl = generateWhatsAppUrl(whatsapp, whatsappMessage());
    wa?.open(waUrl);
    setSent({
      name: form.nombre,
      when: `${formatDay(form.fechaIngreso)} → ${formatDay(fechaSalida)}`,
      type: `${selectedType.name} · ${form.habitacion}`,
      // Por si la persona cerró el chat: el formulario se limpia a continuación.
      waUrl,
    });
    toast.success('Solicitud enviada. Te abrimos WhatsApp con tu pedido.');
    // La unidad recién reservada debe aparecer ocupada si se consulta de nuevo.
    queryClient.invalidateQueries({ queryKey: ['roomAvailability'] });
    setForm({ nombre: '', adultos: 2, ninos: 0, fechaIngreso: hotelToday(), noches: 2, habitacion: '', mensaje: '' });
    setMoved(false);
    clientPrefill.current = null;
    setPhoneLocal('');
    setPrefilled(false);
    setPhoneTouched(false);
  };

  const price = selectedType?.price ?? null;
  const total = price ? price * form.noches : null;
  const money = (value: number) => `Bs. ${value.toLocaleString('es-BO', { maximumFractionDigits: 0 })}`;

  const title = getConfigValue(configs, 'booking_title', 'Reserva una habitación').replace(/<br\s*\/?>|\n/g, ' ');
  const description = getConfigValue(
    configs,
    'booking_description',
    'Consulta la disponibilidad. Te apartamos la habitación al enviar la solicitud y recepción te confirma por WhatsApp.'
  );

  return (
    <section
      id="reservar"
      aria-labelledby="reservar-titulo"
      className="grid min-h-[100svh] bg-white text-gray-900 lg:h-[100svh] lg:grid-cols-[minmax(0,1fr)_420px]"
    >
      {/* Título y texto: para lectores de pantalla y para los enlaces a #reservar. */}
      <div className="sr-only">
        <h2 id="reservar-titulo">{title}</h2>
        <p>{description}</p>
      </div>

      {/* ── Foto: ocupa todo el alto, solo a la izquierda del pase ── */}
      <div
        className="relative isolate flex min-h-[560px] flex-col justify-between gap-6 overflow-hidden p-5 text-white sm:p-8 lg:p-10"
        style={{ backgroundColor: 'var(--brand-secondary)' }}
      >
        <AnimatePresence initial={false}>
          {photo ? (
            <motion.img
              key={photo}
              src={photo}
              alt=""
              loading="lazy"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.6 }}
              className="absolute inset-0 -z-10 h-full w-full object-cover"
            />
          ) : null}
        </AnimatePresence>

        {/* Tipo y flechas */}
        <div className="flex items-start justify-between gap-4">
          {selectedType ? (
            <div className="rounded-lg px-5 py-4" style={SCRIM}>
              <h3 className="font-serif text-subtitle leading-tight">{selectedType.name}</h3>
              <p className="mt-1 text-label text-white/85">
                Hasta {capacity} {capacity === 1 ? 'persona' : 'personas'}
                {price ? ` · ${money(price)} por noche` : ''} · {freeCount}{' '}
                {freeCount === 1 ? 'libre' : 'libres'} para tus fechas
              </p>
            </div>
          ) : (
            <p className="rounded-lg px-5 py-4 text-body" style={SCRIM}>
              Próximamente publicaremos nuestras habitaciones.
            </p>
          )}
          {availableTypes.length > 1 ? (
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                onClick={() => changeType(-1)}
                aria-label="Tipo anterior"
                className="grid h-11 w-11 place-items-center rounded-full border border-white/60 hover:bg-white/15"
                style={SCRIM}
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => changeType(1)}
                aria-label="Tipo siguiente"
                className="grid h-11 w-11 place-items-center rounded-full border border-white/60 hover:bg-white/15"
                style={SCRIM}
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          ) : null}
        </div>

        {/* Habitaciones */}
        {selectedType && !fits ? (
          <p className="rounded-lg p-5 text-body" style={SCRIM}>
            Este tipo es para hasta {capacity} {capacity === 1 ? 'persona' : 'personas'} y son {guests}: pasa al
            siguiente con la flecha.
          </p>
        ) : selectedType ? (
          <div className="-mx-5 -mb-5 grid gap-3 p-5 sm:-mx-8 sm:-mb-8 sm:px-8 lg:-mx-10 lg:-mb-10 lg:px-10 lg:pb-8" style={SCRIM}>
            <div className="flex flex-wrap items-center justify-between gap-2 text-label">
              <span className="text-white/85">Elige tu habitación</span>
              <StatusLegend />
            </div>
            <ul className="grid max-h-[220px] grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-5 xl:grid-cols-9">
              {typeUnits.map((unit) => {
                const state = unitState(unit);
                const label = roomUnitLabel(selectedType, unit);
                return (
                  <li key={unit.id}>
                    <UnitTile
                      label={unitNumber(unit.name)}
                      busy={state.busy}
                      freeFrom={state.freeFrom}
                      hasPhoto={Boolean(unit.image_url)}
                      active={form.habitacion === label}
                      disabled={state.busy && !state.freeFrom}
                      onClick={() => pickUnit(unit)}
                    />
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
      </div>

      {/* ── Pase: color --surface; el pie toma el color del aviso de abajo ── */}
      <aside className="flex flex-col lg:min-h-0 lg:overflow-y-auto" aria-live="polite">
        {sent ? (
          <div className="grid gap-4 p-6 sm:p-8 lg:p-10">
            <p className="text-label text-gray-500">Solicitud recibida</p>
            <h3 className="font-serif text-subtitle">Gracias, {sent.name}</h3>
            <dl className="grid gap-3 text-label">
              <div className="grid gap-0.5">
                <dt className="text-gray-500">Habitación</dt>
                <dd className="text-body">{sent.type}</dd>
              </div>
              <div className="grid gap-0.5">
                <dt className="text-gray-500">Fechas</dt>
                <dd className="text-body">{sent.when}</dd>
              </div>
            </dl>
            <p className="text-label leading-relaxed text-gray-600">
              Te apartamos la habitación mientras recepción la revisa. La disponibilidad puede cambiar a último
              momento (por ejemplo, si un huésped extiende su estadía), así que recepción te confirmará por
              WhatsApp.
              {isClient ? ' Quedó asociada a tu cuenta: puedes seguirla desde Mi cuenta.' : ''}
            </p>
            <a
              href={sent.waUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[48px] items-center justify-center rounded-full px-6 text-body text-white"
              style={{ backgroundColor: 'var(--brand-secondary)' }}
            >
              Seguir por WhatsApp
            </a>
            <button
              type="button"
              onClick={() => setSent(null)}
              className="min-h-[44px] rounded-full border border-gray-300 px-6 text-body text-gray-700 hover:bg-gray-100"
            >
              Hacer otra solicitud
            </button>
          </div>
        ) : (
          <>
          <div className="grid gap-4 p-6 sm:p-8 lg:py-6">
            <p className="font-serif text-subtitle">Pase de solicitud</p>

            <div className="grid grid-cols-2 gap-x-6 gap-y-4">
              <label className={CELL}>
                Llegada
                <input
                  type="date"
                  value={form.fechaIngreso}
                  min={today}
                  onChange={(event) => {
                    if (!event.target.value) return;
                    setForm((current) => ({ ...current, fechaIngreso: event.target.value, habitacion: '' }));
                    setMoved(false);
                  }}
                  className="h-10 bg-transparent text-body text-gray-900 focus:outline-none"
                />
              </label>
              <div className={CELL}>
                Noches
                <Stepper
                  value={form.noches}
                  min={1}
                  max={MAX_NIGHTS}
                  label="noches"
                  onChange={(noches) => {
                    setForm((current) => ({ ...current, noches, habitacion: '' }));
                    setMoved(false);
                  }}
                />
              </div>
              <div className={CELL}>
                Adultos
                <Stepper
                  value={form.adultos}
                  min={1}
                  max={8}
                  label="adultos"
                  onChange={(adultos) => setForm((current) => ({ ...current, adultos }))}
                />
              </div>
              <div className={CELL}>
                Niños
                <Stepper
                  value={form.ninos}
                  min={0}
                  max={6}
                  label="niños"
                  onChange={(ninos) => setForm((current) => ({ ...current, ninos }))}
                />
              </div>
            </div>

            <div className="flex items-baseline justify-between gap-4 border-t border-gray-200 pt-4">
              <p className="text-label text-gray-500">
                {form.habitacion || 'Sin habitación'} · sale {weekday(fechaSalida)} {formatDay(fechaSalida)}
              </p>
              <p className="shrink-0 text-body">{total ? money(total) : 'A consultar'}</p>
            </div>
            {moved ? (
              <p className="text-label text-amber-700">
                Estaba ocupada: se libera el {formatDay(form.fechaIngreso)}, tu pase ya tiene esa llegada.
                Recepción te confirmará que esté lista.
              </p>
            ) : null}

          </div>
          <div
            className={`grid flex-1 content-start gap-3 p-6 sm:p-8 lg:py-6 ${foot ? '' : 'pt-0 sm:pt-0 lg:pt-0 text-gray-500'}`}
            style={foot ? { backgroundColor: foot.bg, color: foot.fg } : undefined}
          >
            {prefilled ? (
              <p className="flex items-center gap-2 text-label">
                <BadgeCheck className="h-4 w-4 shrink-0" />
                Cargamos tus datos desde tu cuenta.
              </p>
            ) : null}
            <label className="grid gap-1 text-label">
              Nombre completo
              <input
                type="text"
                value={form.nombre}
                onChange={(event) => setForm((current) => ({ ...current, nombre: event.target.value }))}
                placeholder="Tu nombre"
                autoComplete="name"
                className={FIELD}
              />
            </label>
            <div className="grid gap-1 text-label">
              Celular (WhatsApp)
              <CountryPhoneInput
                countries={countries}
                iso={countryIso}
                dial={countryDial}
                phone={phoneLocal}
                onCountryChange={(country) => {
                  setCountryIso(country.iso);
                  setCountryDial(country.dial);
                }}
                onPhoneChange={(value) => {
                  setPhoneLocal(value);
                  setPhoneTouched(true);
                }}
                placeholder="Número de celular"
                className="h-12"
                showCountryName={false}
                dropUp
              />
            </div>
            <label className="grid gap-1 text-label">
              Mensaje (opcional)
              <input
                type="text"
                value={form.mensaje}
                onChange={(event) => setForm((current) => ({ ...current, mensaje: event.target.value }))}
                placeholder="Solicitudes especiales…"
                className={FIELD}
              />
            </label>

            <button
              type="button"
              onClick={() => void submit()}
              disabled={!ready || submitting}
              className="h-12 rounded-full px-6 text-body text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:!bg-gray-200 disabled:text-gray-500"
              style={{ backgroundColor: 'var(--brand-secondary)' }}
            >
              {submitting ? 'Enviando…' : ready ? 'Enviar solicitud' : missing}
            </button>
            <p className="text-label leading-relaxed opacity-90">
              Te la apartamos al enviar. La disponibilidad puede cambiar a último momento; recepción te confirmará por WhatsApp.
            </p>
          </div>
          </>
        )}
        {sent && foot ? <div className="flex-1" aria-hidden="true" style={{ backgroundColor: foot.bg }} /> : null}
      </aside>
    </section>
  );
}
