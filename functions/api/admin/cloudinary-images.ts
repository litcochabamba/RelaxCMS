import { json, readSession, type Env } from '../../_lib/env';
import { ALLOWED_FOLDERS } from './cloudinary-signature';

/**
 * Lista las imágenes ya subidas a una carpeta de Cloudinary (solo personal).
 *
 *   GET /api/admin/cloudinary-images?folder=relaxweb/headers
 *
 * Usa la Search API con la API key del servidor: el secret no sale de aquí.
 * Las cuentas nuevas de Cloudinary usan carpetas dinámicas (`asset_folder`)
 * y las antiguas carpetas fijas (`folder`); se prueba la primera y, si la
 * cuenta no la reconoce, la segunda.
 */

interface CloudinaryResource {
  secure_url?: string;
  public_id?: string;
  width?: number;
  height?: number;
  created_at?: string;
}

export async function handleCloudinaryImages(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'GET') return json({ error: 'Método no permitido' }, 405);

  const session = await readSession(env, request);
  if (!session) return json({ error: 'Sesión no válida o expirada' }, 401);
  if (session.role !== 'admin' && session.role !== 'moderator') {
    return json({ error: 'La cuenta no tiene permisos de administración' }, 403);
  }

  const cloudName = (env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = (env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = (env.CLOUDINARY_API_SECRET || '').trim();
  if (!cloudName || !apiKey || !apiSecret) {
    return json({ error: 'Cloudinary no está configurado.' }, 503);
  }

  const folder = (new URL(request.url).searchParams.get('folder') || '').trim();
  if (!ALLOWED_FOLDERS.has(folder)) return json({ error: 'Carpeta no válida' }, 400);

  const search = (expression: string) =>
    fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/resources/search`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${btoa(`${apiKey}:${apiSecret}`)}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        expression: `resource_type:image AND ${expression}="${folder}"`,
        sort_by: [{ created_at: 'desc' }],
        max_results: 100,
      }),
    });

  try {
    let response = await search('asset_folder');
    if (response.status === 400) response = await search('folder');
    const body = (await response.json().catch(() => null)) as
      | { resources?: CloudinaryResource[]; error?: { message?: string } }
      | null;

    if (!response.ok) {
      const detail = body?.error?.message || `HTTP ${response.status}`;
      return json(
        {
          error: /permission|not allowed/i.test(detail)
            ? 'La API key de Cloudinary no tiene permiso para listar imágenes.'
            : `Cloudinary: ${detail}`,
        },
        502
      );
    }

    const images = (body?.resources || [])
      .filter((item) => typeof item.secure_url === 'string')
      .map((item) => ({
        url: item.secure_url as string,
        name: (item.public_id || '').split('/').pop() || 'imagen',
        width: item.width ?? null,
        height: item.height ?? null,
      }));
    return json({ data: images, error: null });
  } catch {
    return json({ error: 'No se pudo consultar Cloudinary' }, 502);
  }
}

export const onRequestGet = ({ request, env }: { request: Request; env: Env }) =>
  handleCloudinaryImages(request, env);
