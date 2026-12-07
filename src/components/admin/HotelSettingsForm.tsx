import { useEffect, useState } from 'react';
import { Loader2, Save, Trash2, Upload } from 'lucide-react';
import toast from 'react-hot-toast';
import { deleteMedia, storagePathFromUrl, uploadCloudinaryImage } from '../../api/client';
import { useHotels, useUpdateHotel } from '../../hooks/useQueries';
import type { Hotel } from '../../types';

type FieldKey = 'name' | 'whatsapp' | 'email' | 'address' | 'facebook' | 'instagram' | 'tiktok';
type Values = Record<FieldKey | 'logo_url', string>;

const FIELDS: { key: FieldKey; label: string; type: string; placeholder: string; hint?: string }[] = [
  { key: 'name', label: 'Nombre del hotel', type: 'text', placeholder: 'Nombre del hotel' },
  {
    key: 'whatsapp',
    label: 'WhatsApp',
    type: 'tel',
    placeholder: '59162665925, 59165045178',
    hint: 'Uno o varios números separados por coma, cada uno con código de país, sin + ni guiones. Ej: 59162665925, 59165045178. Cada reserva o consulta por promoción se envía a uno de ellos, repartidas al azar; en Contacto y en el pie de página se muestran todos.',
  },
  { key: 'email', label: 'Correo', type: 'email', placeholder: 'info@hotel.com' },
  { key: 'address', label: 'Dirección', type: 'textarea', placeholder: 'Dirección completa' },
  { key: 'facebook', label: 'Facebook', type: 'url', placeholder: 'https://facebook.com/...' },
  { key: 'instagram', label: 'Instagram', type: 'url', placeholder: 'https://instagram.com/...' },
  { key: 'tiktok', label: 'TikTok', type: 'url', placeholder: 'https://tiktok.com/@...' },
];

const EMPTY: Values = { name: '', whatsapp: '', email: '', address: '', facebook: '', instagram: '', tiktok: '', logo_url: '' };

function fromHotel(hotel: Hotel): Values {
  return {
    name: hotel.name || '',
    whatsapp: hotel.whatsapp || '',
    email: hotel.email || '',
    address: hotel.address || '',
    facebook: hotel.facebook || '',
    instagram: hotel.instagram || '',
    tiktok: hotel.tiktok || '',
    logo_url: hotel.logo_url || '',
  };
}

/**
 * Datos generales del hotel: logo, nombre, contacto y redes. Se guardan en la
 * tabla `hoteles` y, al refrescarse la consulta `hotels`, llegan al navbar, el
 * footer, Contacto, Reservas (WhatsApp), la barra de disponibilidad y
 * Promociones. Lo usan la página Administración › Sistema y el panel flotante.
 */
export default function HotelSettingsForm({ variant = 'page' }: { variant?: 'page' | 'panel' }) {
  const { data: hotels } = useHotels();
  const hotel = (Array.isArray(hotels) ? hotels[0] : undefined) as Hotel | undefined;
  const hotelId = hotel?.id || '';
  const updateHotel = useUpdateHotel();
  const [values, setValues] = useState<Values>(EMPTY);
  const [logoBusy, setLogoBusy] = useState(false);

  useEffect(() => {
    if (hotel) setValues(fromHotel(hotel));
  }, [hotel]);

  const set = (key: FieldKey, value: string) =>
    setValues((prev) => ({
      ...prev,
      // WhatsApp: solo dígitos y comas (uno o varios números).
      [key]: key === 'whatsapp' ? value.replace(/[^0-9,\s]/g, '') : value,
    }));

  const handleSave = async () => {
    if (!hotelId) return;
    // Cada número, solo con dígitos; se guardan separados por «, ».
    const parts = values.whatsapp.split(',').map((part) => part.replace(/[^0-9]/g, '')).filter(Boolean);
    if (parts.length === 0 || parts.some((part) => part.length < 8 || part.length > 15)) {
      toast.error('Cada WhatsApp debe llevar el código de país, sin + ni espacios. Ej: 59162665925, 59165045178');
      return;
    }
    const whatsapp = [...new Set(parts)].join(', ');
    if (!values.name.trim()) {
      toast.error('El nombre del hotel no puede quedar vacío');
      return;
    }
    try {
      await updateHotel.mutateAsync({
        id: hotelId,
        data: {
          name: values.name.trim(),
          whatsapp,
          email: values.email.trim(),
          address: values.address.trim(),
          facebook: values.facebook.trim(),
          instagram: values.instagram.trim(),
          tiktok: values.tiktok.trim(),
        },
      });
      toast.success('Datos del hotel actualizados');
    } catch {
      toast.error('No se pudieron guardar los datos del hotel');
    }
  };

  const handleLogoUpload = async (file: File | undefined) => {
    if (!file || !hotelId) return;
    setLogoBusy(true);
    const { upload, error } = await uploadCloudinaryImage(file, 'relaxweb/branding');
    if (error || !upload) {
      toast.error(error || 'No se pudo subir el logo');
      setLogoBusy(false);
      return;
    }
    try {
      await updateHotel.mutateAsync({ id: hotelId, data: { logo_url: upload.url } });
      setValues((prev) => ({ ...prev, logo_url: upload.url }));
      toast.success('Logo actualizado');
    } catch {
      toast.error('No se pudo guardar el logo');
    }
    setLogoBusy(false);
  };

  const handleLogoRemove = async () => {
    if (!hotelId) return;
    const previous = values.logo_url;
    setLogoBusy(true);
    try {
      await updateHotel.mutateAsync({ id: hotelId, data: { logo_url: null } });
      setValues((prev) => ({ ...prev, logo_url: '' }));
      const path = previous ? storagePathFromUrl(previous) : null;
      if (path) await deleteMedia(path);
      toast.success('Logo eliminado');
    } catch {
      toast.error('No se pudo quitar el logo');
    }
    setLogoBusy(false);
  };

  const inputClass =
    'w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-gray-900/10 focus:border-gray-900';
  const isPage = variant === 'page';

  const logo = (
    <div className={`rounded-xl border border-gray-200 bg-gray-50 ${isPage ? 'p-4' : 'p-3'}`}>
      <p className="mb-2 text-label font-medium text-gray-700">Logo</p>
      <div className="flex items-center gap-3">
        <div className="flex h-16 w-32 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-200 bg-white">
          {values.logo_url ? (
            <img src={values.logo_url} alt="Vista previa del logo" className="max-h-14 w-auto max-w-[112px] object-contain" />
          ) : (
            <span className="px-2 text-center text-label text-gray-400">Sin logo</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label
            className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-label font-medium text-white ${
              logoBusy ? 'bg-gray-400' : 'bg-gray-900 hover:bg-gray-800'
            }`}
          >
            {logoBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            {values.logo_url ? 'Cambiar' : 'Subir logo'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml,image/avif"
              className="sr-only"
              disabled={logoBusy || !hotelId}
              onChange={(event) => {
                void handleLogoUpload(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
          </label>
          {values.logo_url ? (
            <button
              type="button"
              onClick={() => void handleLogoRemove()}
              disabled={logoBusy}
              className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-label font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Quitar
            </button>
          ) : null}
        </div>
      </div>
      <p className="mt-2 text-label text-gray-500">
        Se guarda al subirlo y se muestra en el menú de la web y en el pie de página. Usa PNG o WebP con fondo transparente.
      </p>
    </div>
  );

  const fields = FIELDS.map(({ key, label, type, placeholder, hint }) => {
    const id = `hotel-${variant}-${key}`;
    return (
      <div key={key} className={isPage && (key === 'address' || key === 'name') ? 'sm:col-span-2' : ''}>
        <label htmlFor={id} className="block text-label font-medium text-gray-700 mb-2">
          {label}
        </label>
        {type === 'textarea' ? (
          <textarea
            id={id}
            rows={2}
            value={values[key]}
            onChange={(e) => set(key, e.target.value)}
            className={`${inputClass} resize-none`}
            placeholder={placeholder}
          />
        ) : (
          <input
            id={id}
            type={type}
            value={values[key]}
            onChange={(e) => set(key, e.target.value)}
            className={inputClass}
            placeholder={placeholder}
          />
        )}
        {hint ? <p className="mt-1 text-label text-gray-500">{hint}</p> : null}
      </div>
    );
  });

  const saveButton = (
    <button
      type="button"
      onClick={() => void handleSave()}
      disabled={!hotelId || updateHotel.isPending || logoBusy}
      className={
        isPage
          ? 'inline-flex items-center gap-2 px-4 py-2 bg-gray-900 text-white text-label font-medium rounded-lg hover:bg-gray-800 transition-colors disabled:opacity-50'
          : 'w-full mt-8 py-3 bg-gray-900 text-white font-semibold text-label tracking-wider uppercase rounded-lg hover:bg-gray-800 transition-colors disabled:opacity-50 flex items-center justify-center gap-2'
      }
    >
      {updateHotel.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : isPage ? <Save className="w-4 h-4" /> : null}
      {isPage ? 'Guardar cambios' : 'Guardar Cambios'}
    </button>
  );

  if (!isPage) {
    return (
      <div className="space-y-5">
        {logo}
        {fields}
        {saveButton}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <h3 className="text-subtitle font-serif text-gray-900 mb-1">Identidad</h3>
        <p className="text-label text-gray-500 mb-4">El logo aparece en el menú de la web y en el pie de página. El nombre se usa en el panel, la pestaña del navegador y los textos.</p>
        {logo}
      </div>
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <h3 className="text-subtitle font-serif text-gray-900 mb-1">Datos de contacto y redes</h3>
        <p className="text-label text-gray-500 mb-4">
          Se muestran en Contacto y en el pie de página. El WhatsApp recibe las reservas y consultas.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">{fields}</div>
        <div className="mt-6">{saveButton}</div>
      </div>
    </div>
  );
}
