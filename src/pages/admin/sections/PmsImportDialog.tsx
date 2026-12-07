import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { sessionFetch } from '../../../api/session';
import { Loader2, Check, RefreshCw, X } from 'lucide-react';

/**
 * Mensaje de error con el detalle real de la respuesta.
 *
 * El servidor manda `{ error }` cuando puede. Si la respuesta llega sin JSON
 * (un 502 del edge, un HTML o un cuerpo vacío), se muestra el status y el
 * texto crudo: sin eso el panel sólo puede decir «no se pudo» y no queda forma
 * de saber qué falló.
 */
async function readErrorDetail(response: Response, fallback: string): Promise<string> {
  const raw = await response.text().catch(() => '');
  let message = '';

  try {
    const parsed = raw ? (JSON.parse(raw) as { error?: unknown; detail?: unknown }) : null;
    const error = typeof parsed?.error === 'string' ? parsed.error.trim() : '';
    const detail = typeof parsed?.detail === 'string' ? parsed.detail.trim() : '';
    message = [error, detail].filter(Boolean).join(' — ');
  } catch {
    // HTML o texto plano (por ejemplo el 502 del edge): se limpia para el aviso.
    message = raw.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  if (message.length > 300) message = message.slice(0, 300) + '…';
  const status = 'HTTP ' + response.status + (response.statusText ? ' ' + response.statusText : '');
  return message ? fallback + '. ' + message + ' (' + status + ')' : fallback + ' (' + status + ')';
}

interface PmsImportPreview {
  pms: {
    types: number;
    rooms: number;
    types_with_rooms?: number;
    types_without_rooms?: number;
  };
  types: {
    create: Array<{ pms_id: number; name: string; grupo: string; units: number; empty: boolean }>;
    rename: Array<{ pms_id: number; from: string; to: string }>;
    unchanged: number;
  };
  units: {
    create: Array<{ pms_id: number; name: string; type_name: string; active?: boolean }>;
    update: Array<{ pms_id: number; name: string; to: { name: string }; changes: string[] }>;
    unchanged: number;
    skipped: Array<{ pms_id: number; name: string; reason: string }>;
    unusable?: Array<{
      pms_id: number;
      name: string;
      type_name: string;
      status: number | null;
      reason: string;
      is_new: boolean;
    }>;
    enable?: Array<{ pms_id: number; name: string; type_name: string }>;
  };
  missing: { types: Array<{ pms_id: number; name: string }>; units: Array<{ pms_id: number; name: string }> };
  /** Fotos de las unidades que vienen del PMS (un PMS viejo no las manda). */
  pictures?: { with_picture: number; pending: number; remove: number };
}

interface DataRound {
  created_types: number;
  updated_types: number;
  created_units: number;
  updated_units: number;
  disabled_units?: number;
  enabled_units?: number;
  errors: string[];
  has_more?: boolean;
}

interface PictureRound {
  uploaded: number;
  removed: number;
  failed: Array<{ pms_id: number; name: string; error: string }>;
  remaining: number;
  has_more: boolean;
}

/** Tope de tandas por importación: evita un bucle si el servidor no avanza. */
const MAX_ROUNDS = 40;

/**
 * Vista previa de la importación del catálogo del PMS.
 *
 * Muestra exactamente lo que va a cambiar y aplica el mismo plan que calculó
 * el servidor. No borra nada: lo que ya no está en el PMS se informa aparte.
 */
export default function PmsImportDialog({
  hotelId,
  onClose,
  onApplied,
}: {
  hotelId: string;
  onClose: () => void;
  onApplied: () => void;
}) {
  const [preview, setPreview] = useState<PmsImportPreview | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);
  const [overwriteNames, setOverwriteNames] = useState(false);
  const [progress, setProgress] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await sessionFetch(
        `${import.meta.env.BASE_URL}api/admin/pms-import?hotel_id=${encodeURIComponent(hotelId)}`
      );
      if (!response.ok) {
        throw new Error(await readErrorDetail(response, 'No se pudo leer el catálogo del PMS'));
      }
      const body = (await response.json().catch(() => null)) as
        | { data?: PmsImportPreview | null }
        | null;
      setPreview(body?.data ?? null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo leer el catálogo del PMS');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // Solo al abrir: recargar es explícito con el botón Reintentar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const post = async <T,>(payload: Record<string, unknown>, fallback: string): Promise<T> => {
    const response = await sessionFetch(`${import.meta.env.BASE_URL}api/admin/pms-import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hotel_id: hotelId, ...payload }),
    });
    if (!response.ok) throw new Error(await readErrorDetail(response, fallback));
    const body = (await response.json().catch(() => null)) as { data?: T | null } | null;
    if (!body?.data) throw new Error(fallback);
    return body.data;
  };

  /**
   * Aplica en tandas: primero los datos (tipos y unidades) y después las
   * fotos. Cada tanda la vuelve a calcular el servidor con datos frescos.
   */
  const apply = async () => {
    setApplying(true);
    setError('');
    const totals = {
      created_types: 0,
      updated_types: 0,
      created_units: 0,
      updated_units: 0,
      disabled_units: 0,
      enabled_units: 0,
      uploaded: 0,
      removed: 0,
    };
    const errors: string[] = [];
    try {
      // 1) Datos
      for (let round = 1; round <= MAX_ROUNDS; round += 1) {
        setProgress(round === 1 ? 'Importando datos…' : `Importando datos (tanda ${round})…`);
        const data = await post<DataRound>({ step: 'data', overwrite_names: overwriteNames }, 'No se pudo aplicar la importación');
        const written = data.created_types + data.updated_types + data.created_units + data.updated_units;
        totals.created_types += data.created_types;
        totals.updated_types += data.updated_types;
        totals.created_units += data.created_units;
        totals.updated_units += data.updated_units;
        totals.disabled_units += data.disabled_units ?? 0;
        totals.enabled_units += data.enabled_units ?? 0;
        errors.push(...(data.errors ?? []));
        if (!data.has_more || written === 0) break;
      }

      // 2) Fotos
      const exclude: number[] = [];
      const total = (preview?.pictures?.pending ?? 0) + (preview?.pictures?.remove ?? 0);
      for (let round = 1; round <= MAX_ROUNDS; round += 1) {
        const done = totals.uploaded + totals.removed + exclude.length;
        setProgress(total > 0 ? `Copiando fotos… ${Math.min(done, total)} de ${total}` : 'Revisando fotos…');
        const pics = await post<PictureRound>({ step: 'pictures', exclude }, 'No se pudieron copiar las fotos');
        totals.uploaded += pics.uploaded;
        totals.removed += pics.removed;
        for (const failure of pics.failed) {
          exclude.push(failure.pms_id);
          errors.push(`Foto de ${failure.name}: ${failure.error}`);
        }
        if (!pics.has_more || pics.uploaded + pics.removed + pics.failed.length === 0) break;
      }

      const summary =
        `Importado: ${totals.created_types} tipos y ${totals.created_units} unidades nuevos` +
        (totals.disabled_units ? ` · ${totals.disabled_units} deshabilitadas` : '') +
        (totals.enabled_units ? ` · ${totals.enabled_units} reactivadas` : '') +
        (totals.uploaded ? ` · ${totals.uploaded} fotos` : '') +
        (totals.removed ? ` · ${totals.removed} fotos quitadas` : '');
      if (errors.length) {
        toast.error(`${summary}. ${errors.length} con error: ${errors[0]}`, { duration: 8000 });
      } else {
        toast.success(summary);
      }
      onApplied();
      onClose();
    } catch (cause) {
      // Lo ya aplicado queda guardado: volver a importar continúa donde quedó.
      if (totals.created_units + totals.updated_units + totals.uploaded > 0) onApplied();
      setError(cause instanceof Error ? cause.message : 'No se pudo aplicar la importación');
    } finally {
      setApplying(false);
      setProgress('');
    }
  };

  const newTypes = preview?.types.create ?? [];
  const renames = preview?.types.rename ?? [];
  const newUnits = preview?.units.create ?? [];
  const updatedUnits = preview?.units.update ?? [];
  const unusableUnits = preview?.units.unusable ?? [];
  const enabledUnits = preview?.units.enable ?? [];
  const skipped = preview?.units.skipped ?? [];
  const missingTypes = preview?.missing.types ?? [];
  const missingUnits = preview?.missing.units ?? [];
  const structuralChanges = newTypes.length + newUnits.length + updatedUnits.length;
  const nothingToDo = structuralChanges === 0 && renames.length === 0;
  const pictures = preview?.pictures;
  const pictureChanges = (pictures?.pending ?? 0) + (pictures?.remove ?? 0);
  const canApply = structuralChanges > 0 || (overwriteNames && renames.length > 0) || pictureChanges > 0;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-gray-100 px-6 py-4">
          <div>
            <h3 className="font-serif text-subtitle text-gray-900">Importar desde RelaxPMS</h3>
            <p className="mt-1 text-label text-gray-500">
              Trae los tipos y habitaciones creados en el PMS, y copia a Cloudinary la foto de cada
              habitación. No borra nada y conserva la foto de cada tipo, precios, descripciones y
              servicios del CMS.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {loading ? (
            <div className="flex items-center justify-center py-10 text-label text-gray-500">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Consultando el PMS...
            </div>
          ) : error ? (
            <div className="rounded-xl border border-red-100 bg-red-50 p-4">
              <p className="whitespace-pre-wrap break-words text-label text-red-700">{error}</p>
              <button
                type="button"
                onClick={() => void load()}
                className="mt-3 inline-flex items-center gap-2 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-label text-red-700 hover:bg-red-50"
              >
                <RefreshCw className="h-4 w-4" /> Reintentar
              </button>
            </div>
          ) : preview ? (
            <div className="space-y-5">
              <p className="text-label uppercase tracking-wider text-gray-400">
                El PMS tiene {preview.pms.types} tipos y {preview.pms.rooms} habitaciones
                {preview.pms.types_without_rooms
                  ? ` · ${preview.pms.types_without_rooms} sin habitaciones`
                  : ''}
              </p>

              {preview.pms.types_without_rooms ? (
                <p className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-label leading-relaxed text-gray-600">
                  Los tipos sin habitaciones se importan igual, pero no se publican en la galería
                  hasta que el PMS les asigne al menos una unidad.
                </p>
              ) : null}

              {nothingToDo ? (
                <div className="rounded-xl border border-green-100 bg-green-50 p-4 text-label text-green-800">
                  Todo al día: no hay tipos ni habitaciones nuevas para importar.
                </div>
              ) : (
                <div className="space-y-4">
                  {structuralChanges === 0 ? (
                    <p className="text-label text-gray-500">
                      No hay altas ni cambios de unidades. Solo quedan nombres de tipos distintos.
                    </p>
                  ) : null}
                  {newTypes.length > 0 ? (
                    <div className="rounded-xl border border-gray-200 p-4">
                      <p className="text-label font-medium text-gray-900">
                        {newTypes.length} tipo(s) nuevo(s)
                      </p>
                      <ul className="mt-2 space-y-1 text-label text-gray-600">
                        {newTypes.slice(0, 8).map((type) => (
                          <li key={type.pms_id}>
                            {type.name}{' '}
                            <span className="text-gray-400">
                              · {type.grupo === 'departamento' ? 'Departamento' : 'Habitación'} ·{' '}
                              {type.units} unidad(es){type.empty ? ' · sin habitaciones en el PMS' : ''}
                            </span>
                          </li>
                        ))}
                        {newTypes.length > 8 ? (
                          <li className="text-gray-400">y {newTypes.length - 8} más…</li>
                        ) : null}
                      </ul>
                    </div>
                  ) : null}

                  {newUnits.length > 0 ? (
                    <div className="rounded-xl border border-gray-200 p-4">
                      <p className="text-label font-medium text-gray-900">
                        {newUnits.length} unidad(es) nueva(s)
                      </p>
                      <p className="mt-1 text-label text-gray-600">
                        {newUnits.slice(0, 10).map((unit) =>
                          `${unit.name} (${unit.type_name})${unit.active === false ? ' · deshabilitada' : ''}`
                        ).join(', ')}
                        {newUnits.length > 10 ? ` y ${newUnits.length - 10} más` : ''}
                      </p>
                    </div>
                  ) : null}

                  {unusableUnits.length > 0 ? (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                      <p className="text-label font-medium text-amber-900">
                        {unusableUnits.length} unidad(es) quedarán deshabilitadas
                      </p>
                      <p className="mt-1 text-label text-amber-800">
                        Están en mantenimiento o fuera de servicio en RelaxPMS. No se publican en la galería;
                        podés volver a habilitarlas desde el inventario.
                      </p>
                      <ul className="mt-2 space-y-1 text-label text-amber-900">
                        {unusableUnits.slice(0, 8).map((unit) => (
                          <li key={`${unit.pms_id}-${unit.is_new ? 'new' : 'existing'}`}>
                            {unit.name} ({unit.type_name}){' '}
                            <span className="text-amber-700">· {unit.reason}</span>
                          </li>
                        ))}
                        {unusableUnits.length > 8 ? (
                          <li className="text-amber-700">y {unusableUnits.length - 8} más…</li>
                        ) : null}
                      </ul>
                    </div>
                  ) : null}

                  {enabledUnits.length > 0 ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                      <p className="text-label font-medium text-emerald-900">
                        {enabledUnits.length} unidad(es) vuelven a publicarse
                      </p>
                      <p className="mt-1 text-label text-emerald-800">
                        El PMS ya las reporta utilizables: salieron de mantenimiento o fuera de servicio.
                      </p>
                      <ul className="mt-2 space-y-1 text-label text-emerald-900">
                        {enabledUnits.slice(0, 8).map((unit) => (
                          <li key={unit.pms_id}>
                            {unit.name} ({unit.type_name})
                          </li>
                        ))}
                        {enabledUnits.length > 8 ? (
                          <li className="text-emerald-700">y {enabledUnits.length - 8} más…</li>
                        ) : null}
                      </ul>
                    </div>
                  ) : null}

                  {updatedUnits.length > 0 ? (
                    <div className="rounded-xl border border-gray-200 p-4">
                      <p className="text-label font-medium text-gray-900">
                        {updatedUnits.length} unidad(es) con cambios
                      </p>
                      <p className="mt-1 text-label text-gray-600">
                        Se actualizan {[...new Set(updatedUnits.flatMap((unit) => unit.changes))].join(', ')}.
                        Los nombres de tipo no se tocan salvo que lo pidas abajo.
                      </p>
                    </div>
                  ) : null}

                  {renames.length > 0 ? (
                    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
                      <input
                        type="checkbox"
                        checked={overwriteNames}
                        onChange={(event) => setOverwriteNames(event.target.checked)}
                        className="mt-0.5 h-4 w-4 accent-gray-900"
                      />
                      <span className="text-label leading-relaxed text-amber-900">
                        <span className="block text-label font-medium">
                          Actualizar también los nombres de los {renames.length} tipos existentes
                        </span>
                        El PMS usa abreviaturas («MATR. VIP») y el CMS nombres para el huésped. Si no lo
                        marcás, se conservan los del CMS.
                      </span>
                    </label>
                  ) : null}
                </div>
              )}

              {pictures ? (
                <p className="rounded-xl border border-gray-200 bg-gray-50 p-3 text-label text-gray-600">
                  Fotos: {pictures.with_picture} habitación(es) con foto en el PMS
                  {pictures.pending > 0 ? ` · ${pictures.pending} por copiar` : ''}
                  {pictures.remove > 0 ? ` · ${pictures.remove} por quitar` : ''}
                  {pictureChanges === 0 ? ' · todas al día' : ''}.
                </p>
              ) : null}

              {skipped.length > 0 ? (
                <p className="text-label text-amber-700">
                  {skipped.length} unidad(es) no se pueden importar: {skipped[0].reason}.
                </p>
              ) : null}

              {missingTypes.length + missingUnits.length > 0 ? (
                <p className="rounded-xl border border-gray-200 bg-gray-50 p-3 text-label text-gray-500">
                  Solo en el CMS (no se tocan): {missingTypes.length} tipo(s) y {missingUnits.length}{' '}
                  unidad(es) que ya no están en el PMS.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="flex justify-end gap-2 border-t border-gray-100 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-4 py-2 text-label font-medium text-gray-600 hover:bg-gray-100"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void apply()}
            disabled={loading || !!error || !preview || !canApply || applying}
            className="inline-flex items-center gap-2 rounded-lg bg-gray-900 px-4 py-2 text-label font-medium text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {applying ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            {applying && progress ? progress : 'Aplicar cambios'}
          </button>
        </div>
      </div>
    </div>
  );
}
