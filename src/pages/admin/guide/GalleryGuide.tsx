import { useMemo, useState, type ReactNode } from 'react';
import { BookOpen, Camera, Clock, ImageIcon, RefreshCw, ShieldCheck } from 'lucide-react';
import {
  canReserve,
  detailStatus,
  INFO_CARD_CLASS,
  longDate,
  RESERVE_ACTIVE_STYLE,
  RESERVE_BUTTON_CLASS,
  StatusLegend,
  tone,
  UNITS_PANEL_CLASS,
  UnitTile,
} from '../../../components/gallery/UnitTile';

/**
 * Guía del usuario › Manual › Galería.
 *
 * Explica qué hace la galería pública con los estados de cada unidad. Los
 * ejemplos usan los mismos componentes que la galería (`UnitTile`, los mismos
 * textos de estado y el mismo botón), así que lo que se ve acá es lo que ve el
 * huésped. Si cambia el comportamiento de la galería, esta guía tiene que
 * cambiar con él.
 */

/** Hoy y los días siguientes en La Paz, para que los ejemplos tengan fechas reales. */
function laPazDay(offset: number): string {
  const date = new Date(Date.now() + offset * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/La_Paz',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

interface DemoUnit {
  label: string;
  busy: boolean;
  freeFrom: string | null;
  hasPhoto: boolean;
  why: string;
}

/** Escenario de muestra: una unidad de cada caso. */
function useDemoUnits(): DemoUnit[] {
  return useMemo(() => {
    const today = laPazDay(0);
    const inTwo = laPazDay(2);
    return [
      {
        label: '101',
        busy: false,
        freeFrom: null,
        hasPhoto: true,
        why: 'Nadie la ocupa hoy. Si está «Sucia» en el PMS sin una estadía abierta, igual cuenta como libre.',
      },
      {
        label: '102',
        busy: true,
        freeFrom: today,
        hasPhoto: true,
        why: 'Tiene una estadía abierta cuya salida prevista es hoy. Se puede pedir desde hoy.',
      },
      {
        label: '103',
        busy: true,
        freeFrom: inTwo,
        hasPhoto: false,
        why: 'Ocupada hasta pasado mañana (estadía o reserva). Se puede pedir desde ese día.',
      },
      {
        label: '104',
        busy: true,
        freeFrom: null,
        hasPhoto: false,
        why: 'Mantenimiento, fuera de servicio, estadía vencida o marcada «Ocupada» sin estadía: no tiene fecha y no se puede pedir.',
      },
    ];
  }, []);
}

function Section({ icon: Icon, title, children }: { icon: typeof BookOpen; title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-gray-200 bg-white p-6">
      <h3 className="mb-3 flex items-center gap-2 font-serif text-subtitle text-gray-900">
        <Icon className="h-5 w-5 text-gray-500" />
        {title}
      </h3>
      <div className="space-y-3 text-body text-gray-700">{children}</div>
    </section>
  );
}

/** Fondo de ejemplo con el color del tema, como la tarjeta de un tipo. */
function Stage({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-[30px] p-4 text-white sm:p-6" style={{ backgroundColor: 'var(--brand-secondary)' }}>
      {children}
    </div>
  );
}

/** Demo interactiva: los mismos mosaicos, la misma tarjeta y el mismo botón de la galería. */
function UnitsDemo() {
  const units = useDemoUnits();
  const [selected, setSelected] = useState<DemoUnit | null>(units[1]);

  return (
    <Stage>
      <div className="grid items-end gap-4 md:grid-cols-[minmax(0,1fr)_minmax(320px,440px)]">
        <div className={INFO_CARD_CLASS} style={{ backgroundColor: tone(82) }}>
          <p className="text-label text-white/80">Tarjeta de información de la galería:</p>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-3">
            {selected ? (
              <p className="text-label text-white/85">
                <span className="block text-body font-medium text-white">Habitación {selected.label}</span>
                {detailStatus(selected.busy, selected.freeFrom)}
              </p>
            ) : (
              <p className="text-label text-white/80">Elige una unidad para ver su foto y reservarla.</p>
            )}
            <button
              type="button"
              disabled={!selected || !canReserve(selected.busy, selected.freeFrom)}
              className={RESERVE_BUTTON_CLASS}
              style={!selected || !canReserve(selected.busy, selected.freeFrom) ? undefined : RESERVE_ACTIVE_STYLE}
            >
              {!selected ? 'Reservar' : !canReserve(selected.busy, selected.freeFrom) ? 'No disponible' : 'Reservar · Bs. 250'}
            </button>
          </div>
          {selected ? <p className="text-label text-white/70">Por qué: {selected.why}</p> : null}
        </div>

        <div className={UNITS_PANEL_CLASS}>
          <div className="flex items-center justify-between gap-2 text-label">
            <span className="text-body font-medium">Unidades</span>
            <StatusLegend />
          </div>
          <ul className="grid grid-cols-4 gap-1.5">
            {units.map((unit) => (
              <li key={unit.label}>
                <UnitTile
                  label={unit.label}
                  busy={unit.busy}
                  freeFrom={unit.freeFrom}
                  hasPhoto={unit.hasPhoto}
                  active={selected?.label === unit.label}
                  onClick={() => setSelected(selected?.label === unit.label ? null : unit)}
                />
              </li>
            ))}
          </ul>
          <p className="inline-flex items-center gap-1.5 text-label text-white/75">
            <Camera className="h-3 w-3" aria-hidden="true" />
            tiene foto propia; las demás muestran la del tipo.
          </p>
        </div>
      </div>
    </Stage>
  );
}

/** Línea de días: cuándo se puede pedir una unidad ocupada. */
function Timeline({ days }: { days: Array<{ day: string; label: string; state: 'busy' | 'free' | 'unknown' }> }) {
  const color = { busy: 'bg-orange-300', free: 'bg-emerald-300', unknown: 'bg-white/30' };
  return (
    <Stage>
      <ol className="grid gap-2 sm:grid-cols-4">
        {days.map((item) => (
          <li key={item.day + item.label} className="rounded-2xl border border-white/20 bg-white/10 p-3">
            <span className="flex items-center gap-2 text-label text-white/80">
              <i className={`inline-block h-2 w-2 rounded-full ${color[item.state]}`} aria-hidden="true" />
              {item.day}
            </span>
            <span className="mt-1 block text-label text-white">{item.label}</span>
          </li>
        ))}
      </ol>
    </Stage>
  );
}

export default function GalleryGuide() {
  const yesterday = longDate(laPazDay(-1));
  const today = longDate(laPazDay(0));
  const tomorrow = longDate(laPazDay(1));
  const before = longDate(laPazDay(-2));

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-gray-200 bg-white p-6">
        <p className="text-label text-gray-500">Guía del usuario › Manual</p>
        <h2 className="mt-1 font-serif text-title text-gray-900">Galería</h2>
        <p className="mt-2 text-body text-gray-600">
          Qué muestra la página Galería del sitio, de dónde salen sus datos y cuándo se puede pedir una
          habitación. La galería hace exactamente lo que dice esta guía.
        </p>
      </div>

      <Section icon={BookOpen} title="Una tarjeta por tipo, con sus unidades">
        <p>
          Cada tipo (por ejemplo, «MATRIMONIAL (V)SUD») es una tarjeta con su foto, su precio y, a la derecha,
          los mosaicos de sus unidades. Al tocar una unidad, la tarjeta muestra la foto de esa unidad y se
          habilita el botón Reservar si se puede pedir.
        </p>
        <p>
          La portada del tipo es la foto que se carga en Galería con «Cambiar foto». Si el tipo no tiene
          foto, se usa la de su primera unidad que tenga foto (luego la segunda, y así).
        </p>
      </Section>

      <Section icon={RefreshCw} title="De dónde salen los datos">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong className="font-medium text-gray-900">Tipos, unidades y fotos:</strong> los trae el botón
            «Importar desde RelaxPMS» de Galería. Las fotos se copian a Cloudinary; la dirección de la foto en el
            PMS nunca se guarda ni se muestra. Si una foto cambia en el PMS, hay que volver a importar.
          </li>
          <li>
            <strong className="font-medium text-gray-900">Qué está ocupado:</strong> se consulta al PMS{' '}
            <em>cada vez</em> que alguien abre la galería, junto con las reservas hechas desde la web (pendientes y
            confirmadas). No depende del botón Importar. Si el PMS no responde, la galería sigue con las reservas
            de la web.
          </li>
          <li>
            <strong className="font-medium text-gray-900">«Hoy»</strong> es la fecha de La Paz, no la de otro país.
          </li>
        </ul>
      </Section>

      <Section icon={ImageIcon} title="Los tres estados de una unidad">
        <p>Toca cada mosaico: así lo ve el huésped.</p>
        <UnitsDemo />
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong className="font-medium text-gray-900">Libre:</strong> nada la ocupa hoy. Una habitación «Sucia»
            en el PMS, sin una estadía abierta, cuenta como libre. Una unidad libre hoy pero reservada para otra fecha también se ve libre:
            si alguien pide justo esas noches, el sistema rechaza la solicitud.
          </li>
          <li>
            <strong className="font-medium text-gray-900">Desde [día]:</strong> está ocupada hoy (una estadía
            abierta o una reserva que incluye hoy), pero tiene fecha de liberación. Se puede pedir desde ese día,
            bajo consulta. Si después viene otra reserva pegada, la fecha salta al final de esa reserva.
          </li>
          <li>
            <strong className="font-medium text-gray-900">Ocupada (sin fecha):</strong> mantenimiento, fuera de
            servicio, una estadía vencida, o una habitación marcada «Ocupada» en el PMS sin una estadía abierta. No
            se puede pedir hasta que cambie en el PMS.
          </li>
        </ul>
      </Section>

      <Section icon={Clock} title="Una habitación que sale hoy">
        <p>
          Una estadía del {yesterday} con salida prevista hoy ({today}) sigue ocupando la habitación hasta que el
          huésped sale: por eso la galería la muestra ocupada <em>hoy</em>. Pero la noche de hoy ya se puede
          vender, así que se puede pedir desde hoy, y recepción confirma que esté lista.
        </p>
        <Timeline
          days={[
            { day: yesterday, label: 'Entra el huésped', state: 'busy' },
            { day: today, label: 'Sale hoy · «Desde hoy»: se puede pedir', state: 'busy' },
            { day: tomorrow, label: 'Libre', state: 'free' },
          ]}
        />
        <p>
          Si recepción <strong className="font-medium text-gray-900">extiende</strong> la estadía en el PMS, la
          salida prevista cambia y la galería muestra la fecha nueva en la siguiente visita. Si una solicitud ya
          pedida choca con la extensión, recepción la resuelve al confirmar: para eso es una reserva bajo consulta.
        </p>
      </Section>

      <Section icon={Clock} title="Por qué una estadía vencida no muestra fecha">
        <p>
          Una estadía está <strong className="font-medium text-gray-900">vencida</strong> cuando su salida prevista
          ya pasó y nadie la extendió ni hizo el check-out. En el PMS:
        </p>
        <ul className="list-disc space-y-2 pl-5">
          <li>La salida prevista se fija al registrar la estadía y solo cambia al extenderla o editarla.</li>
          <li>El check-out guarda la salida real y cierra la estadía, pero no cambia la salida prevista.</li>
          <li>«Vencida» no se guarda en ningún lado: se calcula comparando la salida prevista con la hora actual.</li>
        </ul>
        <p>
          Entonces nadie sabe cuándo se irá ese huésped: la fecha prevista ya no sirve y no hay otra. Por eso la
          galería la muestra «Ocupada · por ahora no se puede reservar» y no ofrece ninguna fecha.
        </p>
        <Timeline
          days={[
            { day: before, label: 'Entra el huésped', state: 'busy' },
            { day: yesterday, label: 'Salida prevista (ya pasó)', state: 'busy' },
            { day: today, label: 'Sigue abierta: «Ocupada», sin fecha', state: 'unknown' },
            { day: 'Después', label: 'Extender o check-out en el PMS', state: 'unknown' },
          ]}
        />
        <p>
          Se resuelve en el PMS: al <strong className="font-medium text-gray-900">extender</strong>, la galería
          muestra «Desde [nueva fecha]»; al hacer el <strong className="font-medium text-gray-900">check-out</strong>,
          la unidad queda libre.
        </p>
      </Section>

      <Section icon={ShieldCheck} title="La hora de salida nunca se muestra">
        <p>
          La galería solo muestra <strong className="font-medium text-gray-900">días</strong>, nunca la hora en que
          sale un huésped. Una hora exacta junto a una habitación diría cuándo una persona deja el hotel. El PMS ni
          siquiera envía esa hora a la web.
        </p>
        <p>
          Lo único que viaja es el horario general del hotel (entrada y salida), que se configura en RelaxPMS ›
          Configuración del hotel y se ve en Administración › Horarios. Es la política del hotel, no la de un
          huésped.
        </p>
      </Section>

      <Section icon={BookOpen} title="Reservar es pedir, recepción confirma">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            Al enviar la solicitud, la unidad queda apartada para esas fechas: mientras esté pendiente, nadie más
            puede pedirla para las mismas noches. Si recepción la cancela, se libera.
          </li>
          <li>
            Antes de guardarla, el sistema vuelve a revisar las reservas de la web y al PMS, y rechaza la solicitud
            si las fechas chocan.
          </li>
          <li>
            El huésped lee que la disponibilidad puede cambiar a último momento (por ejemplo, si alguien extiende su
            estadía) y que recepción le escribirá por WhatsApp para confirmar: recepción te confirmará por WhatsApp.
          </li>
        </ul>
      </Section>
    </div>
  );
}
