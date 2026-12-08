import { json, readSession, type Env } from '../../_lib/env';
import { serviceRequest } from '../../_lib/supabase';
import { denyUnless } from '../../_lib/permissions';
import {
  buildCatalogPlan,
  fetchPmsCatalog,
  sameText,
  uniqueSlug,
  unitName,
  type CmsTypeRow,
  type CmsUnitRow,
} from '../../_lib/pmsCatalog';
import { buildPicturePlan, PICTURE_BATCH, uploadUnitPicture } from '../../_lib/unitPictures';

/**
 * Importación del catálogo de RelaxPMS al CMS (solo personal del hotel).
 *
 *   GET  /api/admin/pms-import?hotel_id=…                → vista previa, no escribe nada
 *   POST /api/admin/pms-import  { step: 'data' }          → aplica una tanda de datos
 *   POST /api/admin/pms-import  { step: 'pictures' }      → copia una tanda de fotos
 *
 * Todo trabaja en tandas: el plan gratuito de Cloudflare permite ~50
 * subpeticiones por llamada, y cada escritura en Supabase o subida a
 * Cloudinary cuenta. Cada tanda vuelve a calcular el plan con datos frescos,
 * así que repetirla continúa donde quedó la anterior; la respuesta trae
 * `has_more` y el panel llama de nuevo hasta terminar.
 *
 * El PMS es la fuente de verdad de la estructura; el CMS conserva su contenido
 * editorial. La vista previa y la aplicación calculan el mismo plan con los
 * mismos datos, así que el botón nunca aplica algo distinto de lo mostrado.
 *
 * `GET` es de solo lectura: se puede abrir las veces que haga falta. `POST` es
 * idempotente por `pms_id`: correrlo dos veces no duplica tipos ni unidades.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface AdminContext {
  hotelId: string;
}

/** Sesión válida, rol del panel y pertenencia al hotel pedido. */
async function readAdmin(env: Env, request: Request, hotelId: string): Promise<Response | AdminContext> {
  if (!UUID.test(hotelId)) return json({ error: 'Hotel no válido' }, 400);

  const session = await readSession(env, request);
  if (!session) return json({ error: 'Sesión no válida o expirada' }, 401);
  // Importa tipos, unidades y fotos a la Galería: vista previa = Ver; importar = Crear.
  const denied = await denyUnless(env, session, 'rooms', request.method === 'GET' ? 'view' : 'create');
  if (denied) return denied;

  const user = await serviceRequest<Array<{ hotel_id: string | null }>>(
    env,
    `usuarios?id=eq.${encodeURIComponent(session.sub)}&select=hotel_id&limit=1`
  );
  if (user.status === 503) return json({ error: 'Servicio no disponible. Probá más tarde.' }, 503);
  if (user.error || !user.data?.length) return json({ error: 'La cuenta no existe' }, 403);
  if ((user.data[0].hotel_id || '') !== hotelId) {
    return json({ error: 'La cuenta no pertenece a ese hotel' }, 403);
  }

  return { hotelId };
}

type CmsCatalogResult =
  | { ok: true; types: CmsTypeRow[]; units: CmsUnitRow[] }
  | { ok: false; error: string; status: 400 | 500 | 503 };

async function loadCmsCatalog(env: Env, hotelId: string): Promise<CmsCatalogResult> {
  const [types, units] = await Promise.all([
    serviceRequest<CmsTypeRow[]>(
      env,
      `tipos_habitacion?hotel_id=eq.${encodeURIComponent(hotelId)}&select=id,pms_id,name,slug,grupo,order`
    ),
    serviceRequest<CmsUnitRow[]>(
      env,
      `unidades_habitacion?hotel_id=eq.${encodeURIComponent(hotelId)}&select=id,tipo_id,pms_id,name,floor,capacity,order,active,image_url,image_source_hash`
    ),
  ]);

  if (types.status === 503 || units.status === 503) {
    return { ok: false, error: 'Servicio no disponible. Probá más tarde.', status: 503 };
  }
  if (types.error || units.error) {
    return { ok: false, error: 'No se pudo leer el catálogo del CMS', status: 500 };
  }
  return {
    ok: true,
    types: (types.data ?? []) as CmsTypeRow[],
    units: (units.data ?? []) as CmsUnitRow[],
  };
}

async function preview(env: Env, hotelId: string): Promise<Response> {
  const pms = await fetchPmsCatalog(env);
  if (!pms.catalog) {
    return json(
      {
        error:
          pms.error ||
          'No se pudo leer el catálogo de RelaxPMS. Revisá que el PMS esté en línea y que RELAXPMS_API_URL esté configurada.',
      },
      pms.status
    );
  }
  const catalog = pms.catalog;

  const cms = await loadCmsCatalog(env, hotelId);
  if (!cms.ok) return json({ error: cms.error }, cms.status);

  const plan = buildCatalogPlan(catalog, cms.types, cms.units);
  const pictures = await buildPicturePlan(env, catalog, cms.units);
  return json({
    data: {
      ...plan,
      pictures: {
        with_picture: pictures.with_picture,
        pending: pictures.pending.length,
        remove: pictures.remove.length,
      },
    },
    error: null,
  });
}

/** Escrituras por tanda de datos: deja margen para las 3 lecturas de cada llamada. */
const DATA_BATCH = 30;

async function apply(env: Env, hotelId: string, overwriteNames: boolean): Promise<Response> {
  let writes = 0;
  let hasMore = false;
  /** ¿Queda cupo en esta tanda? Si no, se corta y el panel pide la siguiente. */
  const take = () => {
    if (writes >= DATA_BATCH) {
      hasMore = true;
      return false;
    }
    writes += 1;
    return true;
  };

  const pms = await fetchPmsCatalog(env);
  if (!pms.catalog) {
    return json(
      {
        error:
          pms.error ||
          'No se pudo leer el catálogo de RelaxPMS. Revisá que el PMS esté en línea y que RELAXPMS_API_URL esté configurada.',
      },
      pms.status
    );
  }
  const catalog = pms.catalog;

  const cms = await loadCmsCatalog(env, hotelId);
  if (!cms.ok) return json({ error: cms.error }, cms.status);

  const plan = buildCatalogPlan(catalog, cms.types, cms.units);
  const result = {
    created_types: 0,
    updated_types: 0,
    created_units: 0,
    updated_units: 0,
    disabled_units: 0,
    enabled_units: 0,
    skipped: plan.units.skipped,
    errors: [] as string[],
  };

  const takenSlugs = new Set(cms.types.map((type) => type.slug));
  const typeIdByPms = new Map<number, string>();
  for (const type of cms.types) {
    if (type.pms_id !== null) typeIdByPms.set(Number(type.pms_id), type.id);
  }

  let nextTypeOrder = Math.max(0, ...cms.types.map((type) => Number(type.order) || 0)) + 1;
  const roomsByType = new Map<number, typeof catalog.rooms>();
  for (const room of catalog.rooms) {
    const list = roomsByType.get(Number(room.pms_room_type_id)) || [];
    list.push(room);
    roomsByType.set(Number(room.pms_room_type_id), list);
  }

  for (const type of plan.types.create) {
    if (!take()) break;
    const rooms = roomsByType.get(type.pms_id) ?? [];
    const capacities = rooms
      .map((room) => Number(room.capacity))
      .filter((value) => Number.isFinite(value) && value > 0);
    const payload = {
      hotel_id: hotelId,
      pms_id: type.pms_id,
      name: type.name,
      slug: uniqueSlug(type.name, type.pms_id, takenSlugs),
      grupo: type.grupo,
      description: null,
      image_url: null,
      min_capacity: capacities.length ? Math.min(...capacities) : null,
      max_capacity: capacities.length ? Math.max(...capacities) : null,
      price: null,
      order: nextTypeOrder++,
      active: true,
    };

    const inserted = await serviceRequest<Array<{ id: string }>>(env, 'tipos_habitacion', {
      method: 'POST',
      prefer: 'return=representation',
      body: JSON.stringify(payload),
    });

    if (inserted.error || !inserted.data?.[0]?.id) {
      result.errors.push(`No se pudo crear el tipo «${type.name}»: ${inserted.error || 'sin respuesta'}`);
      continue;
    }
    typeIdByPms.set(type.pms_id, inserted.data[0].id);
    result.created_types += 1;
  }

  if (overwriteNames) {
    for (const rename of plan.types.rename) {
      if (!take()) break;
      const updated = await serviceRequest<unknown>(env, `tipos_habitacion?id=eq.${encodeURIComponent(rename.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: rename.to }),
      });
      if (updated.error) {
        result.errors.push(`No se pudo renombrar «${rename.from}»: ${updated.error}`);
        continue;
      }
      result.updated_types += 1;
    }
  }

  const unitByPms = new Map<number, CmsUnitRow>();
  for (const unit of cms.units) {
    if (unit.pms_id !== null) unitByPms.set(Number(unit.pms_id), unit);
  }

  let nextUnitOrder = Math.max(0, ...cms.units.map((unit) => Number(unit.order) || 0)) + 1;

  for (const room of catalog.rooms) {
    if (hasMore) break;
    const typeId = typeIdByPms.get(Number(room.pms_room_type_id));
    // Los tipos que no se pudieron crear ya quedaron en `plan.units.skipped`.
    if (!typeId) continue;

    const name = unitName(room.name);

    const capacity = Number.isFinite(Number(room.capacity)) ? Number(room.capacity) : null;
    const floor = String(room.floor ?? '').trim() || null;

    const existing = unitByPms.get(Number(room.pms_id));
    if (existing) {
      const changes: Record<string, unknown> = {};
      if (existing.name !== name) changes.name = name;
      if ((existing.capacity ?? null) !== capacity) changes.capacity = capacity;
      if (!sameText(existing.floor, floor)) changes.floor = floor;
      if (existing.tipo_id !== typeId) changes.tipo_id = typeId;
      // La visibilidad sigue al PMS en los dos sentidos: mantenimiento y fuera
      // de servicio se ocultan, y una unidad que el PMS vuelve a reportar
      // utilizable se republica. Si solo se ocultara, una reparación vieja
      // dejaría la habitación fuera de la galería para siempre.
      const shouldBeActive = room.usable !== false;
      if (existing.active !== shouldBeActive) changes.active = shouldBeActive;
      if (Object.keys(changes).length === 0) continue;
      if (!take()) break;

      const updated = await serviceRequest<unknown>(env, `unidades_habitacion?id=eq.${encodeURIComponent(existing.id)}`, {
        method: 'PATCH',
        body: JSON.stringify(changes),
      });
      if (updated.error) {
        result.errors.push(`No se pudo actualizar la unidad ${room.name}: ${updated.error}`);
        continue;
      }
      result.updated_units += 1;
      if (changes.active === false) result.disabled_units += 1;
      if (changes.active === true) result.enabled_units += 1;
      continue;
    }

    if (!take()) break;
    const inserted = await serviceRequest<Array<{ id: string }>>(env, 'unidades_habitacion', {
      method: 'POST',
      prefer: 'return=representation',
      body: JSON.stringify({
        hotel_id: hotelId,
        tipo_id: typeId,
        pms_id: Number(room.pms_id),
        name,
        floor,
        capacity,
        amenities: [],
        order: nextUnitOrder++,
        active: room.usable !== false,
      }),
    });
    if (inserted.error) {
      result.errors.push(`No se pudo crear la unidad ${room.name}: ${inserted.error}`);
      continue;
    }
    result.created_units += 1;
    if (room.usable === false) result.disabled_units += 1;
  }

  return json({ data: { ...result, has_more: hasMore }, error: null });
}

/**
 * Una tanda de fotos: sube a Cloudinary las nuevas o cambiadas y quita las que
 * el PMS ya no tiene. `exclude` son las unidades que ya fallaron en una tanda
 * anterior de esta misma importación, para no reintentarlas en bucle.
 */
async function applyPictures(env: Env, hotelId: string, exclude: Set<number>): Promise<Response> {
  const pms = await fetchPmsCatalog(env);
  if (!pms.catalog) {
    return json({ error: pms.error || 'No se pudo leer el catálogo de RelaxPMS.' }, pms.status);
  }
  const cms = await loadCmsCatalog(env, hotelId);
  if (!cms.ok) return json({ error: cms.error }, cms.status);

  const plan = await buildPicturePlan(env, pms.catalog, cms.units);
  const work = [
    ...plan.remove.filter((item) => !exclude.has(item.pms_id)).map((item) => ({ kind: 'remove' as const, item })),
    ...plan.pending.filter((item) => !exclude.has(item.pms_id)).map((item) => ({ kind: 'upload' as const, item })),
  ];
  const batch = work.slice(0, PICTURE_BATCH);
  const result = { uploaded: 0, removed: 0, failed: [] as Array<{ pms_id: number; name: string; error: string }> };

  for (const { kind, item } of batch) {
    try {
      const changes =
        kind === 'remove'
          ? { image_url: null, image_source_hash: null }
          : {
              image_url: await uploadUnitPicture(env, item.pms_id, (item as { source: string }).source),
              image_source_hash: (item as { hash: string }).hash,
            };
      const updated = await serviceRequest<unknown>(env, `unidades_habitacion?id=eq.${encodeURIComponent(item.unit_id)}`, {
        method: 'PATCH',
        body: JSON.stringify(changes),
      });
      if (updated.error) throw new Error(updated.error);
      if (kind === 'remove') result.removed += 1;
      else result.uploaded += 1;
    } catch (error) {
      result.failed.push({
        pms_id: item.pms_id,
        name: item.name,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const remaining = Math.max(0, work.length - batch.length);
  return json({
    data: {
      ...result,
      with_picture: plan.with_picture,
      remaining,
      has_more: remaining > 0,
    },
    error: null,
  });
}

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);

  if (request.method === 'GET') {
    const admin = await readAdmin(env, request, (url.searchParams.get('hotel_id') || '').trim());
    if (admin instanceof Response) return admin;
    return preview(env, admin.hotelId);
  }

  if (request.method === 'POST') {
    const body = (await request.json().catch(() => null)) as
      | { hotel_id?: string; overwrite_names?: boolean; step?: string; exclude?: unknown }
      | null;
    const admin = await readAdmin(env, request, String(body?.hotel_id || '').trim());
    if (admin instanceof Response) return admin;
    if (body?.step === 'pictures') {
      const exclude = new Set(
        (Array.isArray(body.exclude) ? body.exclude : []).map(Number).filter((id) => Number.isFinite(id))
      );
      return applyPictures(env, admin.hotelId, exclude);
    }
    return apply(env, admin.hotelId, body?.overwrite_names === true);
  }

  return json({ error: 'Método no permitido' }, 405);
}

/**
 * `route` puede lanzar (una consulta inesperada, un error de red). Sin este
 * envoltorio el runtime devuelve un 502 sin cuerpo y el panel sólo muestra
 * «no se pudo»; así llega un JSON con el motivo real.
 */
async function handle(request: Request, env: Env): Promise<Response> {
  try {
    return await route(request, env);
  } catch (error) {
    console.error('[pms-import] error no controlado:', error);
    return json(
      {
        error: 'La importación falló en el servidor.',
        detail: error instanceof Error ? error.message : String(error),
      },
      500
    );
  }
}

export const onRequest = ({ request, env }: { request: Request; env: Env }) => handle(request, env);
