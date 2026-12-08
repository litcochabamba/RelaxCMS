import { useState } from 'react';
import { useSectionPermissions } from '../../../hooks/usePermissions';
import toast from 'react-hot-toast';
import ConfirmDialog from '../../../components/common/ConfirmDialog';
import Media from '../../../components/common/Media';
import {
  useHotels,
  useServices,
  useCreateService,
  useUpdateService,
  useDeleteService,
} from '../../../hooks/useQueries';
import type { Service, Hotel } from '../../../types';
import { DEFAULT_SERVICE_ICON, getServiceIcon } from '../../../utils/serviceIcons';
import { serviceFallbackImage } from '../../../utils/serviceImages';
import { Plus, Trash2, Loader2, AlertCircle, ArrowUp, ArrowDown } from 'lucide-react';
import { EditButton } from '../shared/EditButton';
import { RecordDialog, type RecordValues, toText } from '../shared/RecordDialog';

// Servicios del hotel: una sola lista, sin grupos. El orden de la tabla es el
// de la portada y se cambia con las flechas.
export default function ServicesSection() {
  const perm = useSectionPermissions();
  const { data: hotels } = useHotels();
  const hotel = (Array.isArray(hotels) ? hotels[0] : undefined) as Hotel | undefined;
  const hotelId = hotel?.id || '';
  // Los servicios viven en Supabase (`servicios_hotel`), no llegan del PMS: el
  // endpoint de RelaxPMS solo publica habitaciones, tarifas y reservas.
  const { data: services, isLoading, error } = useServices(hotelId, true);
  const createService = useCreateService();
  const updateService = useUpdateService();
  const deleteService = useDeleteService();
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [values, setValues] = useState<RecordValues>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [serviceToDelete, setServiceToDelete] = useState<Service | null>(null);
  const [moving, setMoving] = useState(false);

  const items = (Array.isArray(services) ? services : []) as Service[];
  const busy = createService.isPending || updateService.isPending;

  const openNew = () => {
    setEditingId(null);
    setValues({ name: '', icon: DEFAULT_SERVICE_ICON, description: '', image_url: '', active: true });
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (service: Service) => {
    setEditingId(service.id);
    setValues({
      name: service.name || '',
      icon: service.icon || DEFAULT_SERVICE_ICON,
      description: service.description || '',
      image_url: service.image_url || '',
      active: service.active,
    });
    setFormError(null);
    setFormOpen(true);
  };

  const closeForm = () => {
    if (busy) return;
    setFormOpen(false);
    setFormError(null);
  };

  const submit = async () => {
    if (!hotelId) {
      setFormError('Falta el hotel activo');
      return;
    }
    const name = toText(values.name);
    if (!name) {
      setFormError('El nombre es obligatorio');
      return;
    }
    const payload = {
      name,
      icon: toText(values.icon) || DEFAULT_SERVICE_ICON,
      description: toText(values.description) || null,
      image_url: toText(values.image_url) || null,
      active: Boolean(values.active),
    };
    try {
      if (editingId) {
        await updateService.mutateAsync({ id: editingId, data: payload });
        toast.success('Servicio actualizado');
      } else {
        // Un servicio nuevo va al final de la lista.
        const last = items.reduce((max, item) => Math.max(max, item.order ?? 0), -1);
        await createService.mutateAsync({ hotel_id: hotelId, value: null, order: last + 1, ...payload });
        toast.success('Servicio creado');
      }
      setFormOpen(false);
      setFormError(null);
    } catch (mutationError) {
      setFormError(
        mutationError instanceof Error ? mutationError.message : 'No se pudo guardar el servicio'
      );
    }
  };

  // Mueve un servicio un lugar y deja los órdenes consecutivos (0, 1, 2…).
  const move = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    setMoving(true);
    try {
      for (const [position, service] of next.entries()) {
        if (service.order !== position) {
          await updateService.mutateAsync({ id: service.id, data: { order: position } });
        }
      }
    } catch (mutationError) {
      toast.error(mutationError instanceof Error ? mutationError.message : 'No se pudo cambiar el orden');
    } finally {
      setMoving(false);
    }
  };

  const confirmDelete = async () => {
    if (!serviceToDelete) return;
    try {
      await deleteService.mutateAsync(serviceToDelete.id);
      toast.success(`«${serviceToDelete.name}» eliminado`);
      setServiceToDelete(null);
    } catch (mutationError) {
      toast.error(
        mutationError instanceof Error ? mutationError.message : 'No se pudo eliminar el servicio'
      );
    }
  };

  return (
    <>
      <div className="space-y-6">
        <div className="flex items-center justify-end">
{perm.create && (
          <button
            onClick={openNew}
            className="flex items-center gap-2 rounded-lg bg-gray-900 px-4 py-2 text-label font-medium text-white transition-colors hover:bg-gray-800"
          >
            <Plus className="w-4 h-4" />
            Nuevo
          </button>
)}
        </div>

        {isLoading ? (
          <div className="rounded-xl border border-gray-200 bg-white p-8">
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
              <span className="ml-3 text-gray-600">Cargando servicios...</span>
            </div>
          </div>
        ) : error ? (
          <div className="rounded-xl border border-gray-200 bg-white p-8">
            <div className="py-12 text-center">
              <AlertCircle className="mx-auto mb-4 h-12 w-12 text-red-500" />
              <h3 className="mb-2 text-body font-medium text-gray-900">Error al cargar servicios</h3>
              <p className="text-label text-gray-500">{error.message}</p>
            </div>
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-gray-200 bg-white p-12 text-center">
            <h3 className="mb-2 text-body font-medium text-gray-900">No hay servicios registrados</h3>
            <p className="mb-6 text-label text-gray-500">
              Crea el primer servicio para mostrarlo en la portada.
            </p>
{perm.create && (
            <button
              onClick={openNew}
              className="rounded-lg bg-gray-900 px-6 py-3 text-label font-semibold text-white transition-colors hover:bg-gray-800"
            >
              Crear servicio
            </button>
)}
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-gray-100">
                    <th className="px-6 py-4 text-left text-label font-medium text-gray-500">Nombre</th>
                    <th className="px-6 py-4 text-left text-label font-medium text-gray-500">Icono</th>
                    <th className="px-6 py-4 text-left text-label font-medium text-gray-500">Foto o video</th>
                    <th className="px-6 py-4 text-left text-label font-medium text-gray-500">Estado</th>
                    <th className="px-6 py-4 text-center text-label font-medium text-gray-500">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, index) => {
                    const ServiceIcon = getServiceIcon(item.icon);
                    const fallback = item.image_url ? null : serviceFallbackImage(item);
                    return (
                      <tr key={item.id} className="border-b border-gray-50 transition-colors hover:bg-gray-50">
                        <td className="px-6 py-4 text-label text-gray-900">{item.name}</td>
                        <td className="px-6 py-4 text-label text-gray-500">
                          <span className="inline-flex items-center gap-2">
                            <ServiceIcon className="h-4 w-4 text-gray-400" />
                            {item.icon}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          {item.image_url ? (
                            <div className="relative h-10 w-16 overflow-hidden rounded-md border border-gray-200">
                              <Media src={item.image_url} alt="" showVideoBadge />
                            </div>
                          ) : fallback ? (
                            <span className="inline-flex items-center gap-2">
                              <span className="relative h-10 w-16 overflow-hidden rounded-md border border-dashed border-gray-300">
                                <Media src={fallback} alt="" />
                              </span>
                              <span className="text-label text-gray-400">Por defecto</span>
                            </span>
                          ) : (
                            <span className="text-label text-gray-400">—</span>
                          )}
                        </td>
                        <td className="px-6 py-4">
                          <span
                            className={`rounded-full px-2 py-1 text-label ${
                              item.active ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'
                            }`}
                          >
                            {item.active ? 'Activo' : 'Inactivo'}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex items-center justify-center gap-2">
{perm.edit && (<>
                            <button
                              type="button"
                              onClick={() => void move(index, -1)}
                              disabled={index === 0 || moving}
                              title="Subir"
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-100 disabled:opacity-30"
                            >
                              <ArrowUp className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void move(index, 1)}
                              disabled={index === items.length - 1 || moving}
                              title="Bajar"
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-100 disabled:opacity-30"
                            >
                              <ArrowDown className="h-4 w-4" />
                            </button>
</>)}
                            {perm.edit && <EditButton onClick={() => openEdit(item)} />}
{perm.delete && (
                            <button
                              type="button"
                              onClick={() => setServiceToDelete(item)}
                              disabled={deleteService.isPending}
                              title="Eliminar"
                              className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-1.5 text-label font-medium text-gray-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Eliminar
                            </button>
)}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="border-t border-gray-100 px-6 py-4 text-label text-gray-400">
              El orden de la tabla es el que se ve en la portada. Solo se muestran los servicios activos.
            </p>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(serviceToDelete)}
        title="Eliminar servicio"
        description={`¿Eliminar «${serviceToDelete?.name || ''}»? Deja de mostrarse en la página principal y esta acción no se puede deshacer.`}
        confirmLabel="Eliminar servicio"
        busy={deleteService.isPending}
        onConfirm={() => void confirmDelete()}
        onCancel={() => {
          if (!deleteService.isPending) setServiceToDelete(null);
        }}
      />

      <RecordDialog
        open={formOpen}
        title={editingId ? 'Editar servicio' : 'Nuevo servicio'}
        description={editingId ? 'Actualiza los datos del servicio.' : 'Agrega un servicio o comodidad del hotel.'}
        submitLabel={editingId ? 'Guardar cambios' : 'Crear servicio'}
        imageFolder="relaxweb/servicios"
        fields={[
          { key: 'name', label: 'Nombre', placeholder: 'Wi-Fi', wide: true },
          { key: 'icon', label: 'Icono', type: 'icon' },
          { key: 'description', label: 'Descripción', type: 'textarea', wide: true },
          {
            key: 'image_url',
            label: 'Foto o video (opcional)',
            type: 'image',
            video: true,
            wide: true,
            hint: 'Si lo dejas vacío, se usa la foto por defecto del servicio cuando existe (TV, Wi-Fi, ducha, ventilador, desayuno).',
          },
          { key: 'active', label: 'Estado', type: 'checkbox', hint: 'Visible en el sitio' },
        ]}
        values={values}
        onChange={(key, value) => setValues((prev) => ({ ...prev, [key]: value }))}
        onSubmit={() => void submit()}
        onClose={closeForm}
        busy={busy}
        error={formError}
      />
    </>
  );
}
