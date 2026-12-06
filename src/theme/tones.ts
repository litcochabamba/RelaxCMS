/**
 * Tonos oscuros del sitio. Cada tono redefine la gama `gray` de Tailwind
 * (variables --gray-50 … --gray-950 en index.css) y el color secundario de
 * marca (navbar, footer, notificaciones). Se elige en Panel › Configuración.
 */
export type ToneId = 'azul' | 'grafito';

export interface Tone {
  id: ToneId;
  name: string;
  description: string;
  /** Color de navbar, footer y botones oscuros. */
  base: string;
  /** Muestras para el selector, de claro a oscuro. */
  swatches: string[];
}

export const TONES: Tone[] = [
  {
    id: 'azul',
    name: 'Azul noche',
    description: 'El tono original: grises con un matiz azulado.',
    base: '#1a1a2e',
    swatches: ['#f3f4f6', '#9ca3af', '#4b5563', '#1f2937', '#111827'],
  },
  {
    id: 'grafito',
    name: 'Grafito cálido',
    description: 'Casi negro con un matiz cálido, sin azul.',
    base: '#22211e',
    swatches: ['#efeee9', '#a8a49b', '#66625a', '#33312d', '#22211e'],
  },
];

export const DEFAULT_TONE: ToneId = 'azul';
export const TONE_CONFIG_KEY = 'theme_tone';
const STORAGE_KEY = 'relax-tone';

export function isToneId(value: unknown): value is ToneId {
  return value === 'azul' || value === 'grafito';
}

/**
 * Aplica el tono al documento. Con «azul» el color secundario sigue siendo el
 * que se guarda en los datos del hotel; con otro tono se usa el del tono.
 */
export function applyTone(tone: ToneId, secondaryFromHotel?: string) {
  const root = document.documentElement;
  root.dataset.tone = tone;
  const def = TONES.find((item) => item.id === tone) ?? TONES[0];
  const secondary = tone === 'azul' ? secondaryFromHotel || def.base : def.base;
  root.style.setProperty('--brand-secondary', secondary);
  try {
    localStorage.setItem(STORAGE_KEY, tone);
  } catch {
    /* sin almacenamiento: solo se pierde el arranque sin parpadeo */
  }
}

/** Tono guardado en este navegador, para pintarlo antes de que llegue la base. */
export function cachedTone(): ToneId {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return isToneId(value) ? value : DEFAULT_TONE;
  } catch {
    return DEFAULT_TONE;
  }
}

/** El azul por defecto guardado en el CMS (#1a1a2e) pasa a seguir el tono elegido. */
export function toneColor(color: string): string {
  return color.trim().toLowerCase() === '#1a1a2e' ? 'var(--brand-secondary)' : color;
}
