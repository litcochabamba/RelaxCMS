import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, BadgeCheck, ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import { useHotelDataStore } from '../../store/hotelStore';
import { useAuthStore } from '../../store/authStore';
import { bookingApi, clientApi } from '../../api/client';
import CountryPhoneInput from '../common/CountryPhoneInput';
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
 * «Reserva una habitación» (Inicio), estilo «Pase»: la foto del tipo —o de la
 * unidad elegida— cubre toda la sección, como en Galería, y a la derecha un
 * talón del color del tema se arma mientras la persona elige. Se envía
 * deslizando el botón dorado (o con Enter).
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

/** Contador − n + sobre cristal. */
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
  return (
    <span className="inline-flex items-center justify-self-start rounded-full border border-white/30 bg-white/10">
      <button
        type="button"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        aria-label={`Menos ${label}`}
        className="grid h-11 w-11 place-items-center rounded-full disabled:opacity-40"
      >
        <Minus className="h-4 w-4" />
      </button>
      <span className="min-w-[2rem] text-center text-subtitle" aria-live="polite">
        {value}
      </span>
      <button
        type="button"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        aria-label={`Más ${label}`}
        className="grid h-11 w-11 place-items-center rounded-full disabled:opacity-40"
      >
        <Plus className="h-4 w-4" />
      </button>
    </span>
  );
}

const GLASS = 'rounded-3xl border border-white/30 bg-white/15 backdrop-blur-lg';
const FIELD =
  'w-full rounded-xl border border-white/40 bg-white/90 px-4 py-3 text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-white/60';

export default function BookingSection() {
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
  const [sent, setSent] = useState<{ name: string; when: string; type: string; waText: string } | null>(
    null
  );
  // wa.me exige solo dígitos; el número del hotel puede venir con espacios o '+'.
  const whatsappNumber = whatsapp.replace(/\D/g, '');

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
    `Hola.\n\nMi nombre es ${form.nombre}.\nDeseo consultar disponibilidad.\n\nAdultos: ${form.adultos}\nNiños: ${form.ninos}\n\nIngreso: ${form.fechaIngreso}\nSalida: ${fechaSalida}\n\nTipo de habitación: ${selectedType?.name ?? ''}${form.habitacion ? `\nUnidad: ${form.habitacion}` : ''}\n\n${form.mensaje ? `Mensaje: ${form.mensaje}` : ''}`;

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
      toast.error(error);
      return;
    }

    setSent({
      name: form.nombre,
      when: `${formatDay(form.fechaIngreso)} → ${formatDay(fechaSalida)}`,
      type: `${selectedType.name} · ${form.habitacion}`,
      // Se guarda el texto ya armado: el formulario se limpia a continuación.
      waText: encodeURIComponent(whatsappMessage()),
    });
    toast.success('Solicitud enviada. Recepción te escribirá por WhatsApp.');
    // La unidad recién reservada debe aparecer ocupada si se consulta de nuevo.
    queryClient.invalidateQueries({ queryKey: ['roomAvailability'] });
    setForm({ nombre: '', adultos: 2, ninos: 0, fechaIngreso: hotelToday(), noches: 2, habitacion: '', mensaje: '' });
    setMoved(false);
    clientPrefill.current = null;
    setPhoneLocal('');
    setPrefilled(false);
    setPhoneTouched(false);
  };

  /* ── Deslizar para enviar (con teclado: Enter o Espacio sobre el botón) ── */
  const trackRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ start: number; dx: number } | null>(null);
  const maxDrag = () => Math.max(0, (trackRef.current?.clientWidth ?? 0) - 56);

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
      className="relative isolate grid min-h-[100svh] text-white lg:grid-cols-[minmax(0,1fr)_minmax(340px,420px)]"
      style={{ backgroundColor: 'var(--brand-secondary)' }}
    >
      {/* Título y texto: para lectores de pantalla y para los enlaces a #reservar. */}
      <div className="sr-only">
        <h2 id="reservar-titulo">{title}</h2>
        <p>{description}</p>
      </div>

      {/* Foto a todo el ancho y alto de la sección, con fundido al cambiar. */}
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
            className="absolute inset-0 -z-20 h-full w-full object-cover"
          />
        ) : null}
      </AnimatePresence>
      <div
        className="absolute inset-0 -z-10"
        aria-hidden="true"
        style={{
          background: `linear-gradient(90deg, ${tone(78)}, ${tone(18)} 55%, ${tone(55)}), linear-gradient(0deg, ${tone(75)}, transparent 55%)`,
        }}
      />

      {/* ── Boleto ── */}
      <div className="grid grid-rows-[auto_1fr_auto] gap-4 p-5 sm:p-8 lg:p-10">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <label className={`${GLASS} grid gap-1.5 p-4`}>
            <span className="text-label text-white/80">Llegada</span>
            <input
              type="date"
              value={form.fechaIngreso}
              min={today}
              onChange={(event) => {
                if (!event.target.value) return;
                setForm((current) => ({ ...current, fechaIngreso: event.target.value, habitacion: '' }));
                setMoved(false);
              }}
              className="bg-transparent text-subtitle text-white [color-scheme:dark] focus:outline-none"
            />
          </label>
          <div className={`${GLASS} grid gap-1.5 p-4`}>
            <span className="text-label text-white/80">Noches</span>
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
          <div className={`${GLASS} grid gap-1.5 p-4`}>
            <span className="text-label text-white/80">Adultos</span>
            <Stepper
              value={form.adultos}
              min={1}
              max={8}
              label="adultos"
              onChange={(adultos) => setForm((current) => ({ ...current, adultos }))}
            />
          </div>
          <div className={`${GLASS} grid gap-1.5 p-4`}>
            <span className="text-label text-white/80">Niños</span>
            <Stepper
              value={form.ninos}
              min={0}
              max={6}
              label="niños"
              onChange={(ninos) => setForm((current) => ({ ...current, ninos }))}
            />
          </div>
        </div>

        {/* Tipo: nombre en grande sobre la foto, con flechas */}
        <div className="flex flex-wrap items-end justify-between gap-4 self-end">
          {selectedType ? (
            <div>
              <h3 className="max-w-[16ch] font-serif text-title uppercase leading-tight">{selectedType.name}</h3>
              <p className="mt-2 text-body text-white/85">
                Hasta {capacity} {capacity === 1 ? 'persona' : 'personas'}
                {price ? ` · ${money(price)} por noche` : ''} · {freeCount}{' '}
                {freeCount === 1 ? 'libre' : 'libres'} para tus fechas
              </p>
              <div className="mt-3 flex gap-1.5" aria-hidden="true">
                {availableTypes.map((type, index) => (
                  <i
                    key={type.id}
                    className="inline-block h-[3px] w-6 rounded-full"
                    style={{ backgroundColor: index === typeIndex ? 'var(--brand-accent)' : 'rgba(255,255,255,.35)' }}
                  />
                ))}
              </div>
            </div>
          ) : (
            <p className="text-body text-white/85">Próximamente publicaremos nuestras habitaciones.</p>
          )}
          {availableTypes.length > 1 ? (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => changeType(-1)}
                aria-label="Tipo anterior"
                className="grid h-12 w-12 place-items-center rounded-full border border-white/50 bg-white/10 backdrop-blur hover:bg-white/20"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => changeType(1)}
                aria-label="Tipo siguiente"
                className="grid h-12 w-12 place-items-center rounded-full border border-white/50 bg-white/10 backdrop-blur hover:bg-white/20"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          ) : null}
        </div>

        {/* Habitaciones y datos: dos paneles del mismo alto */}
        <div className="grid items-stretch gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,.85fr)]">
          {/* Unidades */}
          {selectedType && !fits ? (
            <p className={`${GLASS} h-full p-4 text-body`}>
              Este tipo es para hasta {capacity} {capacity === 1 ? 'persona' : 'personas'} y son {guests}: pasa al
              siguiente con la flecha.
            </p>
          ) : selectedType ? (
            <div className={`${GLASS} grid h-full content-start gap-3 p-4`}>
              <div className="flex flex-wrap items-center justify-between gap-2 text-label">
                <span className="text-body">Elige tu habitación</span>
                <StatusLegend />
              </div>
              <ul className="grid max-h-[220px] grid-cols-3 gap-1.5 overflow-y-auto sm:grid-cols-5">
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

          {/* Datos de contacto */}
          <div className={`${GLASS} grid h-full content-start gap-3 p-4`}>
            {prefilled ? (
              <p className="flex items-center gap-2 text-label text-white/85">
                <BadgeCheck className="h-4 w-4 shrink-0" />
                Cargamos tus datos desde tu cuenta.
              </p>
            ) : null}
            <label className="grid gap-1 text-label text-white/80">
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
            <div className="grid gap-1 text-label text-white/80">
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
                className="bg-white/90 text-gray-900"
                showCountryName={false}
                dropUp
              />
            </div>
            <label className="grid gap-1 text-label text-white/80">
              Mensaje (opcional)
              <input
                type="text"
                value={form.mensaje}
                onChange={(event) => setForm((current) => ({ ...current, mensaje: event.target.value }))}
                placeholder="Solicitudes especiales…"
                className={FIELD}
              />
            </label>
          </div>
        </div>
      </div>

      {/* ── Talón: pegado a los bordes, del color del tema ── */}
      <aside
        className="grid content-center gap-4 border-t border-white/10 p-6 backdrop-blur-md sm:p-8 lg:border-l lg:border-t-0 lg:p-10"
        style={{ backgroundColor: tone(86) }}
        aria-live="polite"
      >
        {sent ? (
          <>
            <p className="text-label text-white/70">Solicitud recibida</p>
            <h3 className="font-serif text-subtitle">Gracias, {sent.name}</h3>
            <dl className="grid gap-3 text-label">
              <div className="grid gap-0.5">
                <dt className="text-white/65">Habitación</dt>
                <dd className="text-body">{sent.type}</dd>
              </div>
              <div className="grid gap-0.5">
                <dt className="text-white/65">Fechas</dt>
                <dd className="text-body">{sent.when}</dd>
              </div>
            </dl>
            <p className="text-label text-white/80">
              Te apartamos la habitación mientras recepción la revisa. La disponibilidad puede cambiar a último
              momento (por ejemplo, si un huésped extiende su estadía), así que recepción te confirmará por
              WhatsApp.
              {isClient ? ' Quedó asociada a tu cuenta: puedes seguirla desde Mi cuenta.' : ''}
            </p>
            <a
              href={`https://wa.me/${whatsappNumber}?text=${sent.waText}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[48px] items-center justify-center rounded-full px-6 text-label font-semibold"
              style={{ backgroundColor: 'var(--brand-accent)', color: 'var(--brand-secondary)' }}
            >
              Seguir por WhatsApp
            </a>
            <button
              type="button"
              onClick={() => setSent(null)}
              className="min-h-[44px] rounded-full border border-white/30 px-6 text-label text-white/85 hover:bg-white/10"
            >
              Hacer otra solicitud
            </button>
          </>
        ) : (
          <>
            <p className="text-label text-white/70">Pase de solicitud</p>
            <div>
              <p className="text-label text-white/70">{selectedType?.grupo === 'departamento' ? 'Departamento' : 'Habitación'}</p>
              <p className="font-serif text-title leading-none" style={{ color: 'var(--brand-accent)' }}>
                {form.habitacion ? unitNumber(form.habitacion.replace(/^(Habitación|Departamento)\s*/, '')) : '—'}
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-label">
              <div className="col-span-2 grid gap-0.5">
                <dt className="text-white/65">Tipo</dt>
                <dd className="text-body">{selectedType?.name ?? '—'}</dd>
              </div>
              <div className="grid gap-0.5">
                <dt className="text-white/65">Llegada</dt>
                <dd className="text-body">
                  {weekday(form.fechaIngreso)} {formatDay(form.fechaIngreso)}
                </dd>
              </div>
              <div className="grid gap-0.5">
                <dt className="text-white/65">Salida</dt>
                <dd className="text-body">
                  {weekday(fechaSalida)} {formatDay(fechaSalida)}
                </dd>
              </div>
              <div className="grid gap-0.5">
                <dt className="text-white/65">Huéspedes</dt>
                <dd className="text-body">{guests}</dd>
              </div>
              <div className="grid gap-0.5">
                <dt className="text-white/65">Noches</dt>
                <dd className="text-body">{form.noches}</dd>
              </div>
              <div className="col-span-2 grid gap-0.5">
                <dt className="text-white/65">Total estimado</dt>
                <dd className="font-serif text-subtitle" style={{ color: 'var(--brand-accent)' }}>
                  {total ? money(total) : 'A consultar'}
                </dd>
              </div>
            </dl>
            {moved ? (
              <p className="text-label text-amber-200">
                Estaba ocupada: se libera el {formatDay(form.fechaIngreso)}, tu pase ya tiene esa llegada.
                Recepción te confirmará que esté lista.
              </p>
            ) : null}

            <div
              ref={trackRef}
              className={`relative h-14 select-none overflow-hidden rounded-full bg-white/10 ${ready ? '' : 'opacity-50'}`}
            >
              <span className="pointer-events-none absolute inset-0 grid place-items-center text-label text-white/80">
                {submitting ? 'Enviando…' : ready ? 'Desliza para enviar' : missing}
              </span>
              <button
                type="button"
                aria-label="Enviar solicitud"
                disabled={!ready || submitting}
                onClick={(event) => {
                  // Teclado (Enter o Espacio): envía directo. Con el mouse hay que deslizar.
                  if (event.detail === 0) void submit();
                }}
                onPointerDown={(event) => {
                  if (!ready || submitting) return;
                  event.currentTarget.setPointerCapture(event.pointerId);
                  setDrag({ start: event.clientX, dx: 0 });
                }}
                onPointerMove={(event) => {
                  if (!drag) return;
                  setDrag({ ...drag, dx: Math.min(maxDrag(), Math.max(0, event.clientX - drag.start)) });
                }}
                onPointerUp={() => {
                  if (!drag) return;
                  const done = drag.dx >= maxDrag() * 0.85;
                  setDrag(null);
                  if (done) void submit();
                }}
                onPointerCancel={() => setDrag(null)}
                className="absolute left-1 top-1 grid h-12 w-12 touch-none place-items-center rounded-full disabled:cursor-not-allowed"
                style={{
                  backgroundColor: 'var(--brand-accent)',
                  color: 'var(--brand-secondary)',
                  transform: `translateX(${drag?.dx ?? 0}px)`,
                  transition: drag ? 'none' : 'transform .25s ease',
                }}
              >
                <ArrowRight className="h-5 w-5" />
              </button>
            </div>
            <p className="text-label text-white/70">
              Te la apartamos al enviar. La disponibilidad puede cambiar a último momento; recepción te confirmará por WhatsApp.
            </p>
          </>
        )}
      </aside>
    </section>
  );
}
