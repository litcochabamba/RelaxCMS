import { useState } from 'react';
import { useSectionPermissions } from '../../../hooks/usePermissions';
import toast from 'react-hot-toast';
import ConfirmDialog from '../../../components/common/ConfirmDialog';
import { useHotels, useAllComments, useSetCommentStatus, useDeleteComment } from '../../../hooks/useQueries';
import { Star, Trash2, Check, Mail } from 'lucide-react';
import { DataSection } from '../shared/DataSection';
import DetailModal, { Field, Panel, modalButton } from '../shared/DetailModal';
import { formatDateTime } from '../shared/format';

const STATUS_STYLES: Record<string, string> = {
  approved: 'bg-green-100 text-green-800',
  pending: 'bg-yellow-100 text-yellow-800',
  rejected: 'bg-red-100 text-red-800',
};
const STATUS_LABELS: Record<string, string> = {
  approved: 'Aprobado',
  pending: 'Pendiente',
  rejected: 'Rechazado',
};

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`px-2 py-1 rounded-full text-label ${STATUS_STYLES[status] || 'bg-gray-100 text-gray-800'}`}>
      {STATUS_LABELS[status] || status || '—'}
    </span>
  );
}

function Stars({ rating }: { rating: number }) {
  return (
    <div className="flex items-center">
      {Array.from({ length: 5 }).map((_, i) => (
        <Star key={i} className={`w-4 h-4 ${i < rating ? 'text-yellow-400 fill-current' : 'text-gray-300'}`} />
      ))}
    </div>
  );
}

// Comments Section: la tabla es solo la lista; leer completo, aprobar o eliminar
// se hace desde el detalle de cada fila.
export default function CommentsSection() {
  const perm = useSectionPermissions();
  const { data: hotels } = useHotels();
  const selectedHotelId = hotels?.[0]?.id;
  const { data: comments, isLoading, error } = useAllComments(selectedHotelId || '');
  const setStatus = useSetCommentStatus();
  const deleteComment = useDeleteComment();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Se busca en la lista viva: si el estado cambia, el detalle lo refleja.
  const selected = ((comments || []) as any[]).find((item) => item.id === selectedId) || null;

  const close = () => {
    if (deleteComment.isPending) return;
    setConfirmDelete(false);
    setSelectedId(null);
  };

  const approve = async () => {
    if (!selected) return;
    try {
      await setStatus.mutateAsync({ id: selected.id, status: 'approved' });
      toast.success('Comentario aprobado');
    } catch {
      toast.error('No se pudo aprobar el comentario');
    }
  };

  const remove = async () => {
    if (!selected) return;
    try {
      await deleteComment.mutateAsync(selected.id);
      setConfirmDelete(false);
      setSelectedId(null);
      toast.success('Comentario eliminado');
    } catch {
      toast.error('No se pudo eliminar el comentario');
    }
  };

  return (
    <>
      <DataSection
        title="Comentarios"
        isLoading={isLoading}
        error={error}
        data={comments || []}
        hideActions
        onRowClick={(item: any) => setSelectedId(item.id)}
        columns={[
          { key: 'name', label: 'Autor' },
          { key: 'content', label: 'Comentario', render: (item: any) => (
            <span className="line-clamp-1">{item.content}</span>
          )},
          { key: 'rating', label: 'Rating', render: (item: any) => (
            item.rating ? <Stars rating={item.rating} /> : <span className="text-label text-gray-400">Sin rating</span>
          )},
          { key: 'status', label: 'Estado', render: (item: any) => <StatusBadge status={item.status} /> },
        ]}
        emptyMessage="No hay comentarios registrados"
      />

      <DetailModal
        open={Boolean(selected)}
        title={selected?.name || 'Comentario'}
        subtitle={selected ? `Enviado el ${formatDateTime(selected.created_at)}` : undefined}
        badge={selected ? <StatusBadge status={selected.status} /> : null}
        suspendEscape={confirmDelete}
        onClose={close}
        footer={
          <>
            {perm.delete && (
              <button type="button" className={modalButton.dangerSoft} onClick={() => setConfirmDelete(true)}>
                <Trash2 className="h-4 w-4" /> Eliminar
              </button>
            )}
            {perm.edit && selected && selected.status !== 'approved' && (
              <button type="button" className={modalButton.primary} onClick={() => void approve()} disabled={setStatus.isPending}>
                <Check className="h-4 w-4" /> Aprobar
              </button>
            )}
            <button type="button" className={modalButton.neutral} onClick={close}>
              Cerrar
            </button>
          </>
        }
      >
        {selected && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Panel title="Autor">
                <div className="space-y-3">
                  <Field label="Nombre">{selected.name}</Field>
                  <Field label="Correo">
                    {selected.email ? (
                      <a href={`mailto:${selected.email}`} className="inline-flex items-center gap-1.5 hover:underline">
                        <Mail className="h-3.5 w-3.5 shrink-0" /> {selected.email}
                      </a>
                    ) : (
                      '—'
                    )}
                  </Field>
                </div>
              </Panel>
              <Panel title="Valoración">
                <div className="space-y-3">
                  <Field label="Rating">
                    {selected.rating ? <Stars rating={selected.rating} /> : <span className="text-gray-400">Sin rating</span>}
                  </Field>
                  <Field label="Estado">
                    <StatusBadge status={selected.status} />
                  </Field>
                </div>
              </Panel>
            </div>
            <Panel title="Comentario">
              <p className="whitespace-pre-wrap break-words text-body leading-relaxed text-gray-900">{selected.content}</p>
            </Panel>
          </>
        )}
      </DetailModal>

      <ConfirmDialog
        open={confirmDelete}
        title="Eliminar comentario"
        description={`¿Eliminar el comentario de ${selected?.name || 'este autor'}? Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar comentario"
        busy={deleteComment.isPending}
        onConfirm={() => void remove()}
        onCancel={() => {
          if (!deleteComment.isPending) setConfirmDelete(false);
        }}
      />
    </>
  );
}
