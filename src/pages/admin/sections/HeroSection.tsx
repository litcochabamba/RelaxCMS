import { useState } from 'react';
import toast from 'react-hot-toast';
import { useHotels, useHeroSlides, useCreateHeroSlide, useUpdateHeroSlides } from '../../../hooks/useQueries';
import type { HeroSlide, Hotel } from '../../../types';
import { DataSection } from '../shared/DataSection';
import { EditButton } from '../shared/EditButton';
import { RecordDialog, type RecordValues, toNumber, toText } from '../shared/RecordDialog';

// Hero Slides Section
export default function HeroSection() {
  const { data: hotels } = useHotels();
  const hotel = (Array.isArray(hotels) ? hotels[0] : undefined) as Hotel | undefined;
  const hotelId = hotel?.id || '';
  // Incluye los inactivos: si se oculta un slide debe seguir en la tabla para
  // poder volver a publicarlo.
  const { data: slides, isLoading, error } = useHeroSlides(hotelId, true);
  const createSlide = useCreateHeroSlide();
  const updateSlide = useUpdateHeroSlides();
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [values, setValues] = useState<RecordValues>({});
  const [formError, setFormError] = useState<string | null>(null);

  const items = (Array.isArray(slides) ? slides : []) as HeroSlide[];
  const busy = createSlide.isPending || updateSlide.isPending;

  const openNew = () => {
    setEditingId(null);
    setValues({
      title: '',
      description: '',
      image_url: '',
      order: String(items.length),
      active: true,
    });
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (slide: HeroSlide) => {
    setEditingId(slide.id);
    setValues({
      title: slide.title || '',
      description: slide.description || '',
      image_url: slide.image_url || '',
      order: String(slide.order ?? 0),
      active: slide.active,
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
    const title = toText(values.title);
    const imageUrl = toText(values.image_url);
    if (!title) {
      setFormError('El título es obligatorio');
      return;
    }
    if (!imageUrl) {
      setFormError('La imagen es obligatoria');
      return;
    }
    const payload = {
      title,
      description: toText(values.description) || null,
      image_url: imageUrl,
      order: toNumber(values.order, items.length),
      active: Boolean(values.active),
    };
    try {
      if (editingId) {
        await updateSlide.mutateAsync({ id: editingId, data: payload });
        toast.success('Slide actualizado');
      } else {
        await createSlide.mutateAsync({
          hotel_id: hotelId,
          ...payload,
          image_mobile_url: null,
          video_url: null,
          video_mobile_url: null,
          button_text: null,
          button_link: null,
          duration: 6,
        });
        toast.success('Slide creado');
      }
      setFormOpen(false);
      setFormError(null);
    } catch (mutationError) {
      setFormError(
        mutationError instanceof Error ? mutationError.message : 'No se pudo guardar el slide'
      );
    }
  };

  return (
    <>
      <DataSection
        title="Carrusel Hero"
        isLoading={isLoading}
        error={error}
        data={items}
        columns={[
          { key: 'title', label: 'Título' },
          { key: 'image_url', label: 'Imagen', render: (item: any) => (
            <img src={item.image_url} alt={item.title} className="w-16 h-10 object-cover rounded" />
          )},
          { key: 'order', label: 'Orden' },
          { key: 'active', label: 'Estado', render: (item: any) => (
            <span className={`px-2 py-1 rounded-full text-label ${item.active ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'}`}>
              {item.active ? 'Activo' : 'Inactivo'}
            </span>
          )},
        ]}
        emptyMessage="No hay slides en el carrusel"
        onAdd={openNew}
        rowActions={(item: HeroSlide) => <EditButton onClick={() => openEdit(item)} />}
      />

      <RecordDialog
        open={formOpen}
        title={editingId ? 'Editar slide' : 'Nuevo slide'}
        description={
          editingId
            ? 'Actualiza el texto, la imagen o el orden del slide.'
            : 'Agrega una imagen al carrusel principal.'
        }
        submitLabel={editingId ? 'Guardar cambios' : 'Crear slide'}
        imageFolder="relaxweb/hero"
        fields={[
          { key: 'title', label: 'Título', placeholder: 'Bienvenido a Hostal Relax', wide: true },
          { key: 'image_url', label: 'Imagen de escritorio', type: 'image', wide: true, hint: 'También se usa en móvil si no cargás una vertical desde el panel flotante.' },
          { key: 'description', label: 'Descripción', type: 'textarea', wide: true },
          { key: 'order', label: 'Orden', type: 'number', hint: 'Menor número aparece primero.' },
          { key: 'active', label: 'Estado', type: 'checkbox', hint: 'Visible en el carrusel' },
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
