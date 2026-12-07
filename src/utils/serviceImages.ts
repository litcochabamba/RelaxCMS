/**
 * Fotos por defecto de los servicios (public/services). Si un servicio no
 * tiene foto ni video propio en el panel, se usa la que le corresponde por su
 * nombre o, si el nombre cambió, por su icono. Una foto subida desde el panel
 * siempre tiene prioridad.
 */

const FILES = {
  televisor: 'televisor.webp',
  wifi: 'wi-fi.webp',
  ducha: 'ducha_caliente.webp',
  ventilador: 'ventilador.webp',
  desayuno: 'desayuno.webp',
} as const;

type FallbackKey = keyof typeof FILES;

/** Nombres (sin acentos, en minúsculas) que reconoce cada foto. */
const BY_NAME: Record<string, FallbackKey> = {
  tv: 'televisor',
  televisor: 'televisor',
  television: 'televisor',
  tele: 'televisor',
  wifi: 'wifi',
  'wi fi': 'wifi',
  internet: 'wifi',
  'ducha caliente': 'ducha',
  ducha: 'ducha',
  'agua caliente': 'ducha',
  ventilador: 'ventilador',
  desayuno: 'desayuno',
};

/** Icono del panel → foto, por si el servicio se renombra. */
const BY_ICON: Record<string, FallbackKey> = {
  Tv: 'televisor',
  Wifi: 'wifi',
  ShowerHead: 'ducha',
  Wind: 'ventilador',
  Fan: 'ventilador',
  Soup: 'desayuno',
  Coffee: 'desayuno',
};

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Foto por defecto del servicio, o null si no tiene una. */
export function serviceFallbackImage(service: { name?: string | null; icon?: string | null }): string | null {
  const key = BY_NAME[normalize(service.name || '')] || (service.icon ? BY_ICON[service.icon] : undefined);
  return key ? `${import.meta.env.BASE_URL}services/${FILES[key]}` : null;
}

/** Lo que se muestra: la foto o video del panel y, si no hay, la por defecto. */
export function serviceImage(service: {
  name?: string | null;
  icon?: string | null;
  image_url?: string | null;
}): string | null {
  return service.image_url?.trim() || serviceFallbackImage(service);
}
