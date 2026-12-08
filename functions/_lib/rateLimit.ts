import type { Env } from './env';
import { serviceRequest } from './supabase';

/**
 * Límite de reintentos del registro.
 *
 * Dos contadores globales (no por hotel), en `intentos_registro`:
 *  - alias + IP: 2 intentos cada 30 minutos.
 *  - IP: 10 intentos cada 30 minutos. Es alto a propósito: en una casa puede
 *    haber varias personas registrándose desde la misma IP, y el servidor no
 *    debe dejar afuera a las demás. No hay bloqueo permanente: la ventana se
 *    reinicia sola y la IP se guarda hasheada.
 *
 * Si el limitador falla (por ejemplo, la base no responde), el registro sigue
 * adelante: el captcha continúa siendo la barrera principal.
 */
const ALIAS_LIMIT = 2;
const IP_LIMIT = 10;
const WINDOW_MINUTES = 30;

export interface AttemptResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for') || '';
  const forwardedIp = forwarded.split(',')[0].trim();
  return (request.headers.get('CF-Connecting-IP') || forwardedIp || 'desconocida').trim();
}

async function registerAttempt(
  env: Env,
  key: string,
  limit: number,
  windowMinutes: number = WINDOW_MINUTES
): Promise<AttemptResult> {
  const result = await serviceRequest<Array<{ allowed: boolean; retry_after_seconds: number }>>(
    env,
    'rpc/check_registration_attempt',
    {
      method: 'POST',
      body: JSON.stringify({ p_key: key, p_limit: limit, p_window_minutes: windowMinutes }),
    }
  );

  if (result.error || !result.data?.length) {
    console.error('[rateLimit] no se pudo contar el intento:', result.error);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  const row = result.data[0];
  return {
    allowed: row.allowed !== false,
    retryAfterSeconds: Number(row.retry_after_seconds) || 0,
  };
}

export async function checkRegistrationAttempts(
  env: Env,
  request: Request,
  alias: string
): Promise<AttemptResult> {
  const ipHash = await sha256Hex(clientIp(request));

  const aliasAttempt = await registerAttempt(env, `alias:${alias}|ip:${ipHash}`, ALIAS_LIMIT);
  if (!aliasAttempt.allowed) return aliasAttempt;

  return registerAttempt(env, `ip:${ipHash}`, IP_LIMIT);
}

/**
 * Límite de intentos del login. Tres contadores en `intentos_registro`, cada
 * uno con ventana de 15 minutos (la clave del usuario va hasheada):
 *
 *  - usuario + IP: 5 intentos. Es el que frena la fuerza bruta normal y no
 *    deja que un tercero bloquee la cuenta real desde otra IP.
 *  - IP: 20 intentos, para quien prueba muchos usuarios desde un mismo lugar.
 *    Es alto a propósito: en un hostal varias personas comparten la IP.
 *  - usuario (cualquier IP): 50 intentos, contra ataques repartidos entre muchas IP.
 *
 * Un ingreso correcto reinicia el contador usuario + IP. Si el limitador
 * falla, el login sigue: el captcha continúa siendo la barrera principal.
 */
const LOGIN_WINDOW_MINUTES = 15;
const LOGIN_PAIR_LIMIT = 5;
const LOGIN_IP_LIMIT = 20;
const LOGIN_USER_LIMIT = 50;

async function loginKeys(request: Request, username: string) {
  const ipHash = await sha256Hex(clientIp(request));
  const userHash = await sha256Hex(username.trim().toLowerCase());
  return {
    pair: `login:user:${userHash}|ip:${ipHash}`,
    ip: `login:ip:${ipHash}`,
    user: `login:user:${userHash}`,
  };
}

export async function checkLoginAttempts(
  env: Env,
  request: Request,
  username: string
): Promise<AttemptResult> {
  const keys = await loginKeys(request, username);

  const pair = await registerAttempt(env, keys.pair, LOGIN_PAIR_LIMIT, LOGIN_WINDOW_MINUTES);
  if (!pair.allowed) return pair;

  const ip = await registerAttempt(env, keys.ip, LOGIN_IP_LIMIT, LOGIN_WINDOW_MINUTES);
  if (!ip.allowed) return ip;

  return registerAttempt(env, keys.user, LOGIN_USER_LIMIT, LOGIN_WINDOW_MINUTES);
}

/** Ingreso correcto: se reinicia el contador usuario + IP. */
export async function clearLoginAttempts(env: Env, request: Request, username: string): Promise<void> {
  const keys = await loginKeys(request, username);
  await serviceRequest(env, `intentos_registro?attempt_key=eq.${encodeURIComponent(keys.pair)}`, {
    method: 'DELETE',
    prefer: 'return=minimal',
  });
}

/** Contacto público: 5 mensajes por IP cada 30 minutos. */
export async function checkInquiryAttempts(env: Env, request: Request): Promise<AttemptResult> {
  const ipHash = await sha256Hex(clientIp(request));
  return registerAttempt(env, `inquiry:ip:${ipHash}`, 5, WINDOW_MINUTES);
}

/** Comentarios públicos: 5 por IP cada 30 minutos (igual que contacto). */
export async function checkCommentAttempts(env: Env, request: Request): Promise<AttemptResult> {
  const ipHash = await sha256Hex(clientIp(request));
  return registerAttempt(env, `comment:ip:${ipHash}`, 5, WINDOW_MINUTES);
}

/** Borra contadores viejos cada tanto para que la tabla no crezca sin límite. */
export async function pruneOldAttempts(env: Env): Promise<void> {
  if (Math.random() > 0.05) return;
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  await serviceRequest(env, `intentos_registro?updated_at=lt.${encodeURIComponent(cutoff)}`, {
    method: 'DELETE',
    prefer: 'return=minimal',
  });
}
