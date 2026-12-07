import { Camera } from 'lucide-react';

/**
 * Piezas de la galería pública que comparte la Guía del usuario (Manual ›
 * Galería). La guía arma sus ejemplos con estos mismos componentes: lo que la
 * guía muestra es exactamente lo que ve el huésped.
 */

/** El color del tema con transparencia (Azul noche o Grafito cálido). */
export const tone = (percent: number) => `color-mix(in srgb, var(--brand-secondary) ${percent}%, transparent)`;

/** «2026-12-07» → «07/12». */
export function shortDate(value: string): string {
  const [, month, day] = value.split('-');
  return month && day ? `${day}/${month}` : value;
}

/** «2026-12-07» → «07/12/2026». */
export function longDate(value: string): string {
  const [year, month, day] = value.split('-');
  return year && month && day ? `${day}/${month}/${year}` : value;
}

/** Texto corto del estado, el que va en el mosaico. */
export function tileStatus(busy: boolean, freeFrom: string | null): string {
  if (!busy) return 'Libre';
  return freeFrom ? `Desde ${shortDate(freeFrom)}` : 'Ocupada';
}

/** Texto del estado de la unidad elegida, el que va en la tarjeta de información. */
export function detailStatus(busy: boolean, freeFrom: string | null): string {
  if (!busy) return 'Disponible';
  return freeFrom ? `Ocupada · reservable desde el ${longDate(freeFrom)}` : 'Ocupada · por ahora no se puede reservar';
}

/** ¿Se puede pedir una reserva de la unidad? Libre, u ocupada con fecha de liberación. */
export function canReserve(busy: boolean, freeFrom: string | null): boolean {
  return !busy || Boolean(freeFrom);
}

interface UnitTileProps {
  label: string;
  busy: boolean;
  freeFrom: string | null;
  hasPhoto: boolean;
  active?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}

/** Mosaico de una unidad dentro de la tarjeta de su tipo. */
export function UnitTile({ label, busy, freeFrom, hasPhoto, active = false, disabled = false, onClick }: UnitTileProps) {
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={`grid h-full min-h-[64px] w-full content-start justify-items-center gap-1 rounded-2xl border px-1.5 py-2 text-white transition-colors ${
        active ? 'border-white bg-white' : 'border-white/30 bg-white/10 hover:bg-white/20'
      } disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-white/10`}
      style={active ? { color: 'var(--brand-secondary)' } : undefined}
    >
      <span className="text-body font-semibold leading-none">{label}</span>
      <span className="inline-flex items-center gap-1 text-label opacity-85">
        <StatusDot busy={busy} />
        {tileStatus(busy, freeFrom)}
      </span>
      {hasPhoto ? <Camera className="h-3 w-3 opacity-70" aria-label="con foto" /> : null}
    </button>
  );
}

export function StatusDot({ busy }: { busy: boolean }) {
  return (
    <i className={`inline-block h-2 w-2 rounded-full ${busy ? 'bg-orange-300' : 'bg-emerald-300'}`} aria-hidden="true" />
  );
}

/** Leyenda «libre / ocupada» de la cabecera del panel de unidades. */
export function StatusLegend() {
  return (
    <span className="flex gap-3 text-white/80">
      <span className="inline-flex items-center gap-1.5">
        <StatusDot busy={false} />
        libre
      </span>
      <span className="inline-flex items-center gap-1.5">
        <StatusDot busy />
        ocupada
      </span>
    </span>
  );
}

/** Panel de cristal que contiene los mosaicos de las unidades. */
export const UNITS_PANEL_CLASS = 'grid gap-3 rounded-3xl border border-white/30 bg-white/15 p-3 backdrop-blur-lg sm:p-4';
/** Tarjeta de información (color del tema), con `style={{ backgroundColor: tone(82) }}`. */
export const INFO_CARD_CLASS = 'grid max-w-[460px] gap-3 rounded-3xl border border-white/10 p-4 backdrop-blur-md sm:p-5';
/** Botón Reservar activo, en dorado. */
export const RESERVE_ACTIVE_STYLE = { backgroundColor: 'var(--brand-accent)', color: 'var(--brand-secondary)' } as const;
export const RESERVE_BUTTON_CLASS =
  'min-h-[44px] rounded-full px-5 text-label font-semibold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:bg-white/15 disabled:text-white/60';
