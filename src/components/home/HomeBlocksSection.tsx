import { Link } from 'react-router-dom';
import type { HomeBlock, HomeBlockPlacement } from '../../types';
import { toneColor } from '../../theme/tones';

/** El tono del tema se guarda como el azul original y se pinta con el tono elegido. */
const THEME_TONE_HEX = '#1a1a2e';

export const PLACEMENT_LABELS: Record<HomeBlockPlacement, string> = {
  showcase: 'Información',
  services: 'Servicios del hotel',
  booking: 'Reservas',
  attractions: 'Atractivos',
  comments: 'Comentarios',
};

const PLACEMENTS = Object.keys(PLACEMENT_LABELS) as HomeBlockPlacement[];

export function defaultBlock(kind: HomeBlock['kind'], after: HomeBlockPlacement): HomeBlock {
  return {
    id: `bloque-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kind,
    after,
    title: kind === 'aviso' ? 'Ofertas de temporada' : 'Novedades del hotel',
    text:
      kind === 'aviso'
        ? 'Descubre las promociones vigentes y reserva con precio especial.'
        : 'Descuentos y paquetes vigentes · Consulta en recepción',
    image_url: '',
    height: kind === 'aviso' ? 340 : 56,
    bg: kind === 'aviso' ? THEME_TONE_HEX : '#d4af37',
    fg: kind === 'aviso' ? '#ffffff' : THEME_TONE_HEX,
    button_label: 'Ir a promociones',
    button_href: '/promociones',
    speed: kind === 'cinta' ? 22 : 0,
    active: true,
  };
}

/** Orden de la página: los bloques se listan y se guardan en ese orden. */
export function sortHomeBlocks(blocks: HomeBlock[]): HomeBlock[] {
  return blocks
    .map((block, index) => ({ block, index }))
    .sort((a, b) => PLACEMENTS.indexOf(a.block.after) - PLACEMENTS.indexOf(b.block.after) || a.index - b.index)
    .map(({ block }) => block);
}

/**
 * Lee `home_blocks` de la configuración. Tolera valores viejos o corruptos:
 * cualquier bloque inválido se descarta en lugar de romper la página.
 *
 * Para el sitio (`forSite`), el azul original se cambia por el tono del tema.
 * El editor recibe colores hexadecimales, que es lo que acepta el selector de
 * color; si ya se había guardado el tono como variable, vuelve a ser el azul.
 */
export function parseHomeBlocks(value?: string | null, forSite = true): HomeBlock[] {
  const color = (raw: unknown, fallback: string) => {
    const text = typeof raw === 'string' && raw.trim() ? raw.trim() : fallback;
    if (forSite) return toneColor(text);
    return text === 'var(--brand-secondary)' ? THEME_TONE_HEX : text;
  };
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
      .map((item, index) => {
        const kind = item.kind === 'cinta' ? 'cinta' : 'aviso';
        // Los bloques viejos ubicados debajo del hero se reubican después de
        // Información: ese primer espacio ya no admite avisos. Los que iban
        // después de «Habitaciones» (sección eliminada) quedan en el mismo
        // lugar: después de Servicios, antes de Reservas.
        const requested =
          item.after === 'hero' || item.after === 'availability'
            ? 'showcase'
            : item.after === 'rooms'
              ? 'services'
              : item.after;
        const after = PLACEMENTS.includes(requested as HomeBlockPlacement)
          ? (requested as HomeBlockPlacement)
          : 'showcase';
        const height = Number(item.height);
        const speed = Number(item.speed);
        return {
          id: typeof item.id === 'string' && item.id ? item.id : `bloque-${index}`,
          kind,
          after,
          title: typeof item.title === 'string' ? item.title : '',
          text: typeof item.text === 'string' ? item.text : '',
          image_url: typeof item.image_url === 'string' ? item.image_url : '',
          height: Number.isFinite(height) ? Math.min(Math.max(height, 120), 1200) : 340,
          bg: color(item.bg, THEME_TONE_HEX),
          fg: color(item.fg, '#ffffff'),
          button_label: typeof item.button_label === 'string' ? item.button_label : '',
          button_href: typeof item.button_href === 'string' ? item.button_href : '',
          speed: Number.isFinite(speed) ? Math.min(Math.max(speed, 0), 120) : 0,
          active: item.active !== false,
        } satisfies HomeBlock;
      });
  } catch {
    return [];
  }
}

/** Un bloque se pinta si está activo; una cinta, además, necesita texto. */
function isShown(block: HomeBlock) {
  return block.active && (block.kind === 'aviso' || Boolean(block.text || block.title));
}

/** Primer bloque que se ve justo después de una sección, si hay alguno. */
export function firstBlockAfter(blocks: HomeBlock[], after: HomeBlockPlacement): HomeBlock | null {
  return blocks.find((block) => block.after === after && isShown(block)) ?? null;
}

function BlockButton({ block }: { block: HomeBlock }) {
  if (!block.button_label.trim() || !block.button_href.trim()) return null;
  const className =
    'inline-flex items-center justify-center rounded-lg px-7 py-3 text-label font-semibold uppercase tracking-wider transition-opacity hover:opacity-85';
  const style = { backgroundColor: block.fg, color: block.bg };

  if (/^https?:\/\//i.test(block.button_href)) {
    return (
      <a href={block.button_href} target="_blank" rel="noreferrer" className={className} style={style}>
        {block.button_label}
      </a>
    );
  }

  return (
    <Link to={block.button_href} className={className} style={style}>
      {block.button_label}
    </Link>
  );
}

function AvisoBlock({ block }: { block: HomeBlock }) {
  return (
    <section
      className="relative flex w-full items-center justify-center overflow-hidden"
      style={{ backgroundColor: block.bg, minHeight: block.height }}
    >
      {block.image_url ? (
        <>
          <img
            src={block.image_url}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
            loading="lazy"
          />
          <div
            className="absolute inset-0"
            style={{ background: `linear-gradient(180deg, color-mix(in srgb, ${block.bg} 60%, transparent), color-mix(in srgb, ${block.bg} 90%, transparent))` }}
          />
        </>
      ) : null}

      <div
        className="relative mx-auto flex w-full max-w-4xl flex-col items-center justify-center gap-4 px-6 py-14 text-center"
        style={{ color: block.fg, minHeight: block.height }}
      >
        {block.title ? <h2 className="font-serif text-title">{block.title}</h2> : null}
        {block.text ? (
          <p className="max-w-2xl text-body leading-relaxed opacity-90">{block.text}</p>
        ) : null}
        <BlockButton block={block} />
      </div>
    </section>
  );
}

function CintaBlock({ block }: { block: HomeBlock }) {
  const content = block.text || block.title;

  if (block.speed <= 0) {
    return (
      <div
        className="w-full px-6 py-3 text-center text-label font-medium uppercase tracking-[0.18em]"
        style={{ backgroundColor: block.bg, color: block.fg }}
      >
        {content}
      </div>
    );
  }

  return (
    <div
      className="flex w-full overflow-hidden py-3"
      style={{ backgroundColor: block.bg, color: block.fg }}
      role="marquee"
    >
      {[0, 1].map((copy) => (
        <div
          key={copy}
          aria-hidden={copy === 1}
          className="animate-marquee flex shrink-0 items-center gap-10 whitespace-nowrap pl-10 text-label font-medium uppercase tracking-[0.18em]"
          style={{ animationDuration: `${block.speed}s` }}
        >
          <span>{content}</span>
          {block.title && block.title !== content ? <span aria-hidden>·</span> : null}
          {block.title && block.title !== content ? <span>{block.title}</span> : null}
          <span aria-hidden>·</span>
        </div>
      ))}
    </div>
  );
}

/** Bloques activos ubicados después de una sección concreta de la home. */
export default function HomeBlocksSection({
  blocks,
  after,
}: {
  blocks: HomeBlock[];
  after: HomeBlockPlacement;
}) {
  const visible = blocks.filter((block) => block.after === after && isShown(block));
  if (visible.length === 0) return null;

  return (
    <>
      {visible.map((block) =>
        block.kind === 'cinta' ? (
          <CintaBlock key={block.id} block={block} />
        ) : (
          <AvisoBlock key={block.id} block={block} />
        )
      )}
    </>
  );
}
