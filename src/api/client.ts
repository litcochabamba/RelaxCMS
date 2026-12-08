// Supabase REST API Client
// Uses direct REST API calls to Supabase - no SDK dependency

import type { User } from '../types';
import { sessionFetch } from './session';
import type { RolePermissions } from '../shared/permissions';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || '';
// Clave pública de Supabase (`sb_publishable_…`). No es JWT: va solo en `apikey`.
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';

interface SupabaseQueryOptions {
  select?: string;
  filters?: Record<string, unknown>;
  order?: { column: string; ascending?: boolean };
  limit?: number;
  offset?: number;
  head?: boolean;
}

function buildQueryString(options: SupabaseQueryOptions): string {
  const params = new URLSearchParams();

  if (options.select) {
    params.append('select', options.select);
  }

  if (options.filters) {
    Object.entries(options.filters).forEach(([key, value]) => {
      if (value === null) {
        params.append(key, 'is.null');
      } else if (value === true) {
        params.append(key, 'eq.true');
      } else if (value === false) {
        params.append(key, 'eq.false');
      } else if (typeof value === 'number') {
        params.append(key, `eq.${value}`);
      } else if (typeof value === 'string' && value.startsWith('eq.')) {
        params.append(key, value);
      } else {
        params.append(key, `eq.${value}`);
      }
    });
  }

  if (options.order) {
    params.append('order', `${options.order.column}.${options.order.ascending ? 'asc' : 'desc'}`);
  }

  if (options.limit) {
    params.append('limit', String(options.limit));
  }

  if (options.offset) {
    params.append('offset', String(options.offset));
  }

  return params.toString();
}

// Only forward real Supabase JWTs. The local login stores a non-JWT marker, and
// sending it in the Authorization header makes PostgREST reject every request with 401.
async function supabaseRequest<T>(
  table: string,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  body?: unknown,
  options?: SupabaseQueryOptions
): Promise<{ data: T | null; error: string | null; count?: number }> {
  const headers: Record<string, string> = {
    apikey: SUPABASE_PUBLISHABLE_KEY,
    'Content-Type': 'application/json',
  };

  let url = `${SUPABASE_URL}/rest/v1/${table}`;

  if (method === 'GET' && options) {
    const queryString = buildQueryString(options);
    if (queryString) url += `?${queryString}`;
  }

  const response = await fetch(url, {
    method,
    headers: {
      ...headers,
      ...(options?.head ? { Prefer: 'count=exact' } : {}),
      ...(method === 'GET' && !options?.head ? { Prefer: 'return=representation' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    return { data: null, error: errorData.message || `HTTP ${response.status}` };
  }

  if (options?.head) {
    const count = response.headers.get('content-range');
    return { data: null, error: null, count: count ? parseInt(count.split('/')[1]) : 0 };
  }

  if (method === 'DELETE') {
    return { data: null, error: null };
  }

  const data = await response.json().catch(() => null);

  if (data === null) {
    return { data: null, error: 'Respuesta inválida del servidor' };
  }

  return { data: data as T, error: null };
}

// Las escrituras pasan por el backend (Cloudflare Pages Functions en producción,
// middleware de Vite en desarrollo), que guarda la clave secreta de Supabase y valida la
// sesión del CMS. El navegador nunca recibe esa clave.
async function adminWrite<T>(payload: {
  table: string;
  action: 'insert' | 'update' | 'delete';
  data?: unknown;
  filters?: Record<string, unknown>;
}): Promise<{ data: T | null; error: string | null }> {
  try {
    const response = await sessionFetch(`${import.meta.env.BASE_URL}api/admin/db`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const body = (await response.json().catch(() => null)) as
      | { data?: T | null; error?: string | null }
      | null;

    if (!response.ok) {
      return { data: null, error: body?.error || `HTTP ${response.status}` };
    }

    return { data: body?.data ?? null, error: body?.error ?? null };
  } catch {
    return { data: null, error: 'No se pudo conectar con el servidor de administración' };
  }
}

/**
 * Lectura con la clave secreta a través del backend.
 *
 * Las políticas RLS de Supabase esconden las filas inactivas a cualquier token
 * del navegador, incluso al del personal. El panel necesita verlas para poder
 * publicarlas de nuevo, así que las lecturas que piden `includeInactive` pasan
 * por `/api/admin/db`, que valida la sesión y el rol.
 */
async function adminSelectRows<T>(
  table: string,
  options?: { filters?: Record<string, unknown>; order?: { column: string; ascending?: boolean }; limit?: number }
): Promise<{ data: T[] | null; error: string | null }> {
  try {
    const response = await sessionFetch(`${import.meta.env.BASE_URL}api/admin/db`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        table,
        action: 'select',
        filters: options?.filters,
        order: options?.order,
        limit: options?.limit,
      }),
    });

    const body = (await response.json().catch(() => null)) as
      | { data?: T[] | null; error?: string | null }
      | null;

    if (!response.ok) {
      return { data: null, error: body?.error || `HTTP ${response.status}` };
    }

    return { data: body?.data ?? [], error: body?.error ?? null };
  } catch {
    return { data: null, error: 'No se pudo conectar con el servidor de administración' };
  }
}

// Generic CRUD operations

/**
 * `select` devuelve una lista, salvo con `single: true`, que devuelve la primera
 * fila. Las dos firmas evitan que quien consume la consulta reciba `T | T[]` y
 * tenga que adivinar la forma en cada componente.
 */
function selectRows<T>(
  table: string,
  options?: SupabaseQueryOptions & { single?: false }
): Promise<{ data: T[] | null; error: string | null; count?: number }>;
function selectRows<T>(
  table: string,
  options: SupabaseQueryOptions & { single: true }
): Promise<{ data: T | null; error: string | null; count?: number }>;
async function selectRows<T>(
  table: string,
  options?: SupabaseQueryOptions & { single?: boolean }
): Promise<{ data: T | T[] | null; error: string | null; count?: number }> {
  const result = await supabaseRequest<T[]>(table, 'GET', undefined, options);
  if (result.error) return result;
  if (options?.single) {
    const rows = result.data as T[] | null;
    return { data: rows?.[0] ?? null, error: null };
  }
  return result;
}

export const db = {
  // Select with filters
  select: selectRows,

  // Select incluyendo filas inactivas (solo personal del hotel)
  selectAdmin: adminSelectRows,

  // Insert
  async insert<T>(
    table: string,
    data: Record<string, unknown> | Record<string, unknown>[]
  ): Promise<{ data: T | null; error: string | null }> {
    return adminWrite<T>({ table, action: 'insert', data });
  },

  // Update
  async update<T>(
    table: string,
    data: Record<string, unknown>,
    filters: Record<string, unknown>
  ): Promise<{ data: T | null; error: string | null }> {
    return adminWrite<T>({ table, action: 'update', data, filters });
  },

  // Delete
  async delete(
    table: string,
    filters: Record<string, unknown>
  ): Promise<{ data: null; error: string | null }> {
    const result = await adminWrite<null>({ table, action: 'delete', filters });
    return { data: null, error: result.error };
  },

  // Count
  async count(
    table: string,
    filters?: Record<string, unknown>
  ): Promise<{ count: number; error: string | null }> {
    const params = new URLSearchParams();
    if (filters) {
      Object.entries(filters).forEach(([key, value]) => {
        params.append(key, `eq.${value}`);
      });
    }

    const headers: Record<string, string> = {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      'Content-Type': 'application/json',
      Prefer: 'count=exact',
      Range: '0-0',
    };

    const url = `${SUPABASE_URL}/rest/v1/${table}?${params.toString()}`;
    const response = await fetch(url, { method: 'HEAD', headers });

    if (!response.ok) {
      return { count: 0, error: `HTTP ${response.status}` };
    }

    const contentRange = response.headers.get('content-range');
    const count = contentRange ? parseInt(contentRange.split('/')[1]) : 0;
    return { count, error: null };
  },
};

// Registro público: crea la cuenta de cliente y deja la sesión iniciada.
export interface RegisterInput {
  alias: string;
  name: string;
  password: string;
  country_iso: string;
  dial_code: string;
  phone: string;
  email?: string;
  turnstileToken?: string;
}

// Auth API (JWT-based, no Supabase auth)
export const authApi = {
  async login(username: string, password: string, turnstileToken?: string) {
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}api/login`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, turnstileToken: turnstileToken || '' }),
      });

      const body = (await response.json().catch(() => null)) as
        | { user?: User; expiresAt?: number; error?: string }
        | null;

      if (!response.ok || !body?.user) {
        return { data: null, error: body?.error || 'No se pudo iniciar sesión' };
      }

      // La sesión real vive en una cookie HttpOnly; el valor local solo indica
      // que hay sesión iniciada y nunca se envía a Supabase. expiresAt es el
      // vencimiento de esa cookie, para cerrar el panel a tiempo.
      return {
        data: { user: body.user, token: 'session', expiresAt: body.expiresAt ?? null },
        error: null,
      };
    } catch {
      return { data: null, error: 'No se pudo conectar con el servidor' };
    }
  },

  async register(input: RegisterInput) {
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}api/register`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...input,
          email: input.email?.trim() || undefined,
          turnstileToken: input.turnstileToken || '',
        }),
      });

      const body = (await response.json().catch(() => null)) as
        | { user?: User; expiresAt?: number; error?: string }
        | null;

      if (!response.ok || !body?.user) {
        return { data: null, error: body?.error || 'No se pudo crear la cuenta' };
      }

      return {
        data: { user: body.user, token: 'session', expiresAt: body.expiresAt ?? null },
        error: null,
      };
    } catch {
      return { data: null, error: 'No se pudo conectar con el servidor' };
    }
  },
};

// Cuentas de usuarios del sistema y de clientes. Pasa por Pages Functions
// (sesión de administración), así que no requiere captcha ni expone RPCs
// públicas de registro.
export interface AccountInput {
  name: string;
  username: string;
  password: string;
  email?: string;
  phone?: string;
  role?: string;
  hotel_id?: string;
}

export interface AccountUpdateInput {
  name?: string;
  username?: string;
  /** Solo se envía si el administrador escribe una contraseña nueva. */
  password?: string;
  email?: string;
  phone?: string;
  role?: string;
  active?: boolean;
}

export type AccountKind = 'users' | 'clients';

/** Resultado del envío de credenciales al crear una cuenta. */
export interface AccountEmailStatus {
  to: string;
  sent: boolean;
  error?: string;
}

async function accountsRequest<T>(
  kind: AccountKind,
  init: RequestInit & { id?: string }
): Promise<{ data: T | null; error: string | null; emailStatus: AccountEmailStatus | null }> {
  const { id, ...rest } = init;
  const url = `${import.meta.env.BASE_URL}api/admin/accounts?type=${kind}${id ? `&id=${encodeURIComponent(id)}` : ''}`;
  try {
    const response = await sessionFetch(url, rest);
    const body = (await response.json().catch(() => null)) as
      | { data?: T; error?: string | null; emailStatus?: AccountEmailStatus | null }
      | null;
    if (!response.ok) {
      return {
        data: null,
        error: body?.error || 'No se pudo completar la operación',
        emailStatus: null,
      };
    }
    return {
      data: (body?.data ?? null) as T | null,
      error: null,
      emailStatus: body?.emailStatus ?? null,
    };
  } catch {
    return { data: null, error: 'No se pudo conectar con el servidor', emailStatus: null };
  }
}

export const accountsApi = {
  list: <T,>(kind: AccountKind) => accountsRequest<T[]>(kind, { method: 'GET' }),
  create: <T,>(kind: AccountKind, input: AccountInput) =>
    accountsRequest<T>(kind, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }),
  update: <T,>(kind: AccountKind, id: string, input: AccountUpdateInput) =>
    accountsRequest<T>(kind, {
      method: 'PATCH',
      id,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }),
  remove: (kind: AccountKind, id: string) =>
    accountsRequest<null>(kind, { method: 'DELETE', id }),
};

// Solicitudes de reserva del formulario público. Se guardan en la base; si hay
// sesión de cliente, el servidor las vincula a esa cuenta (el navegador nunca
// envía el identificador del cliente).
export interface BookingRequestInput {
  hotel_id: string;
  guest_name: string;
  guest_phone: string;
  guest_email?: string;
  check_in: string;
  check_out: string;
  adults: number;
  children_count: number;
  room_type: string;
  room_unit?: string;
  message?: string;
}

export const bookingApi = {
  async create(input: BookingRequestInput) {
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}api/public/reservation`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });

      const body = (await response.json().catch(() => null)) as
        | { data?: { id?: string | null } | null; error?: string | null }
        | null;

      if (!response.ok) {
        return { id: null, error: body?.error || 'No se pudo enviar la solicitud' };
      }
      return { id: body?.data?.id ?? null, error: null };
    } catch {
      return { id: null, error: 'No se pudo conectar con el servidor' };
    }
  },
};

// Datos que el cliente puede editar desde su cuenta.
export interface ProfileInput {
  name?: string;
  email?: string;
  country_iso?: string;
  dial_code?: string;
  phone?: string;
  gender?: string;
  age?: number | null;
  profession?: string;
}

/**
 * Consulta de una promoción (nombre + celular) antes de abrir WhatsApp.
 * Va al endpoint público porque el CRUD del CMS exige sesión de personal y
 * quien consulta es un visitante; la respuesta se guarda en `consultas` con la
 * marca que lee el feed de RelaxPMS.
 */
export async function submitPromotionInquiry(input: {
  hotel_id: string;
  name: string;
  phone: string;
  email?: string;
  promotion?: string;
}): Promise<{ error: string | null }> {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}api/public/promotion-inquiry`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });

    const body = (await response.json().catch(() => null)) as
      | { error?: string | null }
      | null;

    if (!response.ok) {
      return { error: body?.error || `No se pudo enviar la consulta (HTTP ${response.status}).` };
    }
    return { error: null };
  } catch {
    return { error: 'No se pudo conectar con el servidor' };
  }
}

// Área de cliente (protegida por la cookie de sesión en el servidor).
export const clientApi = {
  async me() {
    try {
      const response = await sessionFetch(`${import.meta.env.BASE_URL}api/client/me`);
      const body = (await response.json().catch(() => null)) as
        | { data?: unknown; error?: string | null }
        | null;
      if (!response.ok) {
        return { data: null, error: body?.error || 'No se pudo cargar tu cuenta' };
      }
      return { data: body?.data ?? null, error: null };
    } catch {
      return { data: null, error: 'No se pudo conectar con el servidor' };
    }
  },

  /** Cancela una reserva pendiente propia; la unidad vuelve a quedar libre. */
  async cancelReservation(id: string) {
    try {
      const response = await sessionFetch(`${import.meta.env.BASE_URL}api/client/reservations`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const body = (await response.json().catch(() => null)) as
        | { data?: { id?: string; status?: string } | null; error?: string | null }
        | null;
      if (!response.ok) {
        return { data: null, error: body?.error || 'No se pudo cancelar la reserva' };
      }
      return { data: body?.data ?? null, error: null };
    } catch {
      return { data: null, error: 'No se pudo conectar con el servidor' };
    }
  },

  async updateProfile(input: ProfileInput) {
    try {
      const response = await sessionFetch(`${import.meta.env.BASE_URL}api/client/me`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const body = (await response.json().catch(() => null)) as
        | { data?: { client?: unknown } | null; error?: string | null }
        | null;
      if (!response.ok) {
        return { data: null, error: body?.error || 'No se pudo guardar el perfil' };
      }
      return { data: body?.data?.client ?? null, error: null };
    } catch {
      return { data: null, error: 'No se pudo conectar con el servidor' };
    }
  },
};

export interface UploadedMedia {
  url: string;
  path: string;
  name: string;
  type: 'image' | 'video';
  size: number;
}

/**
 * Sube una foto o video al bucket público de Supabase Storage. Pasa por el
 * backend porque el navegador no tiene (ni debe tener) la clave secreta de Supabase.
 */
export async function uploadMedia(
  file: File,
  folder: string
): Promise<{ media: UploadedMedia | null; error: string | null }> {
  try {
    const form = new FormData();
    form.append('file', file);
    form.append('folder', folder);

    const response = await sessionFetch(`${import.meta.env.BASE_URL}api/admin/media`, {
      method: 'POST',
      body: form,
    });

    const body = (await response.json().catch(() => null)) as
      | { media?: UploadedMedia; error?: string | null }
      | null;

    if (!response.ok || !body?.media) {
      return { media: null, error: body?.error || `HTTP ${response.status}` };
    }
    return { media: body.media, error: null };
  } catch {
    return { media: null, error: 'No se pudo conectar con el servidor de administración' };
  }
}

export interface CloudinaryUpload {
  url: string;
  publicId: string | null;
  width: number | null;
  height: number | null;
}

/**
 * Sube una imagen o un video a Cloudinary.
 *
 * El backend firma la subida; el API secret no llega al navegador. El archivo
 * viaja directo a Cloudinary, así no pasa por el Functions de Pages.
 */
export async function uploadCloudinaryImage(
  file: File,
  folder = 'relaxweb/galeria'
): Promise<{ upload: CloudinaryUpload | null; error: string | null }> {
  const isVideo = file.type.startsWith('video/');
  if (!isVideo && !file.type.startsWith('image/')) {
    return { upload: null, error: 'El archivo tiene que ser una imagen o un video' };
  }
  // 5 MB de video: un clip mayor tarda demasiado en cargar en el hero y en la
  // galería, sobre todo con datos móviles.
  if (file.size > (isVideo ? 5 : 10) * 1024 * 1024) {
    return {
      upload: null,
      error: isVideo ? 'El video supera los 5 MB' : 'La imagen supera los 10 MB',
    };
  }

  try {
    const signResponse = await sessionFetch(`${import.meta.env.BASE_URL}api/admin/cloudinary-signature`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder }),
    });
    const signBody = (await signResponse.json().catch(() => null)) as
      | {
          data?: {
            cloud_name: string;
            api_key: string;
            timestamp: number;
            signature: string;
            folder: string;
          } | null;
          error?: string | null;
        }
      | null;

    const signed = signBody?.data;
    if (!signResponse.ok || !signed) {
      return { upload: null, error: signBody?.error || `No se pudo firmar la subida (HTTP ${signResponse.status})` };
    }

    const form = new FormData();
    form.append('file', file);
    form.append('api_key', signed.api_key);
    form.append('timestamp', String(signed.timestamp));
    form.append('signature', signed.signature);
    form.append('folder', signed.folder);

    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(signed.cloud_name)}/${isVideo ? 'video' : 'image'}/upload`,
      { method: 'POST', body: form }
    );
    const body = (await response.json().catch(() => null)) as
      | {
          secure_url?: string;
          public_id?: string;
          width?: number;
          height?: number;
          error?: { message?: string } | null;
        }
      | null;

    if (!response.ok || !body?.secure_url) {
      const detail = body?.error?.message || `Cloudinary respondió HTTP ${response.status}`;
      return {
        upload: null,
        error: /missing permissions|not allowed/i.test(detail)
          ? 'La API key de Cloudinary no tiene permiso para subir imágenes. Habilitalo en Cloudinary → Settings → API Keys.'
          : detail,
      };
    }

    return {
      upload: {
        url: body.secure_url,
        publicId: body.public_id || null,
        width: body.width || null,
        height: body.height || null,
      },
      error: null,
    };
  } catch {
    return { upload: null, error: 'No se pudo subir la imagen a Cloudinary' };
  }
}

/** Borra un archivo del bucket a partir de su ruta relativa. */
export async function deleteMedia(path: string): Promise<{ error: string | null }> {
  try {
    const response = await sessionFetch(`${import.meta.env.BASE_URL}api/admin/media`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    });
    const body = (await response.json().catch(() => null)) as { error?: string | null } | null;
    return { error: response.ok ? null : body?.error || `HTTP ${response.status}` };
  } catch {
    return { error: 'No se pudo conectar con el servidor de administración' };
  }
}

/** Extrae la ruta interna (`atractivos/...`) desde una URL pública del bucket. */
export function storagePathFromUrl(url: string): string | null {
  const marker = '/storage/v1/object/public/';
  const index = url.indexOf(marker);
  if (index < 0) return null;
  const rest = url.slice(index + marker.length);
  const slash = rest.indexOf('/');
  if (slash < 0) return null;
  const path = rest.slice(slash + 1).split('?')[0];
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

export interface CloudinaryImage {
  url: string;
  name: string;
  width: number | null;
  height: number | null;
}

/** Imágenes ya subidas a una carpeta de Cloudinary (solo personal del hotel). */
export async function listCloudinaryImages(
  folder: string
): Promise<{ images: CloudinaryImage[]; error: string | null }> {
  try {
    const response = await sessionFetch(
      `${import.meta.env.BASE_URL}api/admin/cloudinary-images?folder=${encodeURIComponent(folder)}`
    );
    const body = (await response.json().catch(() => null)) as
      | { data?: CloudinaryImage[] | null; error?: string | null }
      | null;
    if (!response.ok || !Array.isArray(body?.data)) {
      return { images: [], error: body?.error || `HTTP ${response.status}` };
    }
    return { images: body.data, error: null };
  } catch {
    return { images: [], error: 'No se pudo conectar con el servidor de administración' };
  }
}

/**
 * Ruta por calle para «Cerca de todo» (solo personal). La calcula el servidor
 * con OSRM; el CMS la guarda junto al lugar.
 */
export async function computeNearbyRoute(params: {
  from: { lat: number; lng: number };
  to: { lat: number; lng: number };
  via: { lat: number; lng: number } | null;
  mode: 'car' | 'walk';
}): Promise<{ route: Array<[number, number]> | null; error: string | null }> {
  try {
    const response = await sessionFetch(`${import.meta.env.BASE_URL}api/admin/route`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const body = (await response.json().catch(() => null)) as
      | { data?: { route?: Array<[number, number]> } | null; error?: string | null }
      | null;
    const route = body?.data?.route;
    if (!response.ok || !Array.isArray(route)) {
      return { route: null, error: body?.error || `HTTP ${response.status}` };
    }
    return { route, error: null };
  } catch {
    return { route: null, error: 'No se pudo conectar con el servidor de administración' };
  }
}

// Roles y permisos del panel (ver src/shared/permissions.ts).
export interface PermissionsPayload {
  role: string;
  moderator: RolePermissions;
}

async function permissionsRequest(init: RequestInit): Promise<{ data: PermissionsPayload | null; error: string | null }> {
  try {
    const response = await sessionFetch(`${import.meta.env.BASE_URL}api/admin/permissions`, init);
    const body = (await response.json().catch(() => null)) as { data?: PermissionsPayload; error?: string | null } | null;
    if (!response.ok) return { data: null, error: body?.error || 'No se pudieron cargar los permisos' };
    return { data: body?.data ?? null, error: null };
  } catch {
    return { data: null, error: 'No se pudo conectar con el servidor' };
  }
}

export const permissionsApi = {
  get: () => permissionsRequest({ method: 'GET' }),
  save: (hotelId: string, moderator: RolePermissions) =>
    permissionsRequest({
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hotel_id: hotelId, moderator }),
    }),
};
