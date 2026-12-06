import { Fragment, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import ConfirmDialog from '../../../components/common/ConfirmDialog';
import {
  useHotels,
  useHotelConfig,
  useUpsertHotelConfig,
  useServices,
  useCreateService,
  useUpdateService,
  useDeleteService,
} from '../../../hooks/useQueries';
import type { Service, Hotel } from '../../../types';
import { DEFAULT_SERVICE_ICON, getServiceIcon } from '../../../utils/serviceIcons';
import { parseServiceGroups, serializeServiceGroups, type ServiceGroupConfig } from '../../../components/home/ServicesSection';
import {
  Plus,
  Trash2,
  Eye,
  ChevronDown,
  Loader2,
  AlertCircle,
  ArrowUp,
  ArrowDown,
  EyeOff,
} from 'lucide-react';
import { EditButton } from '../shared/EditButton';
import { RecordDialog, type RecordValues, toNumber, toText } from '../shared/RecordDialog';

// Servicios del hotel
export default function ServicesSection() {
  const { data: hotels } = useHotels();
  const hotel = (Array.isArray(hotels) ? hotels[0] : undefined) as Hotel | undefined;
  const hotelId = hotel?.id || '';
  // Las servicios viven en Supabase (`servicios`), no llegan del PMS: el
  // endpoint de RelaxPMS solo publica habitaciones, tarifas y reservas.
  const { data: services, isLoading, error } = useServices(hotelId, true);
  const createService = useCreateService();
  const updateService = useUpdateService();
  const deleteService = useDeleteService();
  const upsertConfig = useUpsertHotelConfig();
  const { data: configsData } = useHotelConfig(hotelId);
  const [groups, setGroups] = useState<ServiceGroupConfig[]>([]);
  const [newGroup, setNewGroup] = useState('');
  const [groupToRemove, setGroupToRemove] = useState<ServiceGroupConfig | null>(null);
  // Por defecto los grupos se ven expandidos; este arreglo guarda los plegados.
  const [collapsedGroups, setCollapsedGroups] = useState<string[]>([]);
  // Última configuración leída del servidor: evita pisar el estado local con
  // cada refetch que dispara el propio guardado.
  const lastGroupsSignature = useRef<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [values, setValues] = useState<RecordValues>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [serviceToDelete, setServiceToDelete] = useState<Service | null>(null);

  const items = (Array.isArray(services) ? services : []) as Service[];
  const groupsConfigValue =
    ((Array.isArray(configsData) ? configsData : []) as Array<{ key: string; value: string }>).find(
      (config) => config.key === 'services_groups'
    )?.value || '';
  const categoriesInUse = Array.from(new Set(items.map((item) => item.category).filter(Boolean)));
  const unconfiguredGroups = categoriesInUse.filter(
    (category) => !groups.some((group) => group.category === category)
  );

  // Una sola lista para la tabla: los grupos configurados (aunque estén vacíos)
  // y al final las categorías que existen en servicios pero no en la config.
  const displayGroups: Array<ServiceGroupConfig & { configured: boolean }> = [
    ...groups.map((group) => ({ ...group, configured: true })),
    ...unconfiguredGroups.map((category) => ({ category, visible: true, configured: false })),
  ];

  useEffect(() => {
    if (lastGroupsSignature.current === groupsConfigValue) return;
    lastGroupsSignature.current = groupsConfigValue;
    setGroups(parseServiceGroups(groupsConfigValue) || []);
  }, [groupsConfigValue]);
  const busy = createService.isPending || updateService.isPending;
  const categories = Array.from(new Set(items.map((item) => item.category).filter(Boolean)));

  const openNew = (initialCategory?: string) => {
    setEditingId(null);
    setValues({
      name: '',
      category: initialCategory || displayGroups[0]?.category || categories[0] || 'Servicios',
      icon: DEFAULT_SERVICE_ICON,
      description: '',
      image_url: '',
      order: String(items.length),
      active: true,
    });
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (service: Service) => {
    setEditingId(service.id);
    setValues({
      name: service.name || '',
      category: service.category || 'Servicios',
      icon: service.icon || DEFAULT_SERVICE_ICON,
      description: service.description || '',
      image_url: service.image_url || '',
      order: String(service.order ?? 0),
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
    const category = toText(values.category);
    if (!name) {
      setFormError('El nombre es obligatorio');
      return;
    }
    if (!category) {
      setFormError('La categoría es obligatoria');
      return;
    }
    const payload = {
      name,
      category,
      icon: toText(values.icon) || DEFAULT_SERVICE_ICON,
      description: toText(values.description) || null,
      image_url: toText(values.image_url) || null,
      order: toNumber(values.order, items.length),
      active: Boolean(values.active),
    };
    try {
      if (editingId) {
        await updateService.mutateAsync({ id: editingId, data: payload });
        toast.success('Servicio actualizado');
      } else {
        await createService.mutateAsync({ hotel_id: hotelId, value: null, ...payload });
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

  // Los grupos viven en `configuracion_hotel.services_groups`: el orden del
  // arreglo es el de la portada y `visible` decide si se muestra. Es la misma
  // clave que edita el panel flotante, así las dos vistas quedan iguales.
  const persistGroups = async (next: ServiceGroupConfig[]) => {
    if (!hotelId) return;
    const previous = groups;
    const serialized = serializeServiceGroups(next);
    setGroups(next);
    try {
      await upsertConfig.mutateAsync({
        hotelId,
        key: 'services_groups',
        value: serialized,
        group: 'sections',
      });
      lastGroupsSignature.current = serialized;
    } catch {
      setGroups(previous);
      toast.error('No se pudieron guardar los grupos');
    }
  };

  const addGroup = (category?: string) => {
    const name = (category ?? newGroup).trim();
    if (!name) return;
    if (groups.some((group) => group.category.toLowerCase() === name.toLowerCase())) {
      toast.error('Ese grupo ya existe');
      return;
    }
    void persistGroups([...groups, { category: name, visible: true }]);
    setNewGroup('');
  };

  const moveGroup = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= groups.length) return;
    const next = [...groups];
    [next[index], next[target]] = [next[target], next[index]];
    void persistGroups(next);
  };

  const toggleGroup = (index: number) => {
    void persistGroups(
      groups.map((group, position) =>
        position === index ? { ...group, visible: !group.visible } : group
      )
    );
  };

  const toggleGroupCollapsed = (category: string) => {
    setCollapsedGroups((current) =>
      current.includes(category)
        ? current.filter((item) => item !== category)
        : [...current, category]
    );
  };

  const confirmRemoveGroup = async () => {
    if (!groupToRemove) return;
    const next = groups.filter((group) => group.category !== groupToRemove.category);
    setGroupToRemove(null);
    await persistGroups(next);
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
          <button
            onClick={() => openNew()}
            className="flex items-center gap-2 rounded-lg bg-gray-900 px-4 py-2 text-label font-medium text-white transition-colors hover:bg-gray-800"
          >
            <Plus className="w-4 h-4" />
            Nuevo
          </button>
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
        ) : displayGroups.length === 0 ? (
          <div className="rounded-xl border border-gray-200 bg-white p-12 text-center">
            <h3 className="mb-2 text-body font-medium text-gray-900">No hay servicios registrados</h3>
            <p className="mb-6 text-label text-gray-500">
              Creá la primera servicio para mostrarla en la portada.
            </p>
            <button
              onClick={() => openNew()}
              className="rounded-lg bg-gray-900 px-6 py-3 text-label font-semibold text-white transition-colors hover:bg-gray-800"
            >
              Crear servicio
            </button>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-gray-100">
                    <th className="px-6 py-4 text-left text-label font-medium text-gray-500">Nombre</th>
                    <th className="px-6 py-4 text-left text-label font-medium text-gray-500">Icono</th>
                    <th className="px-6 py-4 text-left text-label font-medium text-gray-500">Estado</th>
                    <th className="px-6 py-4 text-center text-label font-medium text-gray-500">
                      Acciones
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {displayGroups.map((group) => {
                    const groupItems = items.filter((item) => item.category === group.category);
                    const collapsed = collapsedGroups.includes(group.category);
                    const groupIndex = groups.findIndex(
                      (configured) => configured.category === group.category
                    );
                    const GroupIcon = group.visible ? Eye : EyeOff;
                    return (
                      <Fragment key={`grupo-${group.category}`}>
                        <tr className="border-b border-gray-100 bg-gray-50/80">
                          <td colSpan={4} className="px-6 py-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => toggleGroupCollapsed(group.category)}
                                title={collapsed ? 'Expandir grupo' : 'Contraer grupo'}
                                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-gray-200/70"
                              >
                                <ChevronDown
                                  className={`h-4 w-4 transition-transform ${
                                    collapsed ? '-rotate-90' : ''
                                  }`}
                                />
                              </button>
                              <span
                                className={`text-label font-medium ${
                                  group.visible ? 'text-gray-900' : 'text-gray-400'
                                }`}
                              >
                                {group.category}
                              </span>
                              <span className="text-label text-gray-400">
                                {groupItems.length}{' '}
                                {groupItems.length === 1 ? 'servicio' : 'servicios'}
                              </span>
                              {group.configured && !group.visible ? (
                                <span className="rounded-full bg-gray-200/70 px-2 py-0.5 text-label font-medium text-gray-600">
                                  Oculto en la portada
                                </span>
                              ) : null}
                              {group.configured ? null : (
                                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-label font-medium text-amber-800">
                                  Sin configurar
                                </span>
                              )}
                              <span className="flex-1" />
                              {group.configured ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openNew(group.category)}
                                    title={`Nuevo servicio en «${group.category}»`}
                                    className="flex h-7 w-7 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-200/70"
                                  >
                                    <Plus className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => toggleGroup(groupIndex)}
                                    disabled={upsertConfig.isPending}
                                    title={
                                      group.visible ? 'Ocultar en la portada' : 'Mostrar en la portada'
                                    }
                                    className="flex h-7 w-7 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-200/70 disabled:opacity-40"
                                  >
                                    <GroupIcon className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => moveGroup(groupIndex, -1)}
                                    disabled={groupIndex === 0 || upsertConfig.isPending}
                                    title="Subir grupo"
                                    className="flex h-7 w-7 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-200/70 disabled:opacity-30"
                                  >
                                    <ArrowUp className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => moveGroup(groupIndex, 1)}
                                    disabled={
                                      groupIndex === groups.length - 1 || upsertConfig.isPending
                                    }
                                    title="Bajar grupo"
                                    className="flex h-7 w-7 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-200/70 disabled:opacity-30"
                                  >
                                    <ArrowDown className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setGroupToRemove(group)}
                                    disabled={upsertConfig.isPending}
                                    title="Quitar grupo"
                                    className="flex h-7 w-7 items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => addGroup(group.category)}
                                  disabled={upsertConfig.isPending}
                                  title="Agregar esta categoría a los grupos"
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-2.5 py-1 text-label font-medium text-gray-600 transition-colors hover:border-gray-400 hover:text-gray-900 disabled:opacity-50"
                                >
                                  <Plus className="h-3 w-3" />
                                  Agregar a grupos
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>

                        {collapsed ? null : groupItems.length === 0 ? (
                          <tr className="border-b border-gray-50">
                            <td colSpan={4} className="px-12 py-3 text-label text-gray-400">
                              Todavía no tiene servicios. Asignale esta categoría a un servicio
                              para que aparezca en la portada.
                            </td>
                          </tr>
                        ) : (
                          groupItems.map((item) => {
                            const ServiceIcon = getServiceIcon(item.icon);
                            return (
                              <tr
                                key={item.id}
                                className="border-b border-gray-50 transition-colors hover:bg-gray-50"
                              >
                                <td className="px-6 py-4 text-label text-gray-900">{item.name}</td>
                                <td className="px-6 py-4 text-label text-gray-500">
                                  <span className="inline-flex items-center gap-2">
                                    <ServiceIcon className="h-4 w-4 text-gray-400" />
                                    {item.icon}
                                  </span>
                                </td>
                                <td className="px-6 py-4">
                                  <span
                                    className={`rounded-full px-2 py-1 text-label ${
                                      item.active
                                        ? 'bg-green-100 text-green-800'
                                        : 'bg-gray-100 text-gray-800'
                                    }`}
                                  >
                                    {item.active ? 'Activa' : 'Inactiva'}
                                  </span>
                                </td>
                                <td className="px-6 py-4">
                                  <div className="flex items-center justify-center gap-2">
                                    <EditButton onClick={() => openEdit(item)} />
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
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 px-6 py-4">
              <div className="flex flex-1 flex-wrap items-center gap-2">
                <input
                  value={newGroup}
                  onChange={(event) => setNewGroup(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      addGroup();
                    }
                  }}
                  placeholder="Nuevo grupo (por ejemplo, Servicios)"
                  className="min-w-[200px] flex-1 rounded-lg border border-gray-300 px-3 py-2 text-label focus:outline-none focus:ring-2 focus:ring-gray-900/10"
                />
                <button
                  type="button"
                  onClick={() => addGroup()}
                  disabled={!newGroup.trim() || upsertConfig.isPending}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-2 text-label font-medium text-gray-700 transition-colors hover:border-gray-400 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  Agregar grupo
                </button>
              </div>
              <p className="w-full text-label text-gray-400">
                El orden de los grupos es el que se ve en la portada. Un grupo se muestra solo si
                tiene servicios activos asignados.
              </p>
            </div>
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

      <ConfirmDialog
        open={Boolean(groupToRemove)}
        title="Quitar grupo de la lista"
        description={`¿Quitar «${groupToRemove?.category || ''}» de los grupos configurados? Los servicios no se borran: si esa categoría todavía tiene servicios, el grupo vuelve a aparecer al final y visible. Para ocultarlo del sitio, usá el ojo.`}
        confirmLabel="Quitar grupo"
        busy={upsertConfig.isPending}
        onConfirm={() => void confirmRemoveGroup()}
        onCancel={() => {
          if (!upsertConfig.isPending) setGroupToRemove(null);
        }}
      />

      <RecordDialog
        open={formOpen}
        title={editingId ? 'Editar servicio' : 'Nuevo servicio'}
        description={
          editingId
            ? 'Actualiza los datos de el servicio.'
            : 'Agrega un servicio o comodidad del hotel.'
        }
        submitLabel={editingId ? 'Guardar cambios' : 'Crear servicio'}
        imageFolder="relaxweb/servicios"
        fields={[
          { key: 'name', label: 'Nombre', placeholder: 'Wi-Fi', wide: true },
          {
            key: 'category',
            label: 'Grupo',
            type: 'select',
            options: displayGroups.map((group) => group.category),
            allowCustom: true,
            placeholder: 'Nombre del grupo',
            hint: 'El grupo es el encabezado de la tabla y el que se ve en la portada.',
          },
          { key: 'icon', label: 'Icono', type: 'icon' },
          { key: 'description', label: 'Descripción', type: 'textarea', wide: true },
          { key: 'image_url', label: 'Foto (opcional)', type: 'image', wide: true },
          { key: 'order', label: 'Orden', type: 'number', hint: 'Menor número aparece primero.' },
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
