import { useState } from 'react';
import { useSectionPermissions } from '../../../hooks/usePermissions';
import toast from 'react-hot-toast';
import ConfirmDialog from '../../../components/common/ConfirmDialog';
import ImageUploadButton from '../../../components/admin/ImageUploadButton';
import {
  useHotels,
  useAdminPromotions,
  useCreatePromotion,
  useUpdatePromotion,
  useDeletePromotion,
} from '../../../hooks/useQueries';
import type { Promotion } from '../../../types';
import { Tag, Plus, Edit, Trash2, Loader2, AlertCircle, Check } from 'lucide-react';
import { formatReservationDate } from '../shared/format';

const PROMOTION_TYPES: Array<{ value: Promotion['type']; label: string }> = [
  { value: 'discount', label: 'Descuento' },
  { value: 'event', label: 'Evento' },
  { value: 'package', label: 'Paquete' },
  { value: 'seasonal', label: 'Temporada' },
];

const EMPTY_PROMOTION = {
  title: '',
  description: '',
  type: 'discount' as Promotion['type'],
  discount_percent: '',
  discount_amount: '',
  code: '',
  start_date: '',
  end_date: '',
  image_url: '',
  active: true,
};

// Promociones: CRUD real contra la tabla `promociones` (el panel las ve todas,
// la web solo las activas y vigentes).
export default function PromotionsSection() {
  const perm = useSectionPermissions();
  const { data: hotels } = useHotels();
  const selectedHotelId = hotels?.[0]?.id;
  const { data: promotions, isLoading, error } = useAdminPromotions(selectedHotelId || '');
  const createPromotion = useCreatePromotion();
  const updatePromotion = useUpdatePromotion();
  const deletePromotion = useDeletePromotion();

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...EMPTY_PROMOTION });
  const [formError, setFormError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [promotionToDelete, setPromotionToDelete] = useState<Promotion | null>(null);

  const openNew = () => {
    setEditingId(null);
    setForm({ ...EMPTY_PROMOTION });
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (promotion: Promotion) => {
    setEditingId(promotion.id);
    setForm({
      title: promotion.title,
      description: promotion.description || '',
      type: promotion.type || 'discount',
      discount_percent: promotion.discount_percent ? String(promotion.discount_percent) : '',
      discount_amount: promotion.discount_amount ? String(promotion.discount_amount) : '',
      code: promotion.code || '',
      start_date: promotion.start_date ? promotion.start_date.slice(0, 10) : '',
      end_date: promotion.end_date ? promotion.end_date.slice(0, 10) : '',
      image_url: promotion.image_url || '',
      active: promotion.active !== false,
    });
    setFormError(null);
    setFormOpen(true);
  };

  const handleSave = async () => {
    if (!selectedHotelId) return;
    if (!form.title.trim()) {
      setFormError('El título es obligatorio');
      return;
    }
    if (!form.start_date || !form.end_date) {
      setFormError('Indicá el inicio y el fin de la promoción');
      return;
    }
    if (form.end_date < form.start_date) {
      setFormError('La fecha de fin no puede ser anterior al inicio');
      return;
    }

    const percent = Number(form.discount_percent.replace(',', '.'));
    const amount = Number(form.discount_amount.replace(',', '.'));
    const payload: Record<string, unknown> = {
      title: form.title.trim(),
      description: form.description.trim() || null,
      type: form.type,
      discount_percent: Number.isFinite(percent) && percent > 0 ? percent : null,
      discount_amount: Number.isFinite(amount) && amount > 0 ? amount : null,
      code: form.code.trim() || null,
      start_date: form.start_date,
      end_date: form.end_date,
      image_url: form.image_url.trim() || null,
      active: form.active,
    };

    try {
      if (editingId) {
        await updatePromotion.mutateAsync({ id: editingId, data: payload });
        toast.success('Promoción actualizada');
      } else {
        await createPromotion.mutateAsync({ ...payload, hotel_id: selectedHotelId });
        toast.success('Promoción creada');
      }
      setFormOpen(false);
      setEditingId(null);
      setForm({ ...EMPTY_PROMOTION });
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : 'No se pudo guardar');
    }
  };

  const handleDelete = async () => {
    const promotion = promotionToDelete;
    if (!promotion) return;
    setDeletingId(promotion.id);
    try {
      await deletePromotion.mutateAsync(promotion.id);
      setPromotionToDelete(null);
      toast.success('Promoción eliminada');
    } catch (deleteError) {
      toast.error(deleteError instanceof Error ? deleteError.message : 'No se pudo eliminar');
    } finally {
      setDeletingId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center rounded-xl border border-gray-200 bg-white p-12 text-gray-500">
        <Loader2 className="mr-3 h-6 w-6 animate-spin" /> Cargando promociones...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-gray-200 bg-white p-10 text-center">
        <AlertCircle className="mx-auto mb-3 h-10 w-10 text-red-500" />
        <p className="text-gray-700">No se pudieron cargar las promociones</p>
        <p className="mt-1 text-label text-gray-500">{error.message}</p>
      </div>
    );
  }

  const list = promotions || [];

  return (
    <div className="space-y-6">
      <ConfirmDialog
        open={Boolean(promotionToDelete)}
        title="Eliminar promoción"
        description={`¿Eliminar la promoción “${promotionToDelete?.title || ''}”? Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar promoción"
        busy={Boolean(deletingId)}
        onConfirm={() => void handleDelete()}
        onCancel={() => {
          if (!deletingId) setPromotionToDelete(null);
        }}
      />
      <div className="flex items-center justify-end gap-3">
{perm.create && (
        <button
          type="button"
          onClick={openNew}
          className="flex items-center gap-2 rounded-lg bg-gray-900 px-4 py-2 text-label font-medium text-white transition-colors hover:bg-gray-800"
        >
          <Plus className="h-4 w-4" /> Nueva
        </button>
)}
      </div>

      {formOpen ? (
        <div className="space-y-4 rounded-xl border border-gray-200 bg-white p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-label font-medium text-gray-700">Título *</label>
              <input
                type="text"
                value={form.title}
                onChange={(event) => setForm({ ...form, title: event.target.value })}
                className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-label focus:border-gray-900 focus:outline-none"
                placeholder="Escapada de fin de semana"
              />
            </div>
            <div>
              <label className="mb-1 block text-label font-medium text-gray-700">Tipo</label>
              <select
                value={form.type}
                onChange={(event) =>
                  setForm({ ...form, type: event.target.value as Promotion['type'] })
                }
                className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-label focus:border-gray-900 focus:outline-none"
              >
                {PROMOTION_TYPES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-label font-medium text-gray-700">Código</label>
              <input
                type="text"
                value={form.code}
                onChange={(event) => setForm({ ...form, code: event.target.value })}
                className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-label focus:border-gray-900 focus:outline-none"
                placeholder="RELAX10"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-label font-medium text-gray-700">Descripción</label>
              <textarea
                rows={3}
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
                className="w-full resize-none rounded-lg border border-gray-300 px-4 py-2.5 text-label focus:border-gray-900 focus:outline-none"
                placeholder="Qué incluye la promoción"
              />
            </div>
            <div>
              <label className="mb-1 block text-label font-medium text-gray-700">Descuento (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                step={0.5}
                value={form.discount_percent}
                onChange={(event) => setForm({ ...form, discount_percent: event.target.value })}
                className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-label focus:border-gray-900 focus:outline-none"
                placeholder="15"
              />
            </div>
            <div>
              <label className="mb-1 block text-label font-medium text-gray-700">Monto fijo (Bs.)</label>
              <input
                type="number"
                min={0}
                step={1}
                value={form.discount_amount}
                onChange={(event) => setForm({ ...form, discount_amount: event.target.value })}
                className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-label focus:border-gray-900 focus:outline-none"
                placeholder="50"
              />
            </div>
            <div>
              <label className="mb-1 block text-label font-medium text-gray-700">Inicio *</label>
              <input
                type="date"
                value={form.start_date}
                onChange={(event) => setForm({ ...form, start_date: event.target.value })}
                className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-label focus:border-gray-900 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-label font-medium text-gray-700">Fin *</label>
              <input
                type="date"
                value={form.end_date}
                onChange={(event) => setForm({ ...form, end_date: event.target.value })}
                className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-label focus:border-gray-900 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-label font-medium text-gray-700">Imagen (URL)</label>
              <div className="flex flex-wrap items-center gap-2">
                <ImageUploadButton
                  label="Subir desde mi equipo"
                  folder="relaxweb/promociones"
                  successMessage=""
                  onUploaded={(url) => setForm({ ...form, image_url: url })}
                />
                <span className="text-label text-gray-400">o pegá una URL</span>
              </div>
              <input
                type="url"
                value={form.image_url}
                onChange={(event) => setForm({ ...form, image_url: event.target.value })}
                className="mt-2 w-full rounded-lg border border-gray-300 px-4 py-2.5 text-label focus:border-gray-900 focus:outline-none"
                placeholder="https://..."
              />
              {form.image_url ? (
                <img
                  src={form.image_url}
                  alt="Vista previa de la promoción"
                  className="mt-3 aspect-square w-32 rounded-lg border border-gray-300 object-cover"
                />
              ) : null}
            </div>
          </div>

          <label className="flex items-center gap-2 text-label text-gray-700">
            <input
              type="checkbox"
              checked={form.active}
              onChange={(event) => setForm({ ...form, active: event.target.checked })}
              className="h-4 w-4 rounded border-gray-300"
            />
            Visible en la web
          </label>

          {formError ? <p className="text-label text-red-600">{formError}</p> : null}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={createPromotion.isPending || updatePromotion.isPending}
              className="flex items-center gap-2 rounded-lg bg-gray-900 px-5 py-2.5 text-label font-medium text-white hover:bg-gray-800 disabled:opacity-50"
            >
              {createPromotion.isPending || updatePromotion.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" />
              )}
              Guardar
            </button>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg bg-gray-100 px-5 py-2.5 text-label font-medium text-gray-700 hover:bg-gray-200"
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : null}

      {list.length === 0 ? (
        <div className="rounded-xl border border-gray-200 bg-white p-12 text-center">
          <Tag className="mx-auto mb-3 h-10 w-10 text-gray-300" />
          <p className="text-body text-gray-900">No hay promociones registradas</p>
          <p className="mt-1 text-label text-gray-500">Creá la primera para que aparezca en /promociones.</p>
{perm.create && (
          <button
            type="button"
            onClick={() => openNew()}
            className="mt-5 rounded-lg bg-gray-900 px-6 py-3 text-label font-medium text-white hover:bg-gray-800"
          >
            Crear promoción
          </button>
)}
        </div>
      ) : (
        <div className="grid gap-3">
          {list.map((promotion) => (
            <div
              key={promotion.id}
              className="flex flex-wrap items-center gap-4 rounded-xl border border-gray-200 bg-white p-4"
            >
              <div className="h-16 w-24 shrink-0 overflow-hidden rounded-lg bg-gray-100">
                {promotion.image_url ? (
                  <img
                    src={promotion.image_url}
                    alt={promotion.title}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-gray-400">
                    <Tag className="h-5 w-5" />
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-gray-900">{promotion.title}</p>
                <p className="text-label text-gray-500">
                  {formatReservationDate(promotion.start_date)} →{' '}
                  {formatReservationDate(promotion.end_date)}
                  {promotion.discount_percent ? ` · ${promotion.discount_percent}%` : ''}
                  {promotion.discount_amount ? ` · Bs. ${promotion.discount_amount}` : ''}
                  {promotion.code ? ` · ${promotion.code}` : ''}
                </p>
              </div>
              <span
                className={`rounded-full px-2 py-1 text-label ${
                  promotion.active ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-600'
                }`}
              >
                {promotion.active ? 'Visible' : 'Oculta'}
              </span>
              <div className="flex items-center gap-1">
{perm.edit && (
                <button
                  type="button"
                  onClick={() => openEdit(promotion)}
                  className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
                  title="Editar"
                >
                  <Edit className="h-4 w-4" />
                </button>
)}
{perm.delete && (
                <button
                  type="button"
                  onClick={() => setPromotionToDelete(promotion)}
                  disabled={deletingId === promotion.id}
                  className="rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                  title="Eliminar"
                >
                  {deletingId === promotion.id ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4" />
                  )}
                </button>
)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
