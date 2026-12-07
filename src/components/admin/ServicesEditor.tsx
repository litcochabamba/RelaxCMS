import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  GripVertical,
  Image as ImageIcon,
  Loader2,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { SERVICE_ICON_OPTIONS, getServiceIcon } from '../../utils/serviceIcons';
import ImageUploadButton from './ImageUploadButton';
import Media from '../common/Media';
import { serviceFallbackImage } from '../../utils/serviceImages';
import { useCreateService, useDeleteService, useUpdateService } from '../../hooks/useQueries';
import type { Service } from '../../types';

/**
 * Editor de «Servicios del hotel» en el panel CMS: una sola lista, sin
 * grupos. El orden de la lista es el de la portada. Los cambios se aplican
 * con «Guardar cambios» de la sección.
 */

interface ServiceDraft {
  key: string;
  id?: string;
  name: string;
  description: string;
  image_url: string;
  icon: string;
  active: boolean;
}

export interface ServicesEditorHandle {
  save: () => Promise<void>;
}

interface ServicesEditorProps {
  hotelId: string;
  /** Todos los servicios del hotel, incluidos los inactivos, ordenados. */
  services: Service[];
  isLoading?: boolean;
}

let newItemCounter = 0;
function newKey() {
  newItemCounter += 1;
  return `item-${Date.now()}-${newItemCounter}`;
}

function buildDrafts(services: Service[]): ServiceDraft[] {
  return services.map((service) => ({
    key: service.id,
    id: service.id,
    name: service.name,
    description: service.description || '',
    image_url: service.image_url || '',
    icon: service.icon || 'CircleDot',
    active: service.active,
  }));
}

const ServicesEditor = forwardRef<ServicesEditorHandle, ServicesEditorProps>(
  ({ hotelId, services, isLoading }, ref) => {
    const [items, setItems] = useState<ServiceDraft[]>(() => buildDrafts(services));
    const [editingItem, setEditingItem] = useState<string | null>(null);

    const createService = useCreateService();
    const updateService = useUpdateService();
    const deleteService = useDeleteService();
    const saving = createService.isPending || updateService.isPending || deleteService.isPending;

    // Las filas llegan de la base: el borrador se rearma solo cuando los datos
    // cambian de verdad, para no perder ediciones en curso cuando React Query
    // vuelve a consultar (p. ej. al enfocar la ventana).
    const dataSignature = useMemo(
      () =>
        services
          .map(
            (service) =>
              `${service.id}:${service.name}:${service.icon}:${service.active}:${service.order}:${service.description ?? ''}:${service.image_url ?? ''}`
          )
          .join('|'),
      [services]
    );
    const lastSignature = useRef<string | null>(null);

    useEffect(() => {
      if (lastSignature.current === dataSignature) return;
      lastSignature.current = dataSignature;
      setItems(buildDrafts(services));
      setEditingItem(null);
    }, [services, dataSignature]);

    const patchItem = (itemKey: string, patch: Partial<ServiceDraft>) => {
      setItems((prev) => prev.map((item) => (item.key === itemKey ? { ...item, ...patch } : item)));
    };

    const addItem = () => {
      const key = newKey();
      setItems((prev) => [
        ...prev,
        { key, name: '', description: '', image_url: '', icon: 'CircleDot', active: true },
      ]);
      setEditingItem(key);
    };

    const removeItem = (itemKey: string) => {
      setItems((prev) => prev.filter((item) => item.key !== itemKey));
      if (editingItem === itemKey) setEditingItem(null);
    };

    const moveItem = (itemKey: string, direction: -1 | 1) => {
      setItems((prev) => {
        const index = prev.findIndex((item) => item.key === itemKey);
        const target = index + direction;
        if (index < 0 || target < 0 || target >= prev.length) return prev;
        const next = [...prev];
        [next[index], next[target]] = [next[target], next[index]];
        return next;
      });
    };

    useImperativeHandle(ref, () => ({
      save: async () => {
        if (!hotelId) return;
        if (items.some((item) => !item.name.trim())) throw new Error('Hay un servicio sin nombre');

        const previous = new Map(services.map((service) => [service.id, service]));
        const kept: string[] = [];

        for (const [position, item] of items.entries()) {
          const payload = {
            hotel_id: hotelId,
            name: item.name.trim(),
            description: item.description.trim() || null,
            image_url: item.image_url.trim() || null,
            icon: item.icon || 'CircleDot',
            active: item.active,
            order: position,
          };

          if (item.id) {
            kept.push(item.id);
            const before = previous.get(item.id);
            const changed =
              !before ||
              before.name !== payload.name ||
              (before.description || '') !== (payload.description || '') ||
              (before.image_url || '') !== (payload.image_url || '') ||
              (before.icon || '') !== payload.icon ||
              before.active !== payload.active ||
              before.order !== payload.order;
            if (changed) await updateService.mutateAsync({ id: item.id, data: payload });
          } else {
            await createService.mutateAsync(payload);
          }
        }

        for (const service of services) {
          if (!kept.includes(service.id)) await deleteService.mutateAsync(service.id);
        }
      },
    }));

    if (isLoading) {
      return (
        <div className="flex items-center justify-center py-6">
          <Loader2 className="h-5 w-5 animate-spin text-gray-400" />
        </div>
      );
    }

    return (
      <div className="space-y-4">
        <div>
          <p className="text-label font-medium uppercase tracking-wider text-gray-500">Servicios</p>
          <p className="mt-1 text-label text-gray-400">
            {items.length} servicio(s). El orden de la lista es el orden en la portada.
          </p>
        </div>

        <div className="space-y-2">
          {items.length === 0 ? (
            <p className="rounded-xl border border-dashed border-gray-200 py-6 text-center text-label text-gray-500">
              No hay servicios todavía. Agrega el primero.
            </p>
          ) : null}

          {items.map((item, itemIndex) => {
            const Icon = getServiceIcon(item.icon);
            const isEditing = editingItem === item.key;

            if (isEditing) {
              return (
                <div key={item.key} className="space-y-2 rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <div className="flex items-start gap-2">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-900 text-white">
                      <Icon className="h-4 w-4" />
                    </span>
                    <input
                      type="text"
                      value={item.name}
                      onChange={(event) => patchItem(item.key, { name: event.target.value })}
                      placeholder="Nombre (ej. Wi-Fi)"
                      className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-label focus:outline-none focus:ring-2 focus:ring-gray-900/10"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={item.description}
                    onChange={(event) =>
                      patchItem(item.key, { description: event.target.value })
                    }
                    placeholder="Descripción breve"
                    className="w-full resize-none rounded-lg border border-gray-200 bg-white px-3 py-2 text-label focus:outline-none focus:ring-2 focus:ring-gray-900/10"
                  />

                  <div>
                    <p className="mb-1 text-label font-medium uppercase tracking-wider text-gray-500">
                      Foto o video (opcional)
                    </p>
                    <div className="flex items-start gap-2">
                      <div className="relative flex h-20 w-32 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-200 bg-white">
                        {item.image_url ? (
                          <Media src={item.image_url} alt={item.name || 'Servicio'} showVideoBadge />
                        ) : serviceFallbackImage(item) ? (
                          <Media src={serviceFallbackImage(item) || ''} alt="" className="opacity-60" />
                        ) : (
                          <ImageIcon className="h-5 w-5 text-gray-300" />
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <ImageUploadButton
                          label={item.image_url ? 'Cambiar archivo' : 'Subir archivo'}
                          folder="relaxweb/servicios"
                          accept="image/*,video/*"
                          successMessage=""
                          onUploaded={(url) => patchItem(item.key, { image_url: url })}
                          className="!px-2.5 !py-1.5 !text-label"
                        />
                        {item.image_url ? (
                          <button
                            type="button"
                            onClick={() => patchItem(item.key, { image_url: '' })}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-label font-medium text-red-500 hover:bg-red-50"
                          >
                            <Trash2 className="h-3 w-3" />
                            Quitar
                          </button>
                        ) : null}
                      </div>
                    </div>
                    <p className="mt-1 text-label text-gray-400">
                      {!item.image_url && serviceFallbackImage(item)
                        ? 'Sin archivo propio: se muestra la foto por defecto (atenuada aquí). '
                        : ''}
                      Se guarda con «Guardar cambios». El archivo se sube a relaxweb/servicios.
                    </p>
                  </div>

                  <div>
                    <p className="mb-1 text-label font-medium uppercase tracking-wider text-gray-500">
                      Icono
                    </p>
                    <div className="grid max-h-32 grid-cols-8 gap-1 overflow-y-auto rounded-lg border border-gray-200 bg-white p-1.5">
                      {SERVICE_ICON_OPTIONS.map((iconName) => {
                        const OptionIcon = getServiceIcon(iconName);
                        const selected = item.icon === iconName;
                        return (
                          <button
                            key={iconName}
                            type="button"
                            title={iconName}
                            onClick={() => patchItem(item.key, { icon: iconName })}
                            className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
                              selected
                                ? 'bg-gray-900 text-white'
                                : 'text-gray-500 hover:bg-gray-100 hover:text-gray-900'
                            }`}
                          >
                            <OptionIcon className="h-3.5 w-3.5" />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-label text-gray-600">
                      <input
                        type="checkbox"
                        checked={item.active}
                        onChange={(event) =>
                          patchItem(item.key, { active: event.target.checked })
                        }
                        className="h-3.5 w-3.5 rounded border-gray-300"
                      />
                      Visible en la portada
                    </label>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => moveItem(item.key, -1)}
                        disabled={itemIndex === 0}
                        title="Subir"
                        className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-gray-400 hover:text-gray-700 disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveItem(item.key, 1)}
                        disabled={itemIndex === items.length - 1}
                        title="Bajar"
                        className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-gray-400 hover:text-gray-700 disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingItem(null)}
                        className="flex items-center gap-1 rounded-lg bg-gray-900 px-2.5 py-1.5 text-label font-medium text-white hover:bg-gray-800"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Listo
                      </button>
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={item.key}
                className="flex items-center gap-2 rounded-lg border border-gray-100 px-2 py-1.5"
              >
                <GripVertical className="hidden h-3.5 w-3.5 shrink-0 text-gray-300 sm:block" />
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg ${
                    item.active ? 'bg-gray-100 text-gray-700' : 'bg-gray-50 text-gray-300'
                  }`}
                >
                  {item.image_url || serviceFallbackImage(item) ? (
                    <Media src={item.image_url || serviceFallbackImage(item) || ''} alt={item.name || 'Servicio'} />
                  ) : (
                    <Icon className="h-4 w-4" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={`truncate text-label ${item.active ? 'text-gray-800' : 'text-gray-400'}`}>
                    {item.name || 'Sin nombre'}
                  </p>
                  {item.description ? (
                    <p className="truncate text-label text-gray-400">{item.description}</p>
                  ) : null}
                </div>
                {!item.active ? (
                  <span className="shrink-0 rounded bg-gray-100 px-1.5 py-0.5 text-label text-gray-500">
                    Oculto
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={() => setEditingItem(item.key)}
                  title="Editar servicio"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gray-50 text-gray-500 hover:bg-gray-100"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => removeItem(item.key)}
                  title="Eliminar servicio"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gray-50 text-red-400 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}

          <button
            type="button"
            onClick={addItem}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border-2 border-dashed border-gray-200 py-2 text-label font-medium text-gray-500 transition-colors hover:border-gray-900 hover:text-gray-900"
          >
            <Plus className="h-3.5 w-3.5" />
            Agregar servicio
          </button>
        </div>

        {saving ? (
          <p className="flex items-center justify-center gap-2 text-label text-gray-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Guardando servicios...
          </p>
        ) : (
          <p className="text-center text-label text-gray-400">Los cambios se aplican con Guardar cambios.</p>
        )}
      </div>
    );
  }
);

ServicesEditor.displayName = 'ServicesEditor';

export default ServicesEditor;
