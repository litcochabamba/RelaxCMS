import { useCallback, useEffect, useState } from 'react';
import { Check, Cloud, FolderOpen, Loader2, RefreshCw } from 'lucide-react';
import { listCloudinaryImages, type CloudinaryImage } from '../../api/client';
import { useFolderMedia } from '../../hooks/useHeroMedia';
import ImageUploadButton from './ImageUploadButton';

const CLOUD_FOLDER = 'relaxweb/headers';

type Tab = 'site' | 'cloud';

interface HeaderImagePickerProps {
  value?: string;
  onChange: (url: string) => void;
  /** Imagen que se muestra cuando no hay ninguna elegida. */
  fallbackUrl: string;
}

/**
 * Galería para elegir la imagen de la cabecera de una página: las del sitio
 * (public/header) o las subidas a Cloudinary (relaxweb/headers). También se
 * puede subir una nueva o pegar una URL.
 */
export default function HeaderImagePicker({ value, onChange, fallbackUrl }: HeaderImagePickerProps) {
  const [tab, setTab] = useState<Tab>(value && /^https?:\/\//.test(value) ? 'cloud' : 'site');
  const { items: siteItems, isLoading: siteLoading } = useFolderMedia('header');

  const [cloudItems, setCloudItems] = useState<CloudinaryImage[]>([]);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudLoaded, setCloudLoaded] = useState(false);

  const loadCloud = useCallback(async () => {
    setCloudLoading(true);
    const { images, error } = await listCloudinaryImages(CLOUD_FOLDER);
    setCloudItems(images);
    setCloudError(error);
    setCloudLoading(false);
    setCloudLoaded(true);
  }, []);

  useEffect(() => {
    if (tab === 'cloud' && !cloudLoaded) void loadCloud();
  }, [tab, cloudLoaded, loadCloud]);

  const grid = (items: Array<{ url: string; name: string }>) => (
    <div className="grid grid-cols-2 gap-2">
      {items.map((item) => {
        const selected = value === item.url;
        return (
          <button
            key={item.url}
            type="button"
            onClick={() => onChange(selected ? '' : item.url)}
            aria-pressed={selected}
            title={selected ? `${item.name} (clic para quitar)` : item.name}
            className={`relative overflow-hidden rounded-lg border-2 transition-colors ${
              selected ? 'border-gray-900 ring-2 ring-gray-900/10' : 'border-transparent hover:border-gray-300'
            }`}
          >
            <img src={item.url} alt={item.name} loading="lazy" className="aspect-[3/1] w-full bg-gray-100 object-cover" />
            {selected && (
              <span className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-gray-900 text-white">
                <Check className="h-3.5 w-3.5" />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );

  const loading = (text: string) => (
    <div className="flex items-center gap-2 py-3 text-label text-gray-500">
      <Loader2 className="h-4 w-4 animate-spin" />
      {text}
    </div>
  );

  return (
    <div className="space-y-3">
      <p className="block text-label font-medium text-gray-700">Imagen de la cabecera</p>
      <img src={value || fallbackUrl} alt="" className="h-20 w-full rounded-lg object-cover" />

      <div className="flex gap-1 rounded-lg bg-gray-100 p-1" role="tablist" aria-label="Origen de la imagen">
        {([
          ['site', 'En el sitio', FolderOpen],
          ['cloud', 'En la nube', Cloud],
        ] as const).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-2 text-label transition-colors ${
              tab === id ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-900'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {tab === 'site' &&
        (siteLoading
          ? loading('Buscando imágenes en public/header...')
          : siteItems.length === 0
            ? <p className="text-label text-gray-400">No hay imágenes en public/header.</p>
            : grid(siteItems))}

      {tab === 'cloud' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <ImageUploadButton
              folder={CLOUD_FOLDER}
              accept="image/*"
              label="Subir imagen"
              successMessage="Imagen subida a Cloudinary"
              onUploaded={(url) => {
                onChange(url);
                setCloudItems((prev) => [{ url, name: 'Nueva', width: null, height: null }, ...prev.filter((item) => item.url !== url)]);
              }}
            />
            <button
              type="button"
              onClick={() => void loadCloud()}
              disabled={cloudLoading}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-label text-gray-500 hover:text-gray-900 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${cloudLoading ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
          </div>
          {cloudLoading && cloudItems.length === 0
            ? loading('Buscando imágenes en Cloudinary...')
            : cloudError
              ? <p className="text-label text-red-600">{cloudError}</p>
              : cloudItems.length === 0
                ? <p className="text-label text-gray-400">Todavía no hay imágenes en la nube. Sube la primera.</p>
                : grid(cloudItems)}
        </div>
      )}

      <div>
        <label className="mb-1 block text-label text-gray-500">O pega una URL</label>
        <input
          type="url"
          value={value || ''}
          onChange={(event) => onChange(event.target.value)}
          placeholder="https://..."
          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-label focus:outline-none focus:ring-2 focus:ring-gray-900/10"
        />
      </div>
      <p className="text-label text-gray-400">
        Si no eliges ninguna, se usa la imagen de ejemplo. Usa imágenes anchas y horizontales.
      </p>
    </div>
  );
}
