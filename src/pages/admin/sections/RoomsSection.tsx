import { Fragment, useState } from 'react';
import { useSectionPermissions } from '../../../hooks/usePermissions';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import ImageUploadButton from '../../../components/admin/ImageUploadButton';
import { useHotels, useRoomTypes, useRoomUnits, useUpdateRoomType } from '../../../hooks/useQueries';
import type { Hotel, RoomTypeInventory, RoomUnit } from '../../../types';
import { Building2, Bed, Edit, Loader2, AlertCircle, Check, RefreshCw, X, ChevronDown, ImageOff } from 'lucide-react';
import PmsImportDialog from './PmsImportDialog';

// Galería: inventario real (unidades físicas) agrupado por tipo, tal como lo
// publica /galeria. La foto de cada unidad la trae «Importar desde RelaxPMS»
// (no se edita a mano); la del tipo es opcional y, si falta, se usa la de la
// primera unidad del tipo que tenga foto.
export default function RoomsSection() {
  const perm = useSectionPermissions();
  const { data: hotels } = useHotels();
  const hotel = (Array.isArray(hotels) ? hotels[0] : undefined) as Hotel | undefined;
  const hotelId = hotel?.id || '';
  // El inventario incluye tipos ocultos y tipos sin unidades: si se filtraran,
  // el PMS podría tener 20 tipos y esta pantalla mostrar solo 15 sin explicar
  // por qué. La galería sí los oculta, pero acá se administran todos.
  const { data: typesData, isLoading, error } = useRoomTypes(hotelId, true);
  const { data: unitsData } = useRoomUnits(hotelId);
  const queryClient = useQueryClient();
  const updateType = useUpdateRoomType();
  const [importOpen, setImportOpen] = useState(false);
  const [imageSavingId, setImageSavingId] = useState<string | null>(null);
  const [editingPrices, setEditingPrices] = useState(false);
  const [savingPrices, setSavingPrices] = useState(false);
  const [priceDraft, setPriceDraft] = useState<Record<string, string>>({});
  const [openTypes, setOpenTypes] = useState<Set<string>>(() => new Set());

  const toggleType = (id: string) =>
    setOpenTypes((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const saveTypeImage = async (type: RoomTypeInventory, url: string) => {
    setImageSavingId(type.id);
    try {
      await updateType.mutateAsync({ id: type.id, data: { image_url: url } });
      toast.success(`Foto de «${type.name}» actualizada`);
    } catch {
      toast.error('No se pudo guardar la foto del tipo');
    } finally {
      setImageSavingId(null);
    }
  };

  const types = (Array.isArray(typesData) ? typesData : []) as RoomTypeInventory[];
  const units = (Array.isArray(unitsData) ? unitsData : []) as RoomUnit[];

  const startEditingPrices = () => {
    setPriceDraft(
      Object.fromEntries(types.map((type) => [type.id, type.price != null ? String(type.price) : '']))
    );
    setEditingPrices(true);
  };

  const cancelEditingPrices = () => {
    if (savingPrices) return;
    setEditingPrices(false);
    setPriceDraft({});
  };

  /**
   * Guarda sólo los precios que cambiaron. Un campo vacío deja el tipo en
   * «Consultar». El PMS no pisa estos valores: la importación sólo crea tipos
   * nuevos (sin precio) y actualiza nombres.
   */
  const savePrices = async () => {
    const invalid: string[] = [];
    const changes: Array<{ type: RoomTypeInventory; next: number | null }> = [];

    for (const type of types) {
      const raw = (priceDraft[type.id] ?? '').trim().replace(',', '.');
      let next: number | null = null;
      if (raw !== '') {
        const parsed = Number(raw);
        if (!Number.isFinite(parsed) || parsed < 0) {
          invalid.push(type.name);
          continue;
        }
        next = Math.round(parsed * 100) / 100;
      }
      if (next !== (type.price ?? null)) changes.push({ type, next });
    }

    if (invalid.length > 0) {
      toast.error(`Precio no válido en: ${invalid.slice(0, 3).join(', ')}${invalid.length > 3 ? '…' : ''}`);
      return;
    }
    if (changes.length === 0) {
      toast('No hay cambios de precio');
      setEditingPrices(false);
      setPriceDraft({});
      return;
    }

    setSavingPrices(true);
    const results = await Promise.allSettled(
      changes.map(({ type, next }) => updateType.mutateAsync({ id: type.id, data: { price: next } }))
    );
    setSavingPrices(false);

    const failed = results.filter((result) => result.status === 'rejected').length;
    if (failed === 0) {
      toast.success(changes.length === 1 ? 'Precio actualizado' : `${changes.length} precios actualizados`);
      setEditingPrices(false);
      setPriceDraft({});
    } else {
      toast.error(`No se pudieron guardar ${failed} de ${changes.length} precios. Revisá y volvé a intentar.`);
    }
  };

  const countByType = new Map<string, number>();
  units.forEach((unit) => countByType.set(unit.tipo_id, (countByType.get(unit.tipo_id) || 0) + 1));

  /** Unidades de cada tipo, en el mismo orden que la galería pública. */
  const unitsByType = new Map<string, RoomUnit[]>();
  units.forEach((unit) => unitsByType.set(unit.tipo_id, [...(unitsByType.get(unit.tipo_id) || []), unit]));
  unitsByType.forEach((list) =>
    list.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'es', { numeric: true }))
  );

  /** Portada del tipo: su foto o, si no tiene, la de la primera unidad con foto. */
  const coverOf = (type: RoomTypeInventory): { url: string; from: RoomUnit | null } | null => {
    if (type.image_url) return { url: type.image_url, from: null };
    const unit = (unitsByType.get(type.id) || []).find((item) => item.image_url);
    return unit?.image_url ? { url: unit.image_url, from: unit } : null;
  };

  // Lo que no aparece en /galeria: tipos ocultos y tipos sin unidades.
  const hiddenTypes = types.filter((type) => !type.active).length;
  const emptyTypes = types.filter((type) => type.active && (countByType.get(type.id) || 0) === 0).length;

  const groups = [
    { id: 'habitacion' as const, label: 'Habitaciones' },
    { id: 'departamento' as const, label: 'Departamentos' },
  ];
  const rows = groups
    .map((group) => ({
      group,
      types: types.filter((type) => type.grupo === group.id),
    }))
    .filter((entry) => entry.types.length > 0);

  const totalUnits = units.length;
  const totalRooms = types
    .filter((type) => type.grupo === 'habitacion')
    .reduce((sum, type) => sum + (countByType.get(type.id) || 0), 0);
  const totalDepartments = totalUnits - totalRooms;

  if (isLoading) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 p-10 flex items-center justify-center text-gray-500">
        <Loader2 className="w-5 h-5 animate-spin mr-3" /> Cargando habitaciones...
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 p-10 text-center">
        <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-3" />
        <p className="text-label text-gray-600">{error.message}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="rounded-full bg-white border border-gray-300 px-3 py-1 text-label font-medium uppercase tracking-[0.15em] text-gray-500">
          {types.length} tipos · {totalUnits} unidades · {totalRooms} habitaciones ·{' '}
          {totalDepartments} departamentos
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {editingPrices ? (
            <>
              <button
                type="button"
                onClick={cancelEditingPrices}
                disabled={savingPrices}
                className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-label font-medium text-gray-700 transition-colors hover:border-gray-400 hover:text-gray-900 disabled:opacity-50"
              >
                <X className="h-4 w-4" /> Cancelar
              </button>
              <button
                type="button"
                onClick={() => void savePrices()}
                disabled={savingPrices}
                className="inline-flex items-center gap-2 rounded-lg bg-gray-900 px-3 py-2 text-label font-medium text-white transition-colors hover:bg-gray-800 disabled:opacity-50"
              >
                {savingPrices ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                Guardar precios
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={startEditingPrices}
              disabled={types.length === 0 || !perm.edit}
              className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-label font-medium text-gray-700 transition-colors hover:border-gray-400 hover:text-gray-900 disabled:opacity-50"
            >
              <Edit className="h-4 w-4" /> Editar precios
            </button>
          )}
{perm.create && (
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            disabled={!hotelId || editingPrices}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-label font-medium text-gray-700 transition-colors hover:border-gray-400 hover:text-gray-900 disabled:opacity-50"
          >
            <RefreshCw className="h-4 w-4" /> Importar desde RelaxPMS
          </button>
)}
        </div>
      </div>

      {hiddenTypes + emptyTypes > 0 ? (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-label text-amber-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            {hiddenTypes + emptyTypes} {hiddenTypes + emptyTypes === 1 ? 'tipo no se publica' : 'tipos no se publican'} en
            la galería
            {hiddenTypes > 0 ? `: ${hiddenTypes} ${hiddenTypes === 1 ? 'oculto' : 'ocultos'}` : ''}
            {emptyTypes > 0 ? `${hiddenTypes > 0 ? ' y' : ':'} ${emptyTypes} sin habitaciones` : ''}.
            {hiddenTypes > 0 ? ' Podés publicarlos desde el panel de edición de la web, en Galería › Tipos y unidades.' : ''}
          </p>
        </div>
      ) : null}

      {rows.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
          <Building2 className="w-10 h-10 text-gray-300 mx-auto mb-3" />
          <p className="text-label text-gray-500">Todavía no hay unidades registradas.</p>
        </div>
      ) : (
        rows.map(({ group, types: groupTypes }) => {
          const groupUnits = groupTypes.reduce((sum, type) => sum + (countByType.get(type.id) || 0), 0);
          return (
            <div key={group.id} className="bg-white rounded-xl border border-gray-200 overflow-hidden">
              <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-gray-100">
                <h3 className="font-serif text-subtitle text-gray-900">{group.label}</h3>
                <span className="text-label text-gray-400">
                  {groupTypes.length} tipos · {groupUnits} unidades
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-gray-100">
                      {['Tipo', 'Unidades', 'Capacidad', 'Precio'].map((label) => (
                        <th key={label} className="text-left px-6 py-3 text-label font-medium text-gray-500">
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {groupTypes.map((type) => {
                      const capacity =
                        type.min_capacity && type.max_capacity && type.min_capacity !== type.max_capacity
                          ? `${type.min_capacity} a ${type.max_capacity} personas`
                          : `${type.max_capacity || type.min_capacity || 1} personas`;
                      const cover = coverOf(type);
                      const typeUnits = unitsByType.get(type.id) || [];
                      const withPhoto = typeUnits.filter((unit) => unit.image_url).length;
                      const isOpen = openTypes.has(type.id);
                      return (
                        <Fragment key={type.id}>
                        <tr className={`border-b border-gray-50 last:border-0 ${type.active ? '' : 'opacity-60'}`}>
                          <td className="px-6 py-3">
                            <div className="flex items-center gap-3">
                              {cover ? (
                                <img
                                  src={cover.url}
                                  alt={type.name}
                                  loading="lazy"
                                  className="w-12 h-12 rounded-lg object-cover"
                                />
                              ) : (
                                <div className="w-12 h-12 rounded-lg bg-gray-100 flex items-center justify-center text-gray-300">
                                  <Bed className="w-5 h-5" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="text-label font-medium text-gray-900">
                                  {type.name}
                                  {type.active ? null : <span className="ml-2 text-gray-400">· Oculto</span>}
                                </p>
                                {cover?.from ? (
                                  <p className="text-label text-gray-400">Portada: foto de la unidad {cover.from.name}</p>
                                ) : null}
                                <ImageUploadButton
                                  label="Cambiar foto"
                                  folder="relaxweb/tipos"
                                  successMessage=""
                                  disabled={imageSavingId === type.id}
                                  className="mt-1 !px-2 !py-1 !text-label"
                                  onUploaded={(url) => void saveTypeImage(type, url)}
                                />
                              </div>
                            </div>
                          </td>
                          <td className="px-6 py-3 text-label text-gray-700">
                            {typeUnits.length === 0 ? (
                              <>
                                <span className="block">0</span>
                                <span className="block text-label text-amber-700">sin habitaciones</span>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => toggleType(type.id)}
                                aria-expanded={isOpen}
                                className="inline-flex items-center gap-2 rounded-lg px-2 py-1 -mx-2 text-left hover:bg-gray-100"
                              >
                                <span>
                                  <span className="block">{typeUnits.length}</span>
                                  <span className="block text-gray-400">{withPhoto} con foto</span>
                                </span>
                                <ChevronDown className={`h-4 w-4 text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                              </button>
                            )}
                          </td>
                          <td className="px-6 py-3 text-label text-gray-700">{capacity}</td>
                          <td className="px-6 py-3 text-label text-gray-700">
                            {editingPrices ? (
                              <label className="flex items-center gap-2">
                                <span className="text-gray-400">Bs.</span>
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  min={0}
                                  step="any"
                                  value={priceDraft[type.id] ?? ''}
                                  onChange={(event) =>
                                    setPriceDraft((draft) => ({ ...draft, [type.id]: event.target.value }))
                                  }
                                  onKeyDown={(event) => {
                                    if (event.key === 'Enter') void savePrices();
                                    if (event.key === 'Escape') cancelEditingPrices();
                                  }}
                                  disabled={savingPrices}
                                  placeholder="Consultar"
                                  aria-label={`Precio de ${type.name}`}
                                  className="w-28 rounded-lg border border-gray-300 px-3 py-1.5 text-label focus:border-gray-900 focus:outline-none disabled:opacity-60"
                                />
                              </label>
                            ) : type.price ? (
                              `Bs. ${type.price.toLocaleString('es-BO')}`
                            ) : (
                              'Consultar'
                            )}
                          </td>
                        </tr>
                        {isOpen ? (
                          <tr className="border-b border-gray-50 bg-gray-50/60">
                            <td colSpan={4} className="px-6 py-4">
                              <ul className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-3">
                                {typeUnits.map((unit) => (
                                  <li key={unit.id} className={`overflow-hidden rounded-lg border border-gray-200 bg-white ${unit.active ? '' : 'opacity-60'}`}>
                                    {unit.image_url ? (
                                      <img src={unit.image_url} alt={unit.name} loading="lazy" className="aspect-[4/3] w-full object-cover" />
                                    ) : (
                                      <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-1 bg-gray-100 text-gray-400">
                                        <ImageOff className="h-4 w-4" />
                                        <span className="text-label">Sin foto</span>
                                      </div>
                                    )}
                                    <p className="px-2 py-1.5 text-label text-gray-700">
                                      {unit.name}
                                      {unit.active ? null : <span className="text-gray-400"> · oculta</span>}
                                    </p>
                                  </li>
                                ))}
                              </ul>
                              <p className="mt-3 text-label text-gray-400">
                                Las fotos de las unidades vienen de RelaxPMS: se actualizan con «Importar desde RelaxPMS».
                              </p>
                            </td>
                          </tr>
                        ) : null}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })
      )}

      {importOpen ? (
        <PmsImportDialog
          hotelId={hotelId}
          onClose={() => setImportOpen(false)}
          onApplied={() => {
            queryClient.invalidateQueries({ queryKey: ['roomTypes'] });
            queryClient.invalidateQueries({ queryKey: ['roomUnits'] });
          }}
        />
      ) : null}
    </div>
  );
}
