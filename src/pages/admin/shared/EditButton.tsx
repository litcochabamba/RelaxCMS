import { Edit } from 'lucide-react';

export function EditButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title="Editar"
      className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-1.5 text-label font-medium text-gray-700 transition-colors hover:border-gray-400 hover:text-gray-900"
    >
      <Edit className="h-3.5 w-3.5" />
      Editar
    </button>
  );
}
