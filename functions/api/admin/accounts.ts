import { json, readSession, type Env } from '../../_lib/env';
import { hashPassword, serviceRequest } from '../../_lib/supabase';
import { denyUnless } from '../../_lib/permissions';
import type { PermissionAction } from '../../../src/shared/permissions';
import { sendCredentialsEmail, type EmailResult } from '../../_lib/email';

/**
 * Alta, listado y baja de cuentas desde el panel.
 *
 * - `type=users`   → usuarios del sistema (tabla `usuarios`; admin / moderador)
 * - `type=clients` → clientes (tabla `clientes`)
 *
 * Las altas hechas por un administrador autenticado NO pasan por captcha: la
 * sesión de administración ya prueba la identidad. El captcha solo protege el
 * login público.
 *
 * Si el alta incluye correo, se le envían las credenciales por Resend sin
 * bloquear la creación de la cuenta.
 */

const USER_ROLES = ['admin', 'moderator'];

interface AccountBody {
  type?: string;
  name?: string;
  username?: string;
  password?: string;
  email?: string;
  phone?: string;
  role?: string;
  hotel_id?: string;
  active?: boolean;
}

function accountType(request: Request): 'users' | 'clients' {
  const value = new URL(request.url).searchParams.get('type');
  return value === 'clients' ? 'clients' : 'users';
}

/**
 * Usuarios del panel: solo el Administrador. Clientes: según los permisos del
 * módulo Clientes en Roles y permisos.
 */
async function authorize(
  env: Env,
  request: Request,
  type: 'clients' | 'users',
  action: PermissionAction
): Promise<Response | null> {
  const session = await readSession(env, request);
  if (!session) return json({ error: 'Sesión no válida o expirada' }, 401);
  if (type === 'users') {
    return session.role === 'admin' ? null : json({ error: 'Solo el Administrador gestiona los usuarios' }, 403);
  }
  return denyUnless(env, session, 'clients', action);
}

export async function handleAccounts(request: Request, env: Env): Promise<Response> {
  const type = accountType(request);
  const table = type === 'clients' ? 'clientes' : 'usuarios';

  if (request.method === 'GET') {
    const denied = await authorize(env, request, type, 'view');
    if (denied) return denied;

    const select =
      type === 'clients'
        ? 'id,name,username,email,phone,active,created_at,last_login,country_iso,country_dial,country_name,gender,age,profession'
        : 'id,name,username,email,role,active,created_at,last_login,hotel_id';

    const result = await serviceRequest<Record<string, unknown>[]>(
      env,
      `${table}?select=${select}&order=created_at.desc&limit=200`
    );

    if (result.error) return json({ error: result.error }, 400);
    return json({ data: result.data ?? [], error: null });
  }

  if (request.method === 'POST') {
    const denied = await authorize(env, request, type, 'create');
    if (denied) return denied;

    const body = (await request.json().catch(() => null)) as AccountBody | null;
    const name = body?.name?.trim() || '';
    const username = body?.username?.trim().toLowerCase() || '';
    const password = body?.password || '';
    const email = body?.email?.trim() || null;
    const phone = body?.phone?.trim() || null;
    const role = (body?.role || 'moderator').trim();

    if (!name || !username || !password) {
      return json({ error: 'Nombre, usuario y contraseña son obligatorios' }, 400);
    }
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
      return json({ error: 'El usuario debe tener entre 3 y 32 caracteres (letras, números, punto, guion)' }, 400);
    }
    if (password.length < 6) {
      return json({ error: 'La contraseña debe tener al menos 6 caracteres' }, 400);
    }
    if (type === 'users' && !USER_ROLES.includes(role)) {
      return json({ error: 'Rol no válido para un usuario del sistema' }, 400);
    }

    const passwordHash = await hashPassword(env, password);
    if (!passwordHash) return json({ error: 'No se pudo procesar la contraseña' }, 500);

    const payload: Record<string, unknown> =
      type === 'clients'
        ? {
            name,
            username,
            email,
            phone,
            password_hash: passwordHash,
            hotel_id: body?.hotel_id || null,
          }
        : {
            name,
            username,
            email,
            role,
            password_hash: passwordHash,
            hotel_id: body?.hotel_id || null,
          };

    // Nunca se devuelve password_hash al navegador.
    const returningColumns =
      type === 'clients'
        ? 'id,name,username,email,phone,active,created_at'
        : 'id,name,username,email,role,active,created_at,hotel_id';

    const result = await serviceRequest<Record<string, unknown>[]>(env, `${table}?select=${returningColumns}`, {
      method: 'POST',
      body: JSON.stringify(payload),
      prefer: 'return=representation',
    });

    if (result.error) {
      const duplicated = /duplicate key|already exists/i.test(result.error);
      return json(
        { error: duplicated ? 'Ese usuario o correo ya existe' : result.error },
        duplicated ? 409 : 400
      );
    }

    // Entrega de credenciales por correo: un fallo del proveedor no revierte el alta.
    let delivery: EmailResult | null = null;
    if (email) {
      const origin = env.APP_URL?.trim() || new URL(request.url).origin;
      delivery = await sendCredentialsEmail(env, {
        to: email,
        name,
        username,
        password,
        role: type === 'clients' ? 'client' : (role as 'admin' | 'moderator'),
        loginUrl: `${origin.replace(/\/$/, '')}/auth/login`,
      });
    }

    return json({ data: result.data?.[0] || null, error: null, emailStatus: delivery }, 201);
  }

  if (request.method === 'PATCH') {
    const denied = await authorize(env, request, type, 'edit');
    if (denied) return denied;

    const id = new URL(request.url).searchParams.get('id');
    if (!id) return json({ error: 'Falta el id de la cuenta' }, 400);

    const body = (await request.json().catch(() => null)) as AccountBody | null;
    if (!body) return json({ error: 'Datos no válidos' }, 400);

    const session = await readSession(env, request);
    const isSelf = session?.sub === id;
    const payload: Record<string, unknown> = {};

    if (typeof body.name === 'string') {
      const name = body.name.trim();
      if (!name) return json({ error: 'El nombre no puede quedar vacío' }, 400);
      payload.name = name;
    }

    if (typeof body.username === 'string') {
      const username = body.username.trim().toLowerCase();
      if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
        return json(
          { error: 'El usuario debe tener entre 3 y 32 caracteres (letras, números, punto, guion)' },
          400
        );
      }
      payload.username = username;
    }

    if (body.email !== undefined) {
      payload.email = typeof body.email === 'string' && body.email.trim() ? body.email.trim() : null;
    }

    if (body.phone !== undefined) {
      payload.phone = typeof body.phone === 'string' && body.phone.trim() ? body.phone.trim() : null;
    }

    if (type === 'users' && body.role !== undefined) {
      const role = body.role.trim();
      if (!USER_ROLES.includes(role)) {
        return json({ error: 'Rol no válido para un usuario del sistema' }, 400);
      }
      if (isSelf && role !== session?.role) {
        return json({ error: 'No podés cambiar tu propio rol' }, 400);
      }
      payload.role = role;
    }

    if (body.active !== undefined) {
      if (isSelf && body.active === false) {
        return json({ error: 'No podés desactivar tu propia cuenta' }, 400);
      }
      payload.active = Boolean(body.active);
    }

    if (body.password) {
      if (body.password.length < 6) {
        return json({ error: 'La contraseña debe tener al menos 6 caracteres' }, 400);
      }
      const passwordHash = await hashPassword(env, body.password);
      if (!passwordHash) return json({ error: 'No se pudo procesar la contraseña' }, 500);
      payload.password_hash = passwordHash;
    }

    if (Object.keys(payload).length === 0) {
      return json({ error: 'No hay cambios para guardar' }, 400);
    }

    const returningColumns =
      type === 'clients'
        ? 'id,name,username,email,phone,active,created_at'
        : 'id,name,username,email,role,active,created_at,hotel_id';

    const result = await serviceRequest<Record<string, unknown>[]>(
      env,
      `${table}?id=eq.${encodeURIComponent(id)}&select=${returningColumns}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
        prefer: 'return=representation',
      }
    );

    if (result.error) {
      const duplicated = /duplicate key|already exists/i.test(result.error);
      return json(
        { error: duplicated ? 'Ese usuario o correo ya existe' : result.error },
        duplicated ? 409 : 400
      );
    }
    if (!result.data?.length) return json({ error: 'La cuenta no existe' }, 404);

    return json({ data: result.data[0], error: null });
  }

  if (request.method === 'DELETE') {
    const denied = await authorize(env, request, type, 'delete');
    if (denied) return denied;

    const id = new URL(request.url).searchParams.get('id');
    if (!id) return json({ error: 'Falta el id de la cuenta' }, 400);

    const session = await readSession(env, request);
    if (session?.sub === id) {
      return json({ error: 'No podés eliminar tu propia cuenta' }, 400);
    }

    const result = await serviceRequest(env, `${table}?id=eq.${encodeURIComponent(id)}`, {
      method: 'DELETE',
      prefer: 'return=minimal',
    });

    if (result.error) return json({ error: result.error }, 400);
    return json({ data: null, error: null });
  }

  return json({ error: 'Método no permitido' }, 405);
}

export const onRequestGet = ({ request, env }: { request: Request; env: Env }) =>
  handleAccounts(request, env);

export const onRequestPost = ({ request, env }: { request: Request; env: Env }) =>
  handleAccounts(request, env);

export const onRequestPatch = ({ request, env }: { request: Request; env: Env }) =>
  handleAccounts(request, env);

export const onRequestDelete = ({ request, env }: { request: Request; env: Env }) =>
  handleAccounts(request, env);
