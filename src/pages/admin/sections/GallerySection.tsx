import { useState } from 'react';
import toast from 'react-hot-toast';
import ConfirmDialog from '../../../components/common/ConfirmDialog';
import ImageUploadButton from '../../../components/admin/ImageUploadButton';
import {
  useHotels,
  useGallery,
  useCreateGalleryItem,
  useDeleteGalleryItem,
  useRoomTypes,
  useRoomUnits,
  useRoomAvailabilityRanges,
} from '../../../hooks/useQueries';
import type { Hotel, RoomTypeInventory, RoomUnit } from '../../../types';
import {
  Building2,
  Bed,
  Image,
  MapPin,
  Users,
  Plus,
  Trash2,
  ChevronDown,
  ExternalLink,
  Loader2,
  AlertCircle,
} from 'lucide-react';

// Gallery Section: refleja exactamente lo que publica la vista /galeria
// (habitaciones y departamentos reales agrupados por tipo + instalaciones).
const GALLERY_GROUPS = [
  {
    id: 'habitacion' as const,
    label: 'Habitaciones',
    singular: 'Habitación',
    plural: 'habitaciones',
    description: 'Espacios cómodos pensados para descansar después de un día en Cochabamba.',
    Icon: Bed,
  },
  {
    id: 'departamento' as const,
    label: 'Departamentos',
    singular: 'Departamento',
    plural: 'departamentos',
    description: 'Ambientes amplios con capacidad para familias y grupos, con todas las comodidades.',
    Icon: Building2,
  },
];

function formatPrice(price: number | null) {
  if (!price || price <= 0) return null;
  return `Bs. ${price.toLocaleString('es-BO', { maximumFractionDigits: 0 })}`;
}

function unitLabel(name: string) {
  return name
    .replace(/^dep\.?\s*/i, '')
    .replace(/^n[.º°]?\s*/i, '')
    .replace(/^\./, '')
    .trim();
}

function isoDaysFromNow(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

export default function GallerySection() {
  const { data: hotels } = useHotels();
  const hotel = (Array.isArray(hotels) ? hotels[0] : undefined) as Hotel | undefined;
  const hotelId = hotel?.id || '';
  // Se leen también los ocultos para poder explicar qué no se publica.
  const { data: typesData, isLoading: typesLoading, error: typesError } = useRoomTypes(hotelId, true);
  const { data: unitsData, isLoading: unitsLoading } = useRoomUnits(hotelId);
  const { data: gallery, isLoading: galleryLoading, error: galleryError } = useGallery(hotelId);
  const createGalleryItem = useCreateGalleryItem();
  const deleteGalleryItem = useDeleteGalleryItem();

  // Ocupación real (PMS + reservas web): el panel pinta lo mismo que la
  // galería, para que el estado de una unidad no se vea solo en el sitio.
  const today = new Date().toISOString().slice(0, 10);
  const horizon = isoDaysFromNow(7);
  const { data: availability } = useRoomAvailabilityRanges(hotelId, today, horizon);
  const ranges = availability?.ranges ?? [];

  const [openTypeId, setOpenTypeId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ image_url: '', title: '', category: 'instalaciones', description: '' });
  const [formError, setFormError] = useState<string | null>(null);
  const [imageToDelete, setImageToDelete] = useState<{ id: string; title: string | null } | null>(null);

  const types = (Array.isArray(typesData) ? typesData : []) as RoomTypeInventory[];
  const units = (Array.isArray(unitsData) ? unitsData : []) as RoomUnit[];
  const images = (Array.isArray(gallery) ? gallery : []) as Array<{
    id: string;
    image_url: string;
    title: string | null;
    category: string | null;
  }>;

  const unitsByType = new Map<string, RoomUnit[]>();
  units.forEach((unit) => {
    if (!unitsByType.has(unit.tipo_id)) unitsByType.set(unit.tipo_id, []);
    unitsByType.get(unit.tipo_id)!.push(unit);
  });

  // La galería publica solo tipos activos y con al menos una unidad.
  const sections = GALLERY_GROUPS.map((group) => ({
    ...group,
    types: types.filter(
      (type) =>
        type.grupo === group.id &&
        type.active &&
        (unitsByType.get(type.id)?.length || 0) > 0
    ),
  })).filter((group) => group.types.length > 0);

  const hiddenTypes = types.filter((type) => !type.active).length;
  const emptyTypes = types.filter(
    (type) => type.active && (unitsByType.get(type.id)?.length || 0) === 0
  ).length;
  const notPublished = hiddenTypes + emptyTypes;

  const unitCount = (typeId: string) => unitsByType.get(typeId)?.length || 0;
  const totalUnits = units.length;
  const totalRooms = sections
    .filter((section) => section.id === 'habitacion')
    .reduce((sum, section) => sum + section.types.reduce((acc, type) => acc + unitCount(type.id), 0), 0);
  const totalDepartments = totalUnits - totalRooms;

  /*
   * Una unidad está tomada si el PMS o una reserva web le asignan fechas en la
   * ventana consultada. Mantenimiento y fuera de servicio bloquean la ventana
   * entera, así que se muestran como «No disponible» y no con fechas.
   */
  /* Estado operativo del PMS por unidad: solo llega con sesión de personal. */
  const pmsStates = availability?.states ?? [];

  /** Estado real de la unidad en el PMS (Disponible, Sucia, Reservada…). */
  const unitState = (type: RoomTypeInventory, unit: RoomUnit) => {
    const prefix = type.grupo === 'departamento' ? 'Departamento' : 'Habitación';
    const label = `${type.name} · ${prefix} ${unitLabel(unit.name)}`.trim();
    return pmsStates.find((state) => state.room_type === label) ?? null;
  };

  /** Colores por `rooms.current_status`: 0 disponible … 5 fuera de servicio. */
  const stateChip = (status: number | null): string => {
    switch (status) {
      case 0: return 'bg-green-100 text-green-800';
      case 1: return 'bg-red-100 text-red-700';
      case 2: return 'bg-amber-100 text-amber-800';
      case 3: return 'bg-gray-200 text-gray-700';
      case 4: return 'bg-blue-100 text-blue-800';
      case 5: return 'bg-gray-200 text-gray-700';
      default: return 'bg-gray-100 text-gray-600';
    }
  };

  const unitBusy = (type: RoomTypeInventory, unit: RoomUnit): string | null => {
    const prefix = type.grupo === 'departamento' ? 'Departamento' : 'Habitación';
    const label = `${type.name} · ${prefix} ${unitLabel(unit.name)}`.trim();
    const range = ranges.find((item) => item.room_type === label);
    if (!range) return null;
    return range.check_in <= today && range.check_out >= horizon ? 'No disponible' : 'Ocupada';
  };

  const handleCreate = async () => {
    if (!hotelId) {
      setFormError('Falta el hotel activo');
      return;
    }
    if (!form.image_url.trim()) {
      setFormError('La URL de la imagen es obligatoria');
      return;
    }
    try {
      await createGalleryItem.mutateAsync({
        hotel_id: hotelId,
        image_url: form.image_url.trim(),
        title: form.title.trim() || null,
        description: form.description.trim() || null,
        category: form.category.trim() || 'instalaciones',
        order: images.length,
      });
      setForm({ image_url: '', title: '', category: 'instalaciones', description: '' });
      setFormError(null);
      setShowForm(false);
    } catch {
      setFormError('No se pudo guardar la imagen');
    }
  };

  const confirmDeleteImage = async () => {
    if (!imageToDelete) return;
    try {
      await deleteGalleryItem.mutateAsync(imageToDelete.id);
      toast.success('Imagen eliminada');
      setImageToDelete(null);
    } catch {
      toast.error('No se pudo eliminar la imagen');
    }
  };

  if (typesError) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 p-10 text-center">
        <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-3" />
        <p className="text-label text-gray-600">{typesError.message}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <ConfirmDialog
        open={Boolean(imageToDelete)}
        title="Eliminar imagen"
        description={
          imageToDelete?.title
            ? `¿Eliminar la imagen “${imageToDelete.title}”? Esta acción no se puede deshacer.`
            : '¿Eliminar esta imagen? Esta acción no se puede deshacer.'
        }
        confirmLabel="Eliminar imagen"
        busy={deleteGalleryItem.isPending}
        onConfirm={() => void confirmDeleteImage()}
        onCancel={() => {
          if (!deleteGalleryItem.isPending) setImageToDelete(null);
        }}
      />
      <div className="flex flex-wrap items-center justify-end gap-4">
        <a
          href={`${import.meta.env.BASE_URL}galeria`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2 border border-gray-300 rounded-lg text-label font-medium text-gray-700 hover:bg-white transition-colors"
        >
          <ExternalLink className="w-4 h-4" /> Ver en el sitio
        </a>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Unidades', value: totalUnits },
          { label: 'Habitaciones', value: totalRooms },
          { label: 'Departamentos', value: totalDepartments },
          { label: 'Imágenes de instalaciones', value: images.length },
        ].map((item) => (
          <div key={item.label} className="bg-white rounded-xl border border-gray-200 p-4">
            <p className="text-label uppercase tracking-wider text-gray-400">{item.label}</p>
            <p className="mt-1 text-subtitle font-bold text-gray-900">{item.value}</p>
          </div>
        ))}
      </div>

      {notPublished > 0 ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-label leading-relaxed text-amber-900">
          {notPublished === 1
            ? '1 tipo del CMS no se publica en la galería'
            : `${notPublished} tipos del CMS no se publican en la galería`}
          {hiddenTypes > 0
            ? `: ${hiddenTypes} ${hiddenTypes === 1 ? 'oculto' : 'ocultos'}`
            : ''}
          {emptyTypes > 0
            ? `${hiddenTypes > 0 ? ' y' : ':'} ${emptyTypes} sin habitaciones`
            : ''}
          .{hiddenTypes > 0 ? ' Podés publicarlos desde «Tipos de habitación».' : ''}
          {emptyTypes > 0
            ? ' Los tipos sin unidades aparecen cuando el PMS les asigna habitaciones.'
            : ''}
        </p>
      ) : null}

      {typesLoading || unitsLoading ? (
        <div className="bg-white rounded-xl border border-gray-200 p-10 flex items-center justify-center text-gray-500">
          <Loader2 className="w-5 h-5 animate-spin mr-3" /> Cargando habitaciones...
        </div>
      ) : sections.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
          <Image className="w-10 h-10 text-gray-300 mx-auto mb-3" />
          <p className="text-label text-gray-500">Todavía no hay habitaciones ni departamentos publicados.</p>
        </div>
      ) : (
        sections.map((section) => {
          const groupUnits = section.types.reduce((sum, type) => sum + unitCount(type.id), 0);
          return (
            <div key={section.id} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gray-900 text-white">
                    <section.Icon className="w-5 h-5" strokeWidth={1.6} />
                  </span>
                  <div>
                    <h3 className="font-serif text-subtitle text-gray-900">{section.label}</h3>
                    <p className="text-label text-gray-500">{section.description}</p>
                  </div>
                </div>
                <span className="rounded-full bg-white border border-gray-300 px-3 py-1 text-label font-medium uppercase tracking-[0.15em] text-gray-500">
                  {section.types.length} {section.types.length === 1 ? 'tipo' : 'tipos'} · {groupUnits}{' '}
                  {section.plural}
                </span>
              </div>

              <div className="space-y-3">
                {section.types.map((type) => {
                  const typeUnits = unitsByType.get(type.id) || [];
                  const price = formatPrice(type.price);
                  const isOpen = openTypeId === type.id;
                  const capacity =
                    type.min_capacity && type.max_capacity && type.min_capacity !== type.max_capacity
                      ? `Para ${type.min_capacity} a ${type.max_capacity} personas`
                      : type.max_capacity || type.min_capacity
                        ? `Para ${type.max_capacity || type.min_capacity} personas`
                        : null;

                  return (
                    <div
                      key={type.id}
                      className={`bg-white rounded-xl border overflow-hidden transition-shadow ${
                        isOpen ? 'border-gray-300 shadow-sm' : 'border-gray-100'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setOpenTypeId(isOpen ? null : type.id)}
                        aria-expanded={isOpen}
                        className="grid w-full text-left md:grid-cols-[120px_1fr_auto] items-stretch"
                      >
                        <div className="relative h-28 md:h-full bg-gray-100">
                          {type.image_url ? (
                            <img
                              src={type.image_url}
                              alt={type.name}
                              loading="lazy"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center text-gray-300">
                              <section.Icon className="w-6 h-6" strokeWidth={1.5} />
                            </div>
                          )}
                        </div>

                        <div className="min-w-0 p-4">
                          <h4 className="font-serif text-subtitle text-gray-900">{type.name}</h4>
                          {type.description ? (
                            <p className="mt-1 line-clamp-1 text-label text-gray-500">{type.description}</p>
                          ) : null}
                          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-label text-gray-500">
                            {capacity ? (
                              <span className="inline-flex items-center gap-1.5">
                                <Users className="w-3.5 h-3.5" strokeWidth={1.8} /> {capacity}
                              </span>
                            ) : null}
                            <span>
                              {typeUnits.length}{' '}
                              {typeUnits.length === 1 ? section.singular.toLowerCase() : section.plural}
                            </span>
                            {!type.active ? <span className="text-amber-700">Inactivo</span> : null}
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-4 px-4 py-3 md:flex-col md:items-end md:justify-center border-t md:border-t-0 md:border-l border-gray-50">
                          <div className="md:text-right">
                            {price ? (
                              <>
                                <p className="text-label uppercase tracking-[0.2em] text-gray-400">Desde</p>
                                <p className="font-serif text-subtitle text-gray-900">{price}</p>
                                <p className="text-label uppercase tracking-wider text-gray-400">por noche</p>
                              </>
                            ) : (
                              <p className="text-label text-gray-400">Consultar tarifa</p>
                            )}
                          </div>
                          <span
                            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border ${
                              isOpen ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-300 text-gray-400'
                            }`}
                          >
                            <ChevronDown className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                          </span>
                        </div>
                      </button>

                      {isOpen ? (
                        <div className="border-t border-gray-100 bg-gray-50/60 px-4 py-4">
                          <div className="mb-2 flex items-center justify-between">
                            <p className="text-label font-medium uppercase tracking-[0.2em] text-gray-500">
                              Unidades
                            </p>
                            <span className="text-label text-gray-400">{typeUnits.length} en total</span>
                          </div>
                          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                            {typeUnits.map((unit) => {
                              const busy = unitBusy(type, unit);
                              return (
                                <div
                                  key={unit.id}
                                  className={`rounded-lg border px-3 py-2 ${
                                    busy ? 'border-red-200 bg-red-50' : 'border-gray-100 bg-white'
                                  }`}
                                >
                                  <p
                                    className={`text-label font-semibold ${
                                      busy ? 'text-red-700' : 'text-gray-900'
                                    }`}
                                  >
                                    {section.singular} {unitLabel(unit.name)}
                                  </p>
                                  <p className="mt-0.5 flex flex-wrap items-center gap-2 text-label text-gray-500">
                                    {unit.floor ? (
                                      <span className="inline-flex items-center gap-1">
                                        <MapPin className="w-3 h-3" strokeWidth={1.8} /> {unit.floor}
                                      </span>
                                    ) : null}
                                    <span>
                                      {unit.capacity || 1} {unit.capacity === 1 ? 'persona' : 'personas'}
                                    </span>
                                    {(() => {
                                      const state = unitState(type, unit);
                                      const text = state?.status_label ?? busy ?? 'Disponible';
                                      return (
                                        <span
                                          className={`rounded-full px-2 py-0.5 text-label font-medium uppercase tracking-wider ${stateChip(state?.status ?? null)}`}
                                        >
                                          {text}
                                        </span>
                                      );
                                    })()}
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })
      )}

      <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-serif text-subtitle text-gray-900">Instalaciones</h3>
            <p className="text-label text-gray-500">Fotos generales que aparecen al final de la galería pública.</p>
          </div>
          <button
            type="button"
            onClick={() => { setShowForm((value) => !value); setFormError(null); }}
            className="inline-flex items-center gap-2 px-4 py-2 bg-gray-900 text-white rounded-lg text-label font-medium hover:bg-gray-800 transition-colors"
          >
            <Plus className="w-4 h-4" /> Agregar imagen
          </button>
        </div>

        {showForm ? (
          <div className="space-y-3 rounded-lg border border-gray-200 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <ImageUploadButton
                label="Subir desde mi equipo"
                onUploaded={(url) => setForm({ ...form, image_url: url })}
              />
              <span className="text-label text-gray-400">o pegá una URL abajo</span>
            </div>
            {form.image_url ? (
              <img
                src={form.image_url}
                alt="Vista previa"
                className="h-40 w-full rounded-lg object-cover"
              />
            ) : null}
            <input
              type="url"
              value={form.image_url}
              onChange={(event) => setForm({ ...form, image_url: event.target.value })}
              placeholder="https://... (URL de la imagen)"
              className="w-full px-4 py-3 border border-gray-300 rounded-lg text-label focus:outline-none focus:ring-2 focus:ring-gray-900/10"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={form.title}
                onChange={(event) => setForm({ ...form, title: event.target.value })}
                placeholder="Título (opcional)"
                className="w-full px-4 py-3 border border-gray-300 rounded-lg text-label focus:outline-none focus:ring-2 focus:ring-gray-900/10"
              />
              <input
                type="text"
                value={form.category}
                onChange={(event) => setForm({ ...form, category: event.target.value })}
                placeholder="Categoría"
                className="w-full px-4 py-3 border border-gray-300 rounded-lg text-label focus:outline-none focus:ring-2 focus:ring-gray-900/10"
              />
            </div>
            {formError ? <p className="text-label text-red-600">{formError}</p> : null}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleCreate}
                disabled={createGalleryItem.isPending}
                className="px-4 py-2 bg-gray-900 text-white text-label font-medium rounded-lg hover:bg-gray-800 transition-colors disabled:opacity-50"
              >
                {createGalleryItem.isPending ? 'Guardando...' : 'Guardar imagen'}
              </button>
              <button
                type="button"
                onClick={() => { setShowForm(false); setFormError(null); }}
                className="px-4 py-2 bg-gray-100 text-gray-700 text-label font-medium rounded-lg hover:bg-gray-200 transition-colors"
              >
                Cancelar
              </button>
            </div>
          </div>
        ) : null}

        {galleryLoading ? (
          <div className="flex items-center justify-center py-8 text-gray-400">
            <Loader2 className="w-5 h-5 animate-spin" />
          </div>
        ) : galleryError ? (
          <p className="text-label text-red-600">{galleryError.message}</p>
        ) : images.length === 0 ? (
          <div className="rounded-lg border border-dashed border-gray-300 p-8 text-center">
            <Image className="w-8 h-8 text-gray-300 mx-auto mb-2" />
            <p className="text-label text-gray-500">Todavía no hay imágenes de instalaciones.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {images.map((item) => (
              <figure key={item.id} className="group relative aspect-[4/3] overflow-hidden rounded-xl bg-gray-100">
                <img
                  src={item.image_url}
                  alt={item.title || 'Imagen de la galería'}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => setImageToDelete(item)}
                  disabled={deleteGalleryItem.isPending}
                  title="Eliminar imagen"
                  className="absolute top-2 right-2 p-2 rounded-lg bg-white/90 text-gray-600 hover:text-red-600 transition-colors disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                {item.title || item.category ? (
                  <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 to-transparent p-3 text-white">
                    {item.title ? <p className="text-label font-medium">{item.title}</p> : null}
                    {item.category ? <p className="text-label text-white/70">{item.category}</p> : null}
                  </figcaption>
                ) : null}
              </figure>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
