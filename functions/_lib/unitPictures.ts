import type { Env } from './env';
import type { CmsUnitRow, PmsCatalog } from './pmsCatalog';

/**
 * Fotos de las unidades: de RelaxPMS a Cloudinary.
 *
 * El PMS guarda una foto por habitación (`rooms.picture`) y la expone en
 * `room-catalog` como `picture_url`. RelaxWeb nunca muestra esa dirección: la
 * copia a Cloudinary (`relaxweb/unidades/pms-<id>`) y guarda solo la URL de
 * Cloudinary en `unidades_habitacion.image_url`.
 *
 * Para saber si la foto cambió sin guardar la URL del PMS (la tabla de
 * unidades la lee el sitio público), se guarda una huella HMAC de esa URL en
 * `image_source_hash`. Las fotos del PMS cambian de URL cuando se reemplazan
 * (llevan un sufijo de tiempo), así que la huella basta para detectarlo.
 */

export const PICTURE_FOLDER = 'relaxweb/unidades';
/** Fotos por llamada: cada una son 1-2 subpeticiones más el PATCH de la unidad. */
export const PICTURE_BATCH = 10;

const MAX_PICTURE_BYTES = 10 * 1024 * 1024;

const clean = (value: unknown) => String(value ?? '').trim();

function hex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/** Clave de la huella: la de la integración, que solo conoce el servidor. */
function hashKey(env: Env): string {
  return clean(env.RELAXPMS_API_KEY) || clean(env.INTEGRATIONS_API_KEY) || 'relaxweb-unit-pictures';
}

export async function pictureHash(env: Env, url: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(hashKey(env)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(url));
  return hex(signature).slice(0, 40);
}

export interface PictureTask {
  unit_id: string;
  pms_id: number;
  name: string;
  source: string;
  hash: string;
}

export interface PicturePlan {
  /** Habitaciones del PMS (ya importadas) que tienen foto. */
  with_picture: number;
  /** Nuevas o cambiadas: hay que subirlas. */
  pending: PictureTask[];
  /** La habitación ya no tiene foto en el PMS: se quita de la unidad. */
  remove: Array<{ unit_id: string; pms_id: number; name: string }>;
}

/** Compara las fotos del PMS con lo que ya tiene cada unidad del CMS. */
export async function buildPicturePlan(env: Env, catalog: PmsCatalog, units: CmsUnitRow[]): Promise<PicturePlan> {
  const unitByPms = new Map<number, CmsUnitRow>();
  for (const unit of units) {
    if (unit.pms_id !== null) unitByPms.set(Number(unit.pms_id), unit);
  }

  const plan: PicturePlan = { with_picture: 0, pending: [], remove: [] };
  for (const room of catalog.rooms) {
    const unit = unitByPms.get(Number(room.pms_id));
    if (!unit) continue;
    const source = clean(room.picture_url);

    if (!/^https?:\/\//i.test(source)) {
      if (unit.image_url || unit.image_source_hash) {
        plan.remove.push({ unit_id: unit.id, pms_id: Number(room.pms_id), name: unit.name });
      }
      continue;
    }

    plan.with_picture += 1;
    const hash = await pictureHash(env, source);
    if (unit.image_url && unit.image_source_hash === hash) continue;
    plan.pending.push({ unit_id: unit.id, pms_id: Number(room.pms_id), name: unit.name, source, hash });
  }
  return plan;
}

async function sha1Hex(value: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(value)));
}

/**
 * Las fotos de un PMS local (`http://localhost:5173/01.jpg`) no las puede
 * descargar Cloudinary: en ese caso se descargan acá y se suben los bytes.
 */
function isPrivateSource(url: URL): boolean {
  return url.protocol === 'http:' || /^(localhost|127\.|0\.0\.0\.0|\[::1\]|10\.|192\.168\.)/i.test(url.hostname);
}

/** Sube (o reemplaza) la foto de una unidad. Devuelve la URL de Cloudinary. */
export async function uploadUnitPicture(env: Env, pmsId: number, source: string): Promise<string> {
  const cloudName = clean(env.CLOUDINARY_CLOUD_NAME);
  const apiKey = clean(env.CLOUDINARY_API_KEY);
  const apiSecret = clean(env.CLOUDINARY_API_SECRET);
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error('Cloudinary no está configurado (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET).');
  }

  const sourceUrl = new URL(source);
  let file: Blob | string = source;
  if (isPrivateSource(sourceUrl)) {
    const response = await fetch(source);
    if (!response.ok) throw new Error(`El PMS respondió HTTP ${response.status} al pedir la foto`);
    const blob = await response.blob();
    if (blob.size > MAX_PICTURE_BYTES) throw new Error('La foto del PMS supera los 10 MB');
    file = blob;
  }

  const publicId = `pms-${pmsId}`;
  const timestamp = Math.floor(Date.now() / 1000);
  // Parámetros firmados, en orden alfabético, más el secret.
  const signature = await sha1Hex(
    `folder=${PICTURE_FOLDER}&invalidate=true&overwrite=true&public_id=${publicId}&timestamp=${timestamp}${apiSecret}`
  );

  const form = new FormData();
  if (typeof file === 'string') form.append('file', file);
  else form.append('file', file, `${publicId}.jpg`);
  form.append('api_key', apiKey);
  form.append('timestamp', String(timestamp));
  form.append('signature', signature);
  form.append('folder', PICTURE_FOLDER);
  form.append('public_id', publicId);
  form.append('overwrite', 'true');
  form.append('invalidate', 'true');

  const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, {
    method: 'POST',
    body: form,
  });
  const body = (await response.json().catch(() => null)) as
    | { secure_url?: string; error?: { message?: string } }
    | null;
  if (!response.ok || !body?.secure_url) {
    throw new Error(body?.error?.message || `Cloudinary respondió HTTP ${response.status}`);
  }
  return body.secure_url;
}
