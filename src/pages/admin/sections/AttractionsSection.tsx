import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { db, uploadCloudinaryImage } from '../../../api/client';
import {
  useHotels,
  useHotelConfig,
  useAttractionsWithImages,
  useCreateAttraction,
  useUpdateAttraction,
} from '../../../hooks/useQueries';
import type { Attraction, AttractionImage, Hotel } from '../../../types';
import {
  inferMediaType,
  parseFolderOverrides,
  resolveAttractionMedia,
  useAttractionsMedia,
} from '../../../hooks/useAttractionsMedia';
import { Image, Trash2, Loader2, ImagePlus, Upload, Film } from 'lucide-react';
import { DataSection } from '../shared/DataSection';
import { EditButton } from '../shared/EditButton';
import { RecordDialog, type RecordValues, toNumber, toText } from '../shared/RecordDialog';

// Attractions Section
type PendingMedia = { url: string; name: string; type: 'image' | 'video' };

// Miniatura de la tabla: si la URL guardada ya no responde, se muestra un
// marcador en vez del icono roto.
function AttractionThumb({ url, alt }: { url: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className="flex w-12 h-9 flex-shrink-0 items-center justify-center rounded bg-gray-100 text-gray-300">
        <Image className="h-4 w-4" />
      </div>
    );
  }
  return (
    <img
      src={url}
      alt={alt}
      onError={() => setFailed(true)}
      className="w-12 h-9 object-cover rounded flex-shrink-0"
    />
  );
}

export default function AttractionsSection() {
  const { data: hotels } = useHotels();
  const hotel = (Array.isArray(hotels) ? hotels[0] : undefined) as Hotel | undefined;
  const hotelId = hotel?.id || '';
  const { data: attractions, isLoading, error } = useAttractionsWithImages(hotelId, true);
  // Las fotos curadas viven en public/atractivos, no en la base: se resuelven
  // igual que en la portada para que la tabla muestre la imagen publicada.
  const { folders } = useAttractionsMedia();
  const { data: configsData } = useHotelConfig(hotelId);
  // Carpetas asignadas a mano en la portada (attractions_media_folders):
  // sin esto la tabla buscaría la carpeta por título y mostraría otra foto.
  const folderOverrides = useMemo(() => {
    const configs = (Array.isArray(configsData) ? configsData : []) as Array<{
      key: string;
      value: string;
    }>;
    return parseFolderOverrides(
      configs.find((config) => config.key === 'attractions_media_folders')?.value
    );
  }, [configsData]);
  const createAttraction = useCreateAttraction();
  const updateAttraction = useUpdateAttraction();
  const queryClient = useQueryClient();
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [values, setValues] = useState<RecordValues>({});
  const [formError, setFormError] = useState<string | null>(null);
  // Medios ya guardados del atractivo que se está editando.
  const [existingMedia, setExistingMedia] = useState<AttractionImage[]>([]);
  // Medios recién subidos a Cloudinary que todavía no tienen atractivo: se
  // insertan en `atractivo_imagenes` cuando el atractivo ya tiene id.
  const [pendingMedia, setPendingMedia] = useState<PendingMedia[]>([]);
  const [uploading, setUploading] = useState(false);
  const [removingMediaId, setRemovingMediaId] = useState<string | null>(null);

  const items = (Array.isArray(attractions) ? attractions : []) as Array<
    Attraction & { images?: AttractionImage[] }
  >;
  const busy = createAttraction.isPending || updateAttraction.isPending;

  const openNew = () => {
    setEditingId(null);
    setExistingMedia([]);
    setPendingMedia([]);
    setValues({
      title: '',
      description: '',
      location: '',
      latitude: '',
      longitude: '',
      order: String(items.length),
      active: true,
    });
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (attraction: Attraction & { images?: AttractionImage[] }) => {
    setEditingId(attraction.id);
    setExistingMedia(attraction.images || []);
    setPendingMedia([]);
    setValues({
      title: attraction.title || '',
      description: attraction.description || '',
      location: attraction.location || '',
      latitude:
        typeof attraction.latitude === 'number' && Number.isFinite(attraction.latitude)
          ? String(attraction.latitude)
          : '',
      longitude:
        typeof attraction.longitude === 'number' && Number.isFinite(attraction.longitude)
          ? String(attraction.longitude)
          : '',
      order: String(attraction.order ?? 0),
      active: attraction.active,
    });
    setFormError(null);
    setFormOpen(true);
  };

  const closeForm = () => {
    if (busy || uploading) return;
    setFormOpen(false);
    setFormError(null);
    setPendingMedia([]);
    setExistingMedia([]);
  };

  // Sube a Cloudinary antes de guardar: el archivo no depende del atractivo,
  // solo su fila en `atractivo_imagenes`.
  const uploadMediaFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    const added: PendingMedia[] = [];
    const failures: string[] = [];
    for (const file of Array.from(files)) {
      const { upload, error: uploadError } = await uploadCloudinaryImage(file, 'relaxweb/atractivos');
      if (uploadError || !upload) {
        failures.push(uploadError || `No se pudo subir ${file.name}`);
        continue;
      }
      added.push({
        url: upload.url,
        name: file.name,
        type: file.type.startsWith('video/') ? 'video' : 'image',
      });
    }
    setUploading(false);
    if (added.length > 0) setPendingMedia((prev) => [...prev, ...added]);
    if (failures.length > 0) toast.error(failures[0]);
    else toast.success(added.length === 1 ? 'Archivo listo' : `${added.length} archivos listos`);
  };

  const removeExistingMedia = async (image: AttractionImage) => {
    setRemovingMediaId(image.id);
    try {
      const { error: removeError } = await db.delete('atractivo_imagenes', { id: image.id });
      if (removeError) throw new Error(removeError);
      setExistingMedia((prev) => prev.filter((item) => item.id !== image.id));
      await queryClient.invalidateQueries({ queryKey: ['attractionsWithImages'] });
      toast.success('Archivo quitado');
    } catch (removalError) {
      toast.error(
        removalError instanceof Error ? removalError.message : 'No se pudo quitar el archivo'
      );
    } finally {
      setRemovingMediaId(null);
    }
  };

  const coordinate = (value: string | boolean | undefined) => {
    const parsed = Number.parseFloat(toText(value).replace(',', '.'));
    return Number.isFinite(parsed) ? parsed : null;
  };

  const submit = async () => {
    if (!hotelId) {
      setFormError('Falta el hotel activo');
      return;
    }
    const title = toText(values.title);
    if (!title) {
      setFormError('El nombre es obligatorio');
      return;
    }
    const payload = {
      title,
      description: toText(values.description) || null,
      location: toText(values.location) || null,
      latitude: coordinate(values.latitude),
      longitude: coordinate(values.longitude),
      order: toNumber(values.order, items.length),
      active: Boolean(values.active),
    };
    try {
      let attractionId: string | null = editingId;
      if (editingId) {
        await updateAttraction.mutateAsync({ id: editingId, data: payload });
      } else {
        const created = await createAttraction.mutateAsync({ hotel_id: hotelId, ...payload });
        attractionId = created?.id ?? null;
        // El atractivo ya quedó creado. Si después falla un archivo, el
        // formulario sigue abierto pero ahora edita esta misma fila, así que
        // reintentar no genera un duplicado.
        if (attractionId) setEditingId(attractionId);
      }

      // Los medios se guardan uno por uno: un archivo que falla no invalida los
      // demás ni vuelve a crear el atractivo.
      const failedFiles: PendingMedia[] = [];
      const savedMedia: AttractionImage[] = [];
      let nextOrder = existingMedia.length;

      if (attractionId) {
        for (const item of pendingMedia) {
          const { data: inserted, error: mediaError } = await db.insert<AttractionImage>(
            'atractivo_imagenes',
            {
              attraction_id: attractionId,
              image_url: item.url,
              alt_text: item.name,
              order: nextOrder,
            }
          );
          if (mediaError) {
            failedFiles.push(item);
            continue;
          }
          nextOrder += 1;
          if (inserted) savedMedia.push(inserted);
        }
      } else if (pendingMedia.length > 0) {
        failedFiles.push(...pendingMedia);
      }

      if (savedMedia.length > 0) {
        setExistingMedia((prev) => [...prev, ...savedMedia]);
        await queryClient.invalidateQueries({ queryKey: ['attractionsWithImages'] });
      }

      // Solo quedan pendientes los archivos que no se guardaron.
      setPendingMedia(failedFiles);

      if (failedFiles.length > 0) {
        setFormError(
          `El atractivo se guardó, pero no se pudieron guardar estos archivos: ${failedFiles
            .map((item) => item.name)
            .join(', ')}. Reintentá: se suben sin crear un atractivo nuevo.`
        );
        return;
      }

      toast.success(editingId ? 'Atractivo actualizado' : 'Atractivo creado');
      setFormOpen(false);
      setFormError(null);
      setPendingMedia([]);
      setExistingMedia([]);
    } catch (mutationError) {
      setFormError(
        mutationError instanceof Error ? mutationError.message : 'No se pudo guardar el atractivo'
      );
    }
  };

  // Fotos curadas de public/atractivos para el atractivo que se edita: no son
  // filas de la base, así que se muestran como referencia de solo lectura.
  const editingAttraction = editingId ? items.find((item) => item.id === editingId) || null : null;
  const folderMedia = useMemo(
    () =>
      editingAttraction
        ? resolveAttractionMedia(
            { id: editingAttraction.id, title: editingAttraction.title, images: [] },
            folders,
            folderOverrides
          )
        : [],
    [editingAttraction, folders, folderOverrides]
  );

  const mediaCount = existingMedia.length + pendingMedia.length + folderMedia.length;

  return (
    <>
      <DataSection
        title="Atractivos Turísticos"
        isLoading={isLoading}
        error={error}
        data={items}
        columns={[
          {
            key: 'title',
            label: 'Nombre',
            render: (item: any) => {
              const thumb = resolveAttractionMedia(item, folders, folderOverrides)[0];
              return (
                <div className="flex items-center gap-3 min-w-0">
                  {!thumb ? (
                    <div className="w-12 h-9 rounded bg-gray-100 flex-shrink-0" />
                  ) : thumb.type === 'video' ? (
                    <div className="flex w-12 h-9 flex-shrink-0 items-center justify-center rounded bg-gray-100 text-gray-400">
                      <Film className="h-4 w-4" />
                    </div>
                  ) : (
                    <AttractionThumb url={thumb.url} alt={item.title} />
                  )}
                  <span className="font-medium text-gray-900 truncate">{item.title}</span>
                </div>
              );
            },
          },
          { key: 'description', label: 'Descripción', render: (item: any) => (
            <span className="line-clamp-1">{item.description}</span>
          )},
          { key: 'location', label: 'Ubicación', render: (item: any) => (
            <span className="text-gray-500">{item.location || '—'}</span>
          )},
          { key: 'active', label: 'Estado', render: (item: any) => (
            <span className={`px-2 py-1 rounded-full text-xs ${item.active ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'}`}>
              {item.active ? 'Activo' : 'Inactivo'}
            </span>
          )},
        ]}
        emptyMessage="No hay atractivos turísticos registrados"
        onAdd={openNew}
        rowActions={(item: any) => <EditButton onClick={() => openEdit(item)} />}
      />

      <RecordDialog
        open={formOpen}
        title={editingId ? 'Editar atractivo' : 'Nuevo atractivo'}
        description={
          editingId
            ? 'Actualiza los datos y los archivos del atractivo.'
            : 'Agrega un lugar de interés cercano, con sus fotos o videos.'
        }
        submitLabel={editingId ? 'Guardar cambios' : 'Crear atractivo'}
        imageFolder="relaxweb/atractivos"
        fields={[
          { key: 'title', label: 'Nombre', placeholder: 'Cristo de la Concordia', wide: true },
          { key: 'location', label: 'Ubicación', placeholder: 'Cerro San Pedro, Cochabamba' },
          { key: 'order', label: 'Orden', type: 'number', hint: 'Menor número aparece primero.' },
          { key: 'latitude', label: 'Latitud', placeholder: '-17.3841' },
          { key: 'longitude', label: 'Longitud', placeholder: '-66.1570' },
          { key: 'description', label: 'Descripción', type: 'textarea', wide: true },
          { key: 'active', label: 'Estado', type: 'checkbox', hint: 'Visible en el sitio' },
        ]}
        values={values}
        onChange={(key, value) => setValues((prev) => ({ ...prev, [key]: value }))}
        onSubmit={() => void submit()}
        onClose={closeForm}
        busy={busy}
        error={formError}
      >
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-gray-500">
              <ImagePlus className="h-3.5 w-3.5" /> Fotos y videos
              {mediaCount > 0 ? <span className="text-gray-400">· {mediaCount}</span> : null}
            </span>
            <label
              className={`flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium ${
                uploading
                  ? 'cursor-wait bg-gray-100 text-gray-400'
                  : 'bg-gray-900 text-white hover:bg-gray-800'
              }`}
            >
              {uploading ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Upload className="h-3 w-3" />
              )}
              {uploading ? 'Subiendo...' : 'Subir'}
              <input
                type="file"
                multiple
                accept="image/*,video/*"
                className="hidden"
                disabled={uploading}
                onChange={(event) => {
                  void uploadMediaFiles(event.target.files);
                  event.target.value = '';
                }}
              />
            </label>
          </div>

          {mediaCount === 0 ? (
            <p className="rounded-lg border border-dashed border-gray-200 py-3 text-center text-[11px] text-gray-400">
              Subí las fotos y videos ahora: se guardan junto con el atractivo.
            </p>
          ) : (
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
              {existingMedia.map((image) => (
                <div key={image.id} className="relative aspect-square overflow-hidden rounded-lg bg-gray-100">
                  {inferMediaType(image.image_url) === 'video' ? (
                    <div className="flex h-full w-full items-center justify-center text-gray-400">
                      <Film className="h-5 w-5" />
                    </div>
                  ) : (
                    <img src={image.image_url} alt="" className="h-full w-full object-cover" />
                  )}
                  <button
                    type="button"
                    onClick={() => void removeExistingMedia(image)}
                    disabled={removingMediaId === image.id}
                    title="Quitar archivo"
                    className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-md bg-white/90 text-gray-600 transition-colors hover:text-red-600 disabled:opacity-50"
                  >
                    {removingMediaId === image.id ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Trash2 className="h-3 w-3" />
                    )}
                  </button>
                </div>
              ))}
              {pendingMedia.map((item, index) => (
                <div key={`${item.url}-${index}`} className="relative aspect-square overflow-hidden rounded-lg bg-gray-100">
                  {item.type === 'video' ? (
                    <div className="flex h-full w-full items-center justify-center text-gray-400">
                      <Film className="h-5 w-5" />
                    </div>
                  ) : (
                    <img src={item.url} alt="" className="h-full w-full object-cover" />
                  )}
                  <button
                    type="button"
                    onClick={() => setPendingMedia((prev) => prev.filter((_, i) => i !== index))}
                    title="Quitar archivo"
                    className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-md bg-white/90 text-gray-600 transition-colors hover:text-red-600"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                  <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gray-900/70 px-1 py-0.5 text-[9px] text-white">
                    Sin guardar
                  </span>
                </div>
              ))}
              {folderMedia.map((file, index) => (
                <div
                  key={`${file.url}-${index}`}
                  className="relative aspect-square overflow-hidden rounded-lg bg-gray-100"
                  title={file.name}
                >
                  {file.type === 'video' ? (
                    <div className="flex h-full w-full items-center justify-center text-gray-400">
                      <Film className="h-5 w-5" />
                    </div>
                  ) : (
                    <img src={file.url} alt="" className="h-full w-full object-cover" />
                  )}
                  <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gray-900/70 px-1 py-0.5 text-[9px] text-white">
                    Carpeta
                  </span>
                </div>
              ))}
            </div>
          )}

          {folderMedia.length > 0 ? (
            <p className="text-[11px] leading-relaxed text-gray-400">
              Los archivos con etiqueta «Carpeta» están en public/atractivos y se administran
              desde el panel flotante del sitio; acá se muestran como referencia de solo lectura.
            </p>
          ) : null}
        </div>
      </RecordDialog>
    </>
  );
}
