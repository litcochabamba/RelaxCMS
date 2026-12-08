import { useState } from 'react';
import { useSectionPermissions } from '../../../hooks/usePermissions';
import toast from 'react-hot-toast';
import ConfirmDialog from '../../../components/common/ConfirmDialog';
import { useHotels, useAllComments, useSetCommentStatus, useDeleteComment } from '../../../hooks/useQueries';
import { Star, Trash2, Check } from 'lucide-react';
import { DataSection } from '../shared/DataSection';

// Comments Section
export default function CommentsSection() {
  const perm = useSectionPermissions();
  const { data: hotels } = useHotels();
  const selectedHotelId = hotels?.[0]?.id;
  const { data: comments, isLoading, error } = useAllComments(selectedHotelId || '');
  const setStatus = useSetCommentStatus();
  const deleteComment = useDeleteComment();
  const [commentToDelete, setCommentToDelete] = useState<{ id: string; name: string } | null>(null);

  const confirmDeleteComment = async () => {
    if (!commentToDelete) return;
    try {
      await deleteComment.mutateAsync(commentToDelete.id);
      setCommentToDelete(null);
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
      columns={[
        { key: 'name', label: 'Autor' },
        { key: 'content', label: 'Comentario', render: (item: any) => (
          <span className="line-clamp-1">{item.content}</span>
        )},
        { key: 'rating', label: 'Rating', render: (item: any) => (
          item.rating ? (
            <div className="flex items-center">
              {Array.from({ length: 5 }).map((_, i) => (
                <Star key={i} className={`w-4 h-4 ${i < item.rating ? 'text-yellow-400 fill-current' : 'text-gray-300'}`} />
              ))}
            </div>
          ) : (
            <span className="text-label text-gray-400">Sin rating</span>
          )
        )},
        { key: 'status', label: 'Estado', render: (item: any) => {
          const styles: Record<string, string> = {
            approved: 'bg-green-100 text-green-800',
            pending: 'bg-yellow-100 text-yellow-800',
            rejected: 'bg-red-100 text-red-800',
          };
          const labels: Record<string, string> = {
            approved: 'Aprobado',
            pending: 'Pendiente',
            rejected: 'Rechazado',
          };
          return (
            <span className={`px-2 py-1 rounded-full text-label ${styles[item.status] || 'bg-gray-100 text-gray-800'}`}>
              {labels[item.status] || item.status || '—'}
            </span>
          );
        }},
      ]}
      emptyMessage="No hay comentarios registrados"
      rowActions={(item: any) => (
        <>
          {perm.edit && item.status !== 'approved' && (
            <button
              type="button"
              onClick={() => setStatus.mutate({ id: item.id, status: 'approved' })}
              disabled={setStatus.isPending}
              title="Aprobar comentario"
              className="p-2 text-gray-400 hover:text-green-600 hover:bg-green-50 rounded-lg transition-colors disabled:opacity-40"
            >
              <Check className="w-4 h-4" />
            </button>
          )}
          {perm.delete && <button
            type="button"
            onClick={() => setCommentToDelete({ id: item.id, name: item.name })}
            disabled={deleteComment.isPending}
            title="Eliminar comentario"
            className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-40"
          >
            <Trash2 className="w-4 h-4" />
          </button>}
        </>
      )}
      />
      <ConfirmDialog
        open={Boolean(commentToDelete)}
        title="Eliminar comentario"
        description={`¿Eliminar el comentario de ${commentToDelete?.name || 'este autor'}? Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar comentario"
        busy={deleteComment.isPending}
        onConfirm={() => void confirmDeleteComment()}
        onCancel={() => {
          if (!deleteComment.isPending) setCommentToDelete(null);
        }}
      />
    </>
  );
}
