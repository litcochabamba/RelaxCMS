import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Calendar, Users, BedDouble, ChevronDown, Minus, Plus } from 'lucide-react';
import {
  useHotelConfig,
  useHotels,
  useRoomAvailabilityRanges,
  useRoomTypes,
  useRoomUnits,
} from '../../hooks/useQueries';
import type { Hotel, HotelConfig, RoomTypeInventory, RoomUnit } from '../../types';
import { HOTEL_FALLBACKS } from '../../store/hotelStore';
import { generateWhatsAppUrl } from '../../utils/helpers';
import DateRangePicker, { type DateRangeValue } from './DateRangePicker';

/** Rótulo de la unidad con el mismo formato que usa la disponibilidad. */
function unitLabel(type: RoomTypeInventory, unit: RoomUnit): string {
  const prefix = type.grupo === 'departamento' ? 'Departamento' : 'Habitación';
  const number = unit.name
    .replace(/^dep\.?\s*/i, '')
    .replace(/^n[.º°]?\s*/i, '')
    .replace(/^\./, '')
    .trim();
  return `${type.name} · ${prefix} ${number}`.trim();
}

function getTodayStr() {
  const d = new Date();
  return d.toISOString().split('T')[0];
}
function getTomorrowStr() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().split('T')[0];
}
function formatDateDisplay(dateStr: string) {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}/${y}`;
}

function FieldLabel({ icon: Icon, children }: { icon: typeof Calendar; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 mb-3">
      <Icon className="w-4 h-4 text-gray-400" />
      <span className="text-label font-semibold tracking-wider uppercase text-gray-500 whitespace-nowrap">
        {children}
      </span>
    </div>
  );
}

function Counter({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-label text-gray-600">{label}</span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label={`Quitar ${label.toLowerCase()}`}
          disabled={value <= min}
          onClick={() => onChange(Math.max(min, value - 1))}
          className="w-7 h-7 rounded-full border border-gray-300 flex items-center justify-center text-gray-500 hover:bg-gray-100 transition-colors disabled:opacity-40 disabled:hover:bg-transparent"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <span className="w-6 text-center text-label tabular-nums">{value}</span>
        <button
          type="button"
          aria-label={`Agregar ${label.toLowerCase()}`}
          disabled={value >= max}
          onClick={() => onChange(Math.min(max, value + 1))}
          className="w-7 h-7 rounded-full border border-gray-300 flex items-center justify-center text-gray-500 hover:bg-gray-100 transition-colors disabled:opacity-40 disabled:hover:bg-transparent"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

export default function AvailabilityBar() {
  const [stay, setStay] = useState<DateRangeValue>(() => ({
    checkIn: getTodayStr(),
    checkInTime: '05:00',
    checkOut: getTomorrowStr(),
    checkOutTime: '12:00',
  }));
  const [adults, setAdults] = useState(1);
  const [children, setChildren] = useState(0);
  const [rooms, setRooms] = useState(1);
  const [roomType, setRoomType] = useState('');
  const [guestsOpen, setGuestsOpen] = useState(false);
  const guestsRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const { data: hotels } = useHotels();
  const hotelList = (Array.isArray(hotels) ? hotels : []) as Hotel[];
  const whatsapp = hotelList[0]?.whatsapp || HOTEL_FALLBACKS.whatsapp;
  const hotelId = hotelList[0]?.id || '';
  const { data: hotelConfigs = [] } = useHotelConfig(hotelId);
  const { data: roomTypesData } = useRoomTypes(hotelId);
  const { data: roomUnitsData } = useRoomUnits(hotelId);

  const roomTypes = (Array.isArray(roomTypesData) ? roomTypesData : []) as RoomTypeInventory[];
  const roomUnits = (Array.isArray(roomUnitsData) ? roomUnitsData : []) as RoomUnit[];
  const selectableTypes = roomTypes.filter((type) =>
    roomUnits.some((unit) => unit.tipo_id === type.id)
  );

  // Si todavía no se eligió un tipo (o el elegido ya no existe), se usa el primero.
  useEffect(() => {
    if (selectableTypes.length === 0) return;
    if (!selectableTypes.some((type) => type.name === roomType)) {
      setRoomType(selectableTypes[0].name);
    }
  }, [selectableTypes, roomType]);


  /*
   * Tarjeta emergente: vive escondida en la costura entre el hero y la sección
   * «Tu descanso ideal…». Cuando el mouse entra en su zona (el rectángulo que
   * ocupa abierta) crece desde la esquina inferior derecha hacia arriba y a la
   * izquierda, y vuelve a esconderse cuando sale.
   *
   * Fases del recorte (clip-path): closed → open (anima) → opened (sin recorte,
   * para que los calendarios y el selector de huéspedes puedan salir de la
   * tarjeta) → closing (vuelve a recortar) → closed.
   */
  type Phase = 'closed' | 'open' | 'opened' | 'closing';
  const [phase, setPhase] = useState<Phase>('closed');
  const phaseRef = useRef<Phase>('closed');
  const seamRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<number | undefined>(undefined);
  const guestsOpenRef = useRef(false);
  guestsOpenRef.current = guestsOpen;

  const go = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const hide = useCallback(() => {
    const card = cardRef.current;
    const busy =
      !!card &&
      (card.matches(':hover') || card.contains(document.activeElement) || guestsOpenRef.current);
    if (busy) {
      hideTimer.current = window.setTimeout(hide, 1500);
      return;
    }
    if (phaseRef.current === 'opened' && !reducedMotion()) {
      // Primero se vuelve a recortar sin animar y en el cuadro siguiente se cierra.
      go('closing');
      requestAnimationFrame(() => requestAnimationFrame(() => go('closed')));
    } else {
      go('closed');
    }
  }, [go]);

  const show = useCallback(() => {
    window.clearTimeout(hideTimer.current);
    if (phaseRef.current === 'closed' || phaseRef.current === 'closing') {
      go(reducedMotion() ? 'opened' : 'open');
    }
  }, [go]);

  /** Cierra tras una pausa corta, para que rozar el borde de la zona no la haga parpadear. */
  const hideSoon = useCallback(
    (delay: number) => {
      window.clearTimeout(hideTimer.current);
      hideTimer.current = window.setTimeout(hide, delay);
    },
    [hide]
  );

  /*
   * Zona activa: el rectángulo que ocupa la tarjeta abierta (su mismo ancho y
   * alto, en la esquina inferior derecha del hero). La tarjeta se abre cuando
   * el mouse entra en esa zona y se cierra cuando sale; moverlo por el resto
   * del hero no la abre. En pantallas táctiles, tocar la zona la abre y tocar
   * fuera la cierra. Con el teclado se abre al recibir el foco.
   */
  useEffect(() => {
    const seam = seamRef.current;
    if (!seam) return;
    const inside = (event: PointerEvent) => {
      const rect = seam.getBoundingClientRect();
      return (
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom
      );
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      if (inside(event)) show();
      else if (phaseRef.current !== 'closed') hideSoon(250);
    };
    const onDown = (event: PointerEvent) => {
      if (inside(event)) show();
      else if (phaseRef.current !== 'closed') hideSoon(0);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      window.clearTimeout(hideTimer.current);
    };
  }, [show, hideSoon]);

  const CLIP: Record<Phase, string> = {
    closed: 'inset(100% 0 0 100%)',
    open: 'inset(0 0 0 0)',
    opened: 'none',
    closing: 'inset(0 0 0 0)',
  };
  // Esquina cóncava: un cuadrado blanco con un cuarto de círculo transparente.
  const CONCAVE = 'radial-gradient(circle at 0 0, transparent 39.5px, rgb(var(--surface)) 40px)';

  useEffect(() => {
    if (!guestsOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (guestsRef.current && !guestsRef.current.contains(event.target as Node)) {
        setGuestsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setGuestsOpen(false);
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [guestsOpen]);

  const selectedType = selectableTypes.find((type) => type.name === roomType) ?? null;
  /*
   * Disponibilidad del rango pedido. La barra no reserva —deriva a WhatsApp—
   * pero sí avisa cuándo vuelve a haber lugar, sin publicar fechas de entrada.
   */
  const { data: availability } = useRoomAvailabilityRanges(hotelId, stay.checkIn, stay.checkOut);

  /*
   * Horario general del hotel: el de RelaxPMS (Configuración del hotel) cuando
   * responde; si no, el guardado en el panel. Es la política del hotel, no la
   * salida de ningún huésped. Se aplica una vez, para no pisar lo que la
   * persona haya cambiado a mano.
   */
  const scheduleApplied = useRef<'none' | 'config' | 'pms'>('none');
  useEffect(() => {
    const pms = availability?.schedule ?? null;
    if (pms && scheduleApplied.current !== 'pms') {
      scheduleApplied.current = 'pms';
      setStay((current) => ({ ...current, checkInTime: pms.check_in, checkOutTime: pms.check_out }));
      return;
    }
    const configs = (Array.isArray(hotelConfigs) ? hotelConfigs : []) as HotelConfig[];
    if (scheduleApplied.current !== 'none' || configs.length === 0) return;
    scheduleApplied.current = 'config';
    const value = (key: string, fallback: string) => configs.find((config) => config.key === key)?.value || fallback;
    setStay((current) => ({
      ...current,
      checkInTime: value('checkin_time', '05:00'),
      checkOutTime: value('checkout_time', '14:00'),
    }));
  }, [hotelConfigs, availability?.schedule]);
  const occupiedLabels = new Set(availability?.rooms ?? []);
  const freeFromLabels = new Map(
    (availability?.freeFrom ?? []).map((item) => [item.room_type, item.free_from])
  );
  const typeUnits = selectedType
    ? roomUnits.filter((unit) => unit.tipo_id === selectedType.id)
    : [];
  const freeTypeUnits = selectedType
    ? typeUnits.filter((unit) => !occupiedLabels.has(unitLabel(selectedType, unit))).length
    : 0;
  const typeFreeFrom = selectedType
    ? typeUnits
        .map((unit) => freeFromLabels.get(unitLabel(selectedType, unit)))
        .filter((day): day is string => Boolean(day))
        .sort()[0] ?? null
    : null;
  const soldOut = Boolean(selectedType) && freeTypeUnits === 0 && Boolean(typeFreeFrom);

  const guestsSummary = [
    `${adults} ${adults === 1 ? 'adulto' : 'adultos'}`,
    `${children} ${children === 1 ? 'niño' : 'niños'}`,
    `${rooms} hab.`,
  ].join(' · ');

  const handleConsult = () => {
    if (!whatsapp) return;
    const roomTypeLabel = roomType || 'Sin preferencia';
    const message = `Hola, deseo consultar disponibilidad.\n\nEntrada: ${formatDateDisplay(stay.checkIn)} ${stay.checkInTime}\nSalida: ${formatDateDisplay(stay.checkOut)} ${stay.checkOutTime}\n\nAdultos: ${adults}\nNiños: ${children}\nHabitaciones: ${rooms}\nTipo de habitación: ${roomTypeLabel}`;
    window.open(generateWhatsAppUrl(whatsapp, message), '_blank');
  };

  return (
    // Costura entre el hero y la sección siguiente: alto 0; la tarjeta cuelga hacia arriba.
    <div className="relative z-30 h-0">
      <div
        ref={seamRef}
        onTransitionEnd={(event) => {
          if (event.target === event.currentTarget && phaseRef.current === 'open') go('opened');
        }}
        className={`absolute bottom-0 right-0 w-full md:w-[calc(min(460px,36vw)+40px)] md:pt-10 ${
          phase === 'open' || phase === 'closed' ? 'transition-[clip-path] duration-700 ease-[cubic-bezier(0.2,0.8,0.2,1)]' : ''
        } ${phase === 'closed' ? 'pointer-events-none' : ''}`}
        style={{ clipPath: CLIP[phase] }}
      >
        <div
          ref={cardRef}
          role="region"
          aria-label="Consultar disponibilidad"
          onFocus={show}
          onBlur={(event) => {
            // Al salir con el teclado (Tab fuera de la tarjeta) se cierra.
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) hideSoon(250);
          }}
          className="relative rounded-t-[40px] bg-white p-6 sm:p-8 md:ml-10 md:rounded-tr-none"
        >
          {/* Esquinas cóncavas: arriba a la derecha contra la foto y abajo a la izquierda contra la sección */}
          <span aria-hidden="true" className="pointer-events-none absolute -top-10 right-0 hidden h-10 w-10 md:block" style={{ background: CONCAVE }} />
          <span aria-hidden="true" className="pointer-events-none absolute -left-10 bottom-0 hidden h-10 w-10 md:block" style={{ background: CONCAVE }} />
        <div className="grid grid-cols-1 gap-5">
          {/* Fecha (entrada y salida) */}
          <div className="min-w-0">
            <FieldLabel icon={Calendar}>Fecha</FieldLabel>
            <DateRangePicker value={stay} onChange={setStay} />
          </div>

          {/* Tipo de habitación */}
          <div className="min-w-0">
            <FieldLabel icon={BedDouble}>Tipo de habitación</FieldLabel>
            <select
              value={roomType}
              onChange={(e) => setRoomType(e.target.value)}
              className="w-full h-[52px] border border-gray-200 rounded-lg px-4 text-gray-900 text-body focus:outline-none focus:ring-2 focus:ring-gray-900/10 focus:border-gray-900 transition-all font-serif bg-white"
            >
              {selectableTypes.length === 0 ? (
                <option value="">Sin tipos disponibles</option>
              ) : (
                selectableTypes.map((type) => (
                  <option key={type.id} value={type.name}>
                    {type.name}
                  </option>
                ))
              )}
            </select>
          </div>

          {/* Huéspedes y habitaciones */}
          <div className="min-w-0" ref={guestsRef}>
            <FieldLabel icon={Users}>Huéspedes y habitaciones</FieldLabel>
            <div className="relative">
              <button
                type="button"
                onClick={() => setGuestsOpen((open) => !open)}
                aria-haspopup="true"
                aria-expanded={guestsOpen}
                className="w-full h-[52px] flex items-center justify-between gap-2 border border-gray-200 rounded-lg px-4 text-gray-900 text-body font-serif bg-white focus:outline-none focus:ring-2 focus:ring-gray-900/10 focus:border-gray-900 transition-all"
              >
                <span className="truncate text-left">{guestsSummary}</span>
                <ChevronDown
                  className={`w-4 h-4 flex-shrink-0 text-gray-400 transition-transform ${guestsOpen ? 'rotate-180' : ''}`}
                />
              </button>

              <AnimatePresence>
                {guestsOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.15 }}
                    className="absolute left-0 right-0 sm:right-auto sm:w-72 top-full mt-2 z-30 bg-white border border-gray-100 rounded-xl shadow-xl p-4 space-y-2"
                  >
                    <Counter label="Adultos" value={adults} min={1} max={12} onChange={setAdults} />
                    <Counter label="Niños" value={children} min={0} max={12} onChange={setChildren} />
                    <Counter label="Habitaciones" value={rooms} min={1} max={8} onChange={setRooms} />
                    <button
                      type="button"
                      onClick={() => setGuestsOpen(false)}
                      className="w-full mt-2 py-2 rounded-lg bg-gray-900 text-white text-label font-medium hover:bg-gray-800 transition-colors"
                    >
                      Listo
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Botón consultar */}
          <button
            onClick={handleConsult}
            type="button"
            className="w-full h-[52px] bg-gray-900 text-white font-semibold text-label tracking-wider uppercase px-8 rounded-lg hover:bg-gray-800 transition-colors duration-300"
          >
            Consultar disponibilidad
          </button>
        </div>

        {soldOut && typeFreeFrom ? (
          <p className="mt-4 text-label text-gray-500">
            Sin unidades libres para esas fechas · {roomType} vuelve a estar disponible desde el{' '}
            {typeFreeFrom.split('-').reverse().join('/')}
          </p>
        ) : null}
        </div>
      </div>
    </div>
  );
}
