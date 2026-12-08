import { motion } from 'framer-motion';
import { Plus, Loader2, AlertCircle } from 'lucide-react';
import { menuItems } from './menuItems';
import { useSectionPermissions } from '../../../hooks/usePermissions';

// Generic section component for data tables
export function DataSection({ 
  title, 
  isLoading, 
  error, 
  data, 
  columns,
  emptyMessage,
  onAdd,
  addLabel,
  rowActions,
  emptyHint,
  actionsAlign = 'right',
  onRowClick,
  hideActions = false,
}: {
  title: string;
  isLoading: boolean;
  error: Error | null;
  data: unknown[];
  columns: { key: string; label: string; render?: (item: unknown) => React.ReactNode }[];
  emptyMessage: string;
  onAdd?: () => void;
  addLabel?: string;
  rowActions?: (item: any) => React.ReactNode;
  emptyHint?: string;
  /** La columna Acciones se puede centrar cuando hay más de un botón. */
  actionsAlign?: 'center' | 'right';
  /** Hace clicable cada fila (por ejemplo, para abrir un detalle). */
  onRowClick?: (item: any) => void;
  /** Quita la columna Acciones: las acciones viven en el detalle. */
  hideActions?: boolean;
}) {
  // Sin «Crear» no hay botón de alta; sin «Editar» ni «Eliminar», no hay acciones por fila.
  const permissions = useSectionPermissions();
  if (!permissions.create) onAdd = undefined;
  if (!permissions.edit && !permissions.delete) rowActions = undefined;
  if (isLoading) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-white rounded-xl border border-gray-200 p-8"
      >
        <div className="flex items-center justify-center py-12">
          <Loader2 className="animate-spin h-8 w-8 text-gray-400" />
          <span className="ml-3 text-gray-600">Cargando {title.toLowerCase()}...</span>
        </div>
      </motion.div>
    );
  }

  if (error) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-white rounded-xl border border-gray-200 p-8"
      >
        <div className="text-center py-12">
          <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-4" />
          <h3 className="text-body font-medium text-gray-900 mb-2">Error al cargar {title.toLowerCase()}</h3>
          <p className="text-gray-500 text-label">{error.message}</p>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6"
    >
      {onAdd && (
        <div className="flex justify-end">
          <button 
            onClick={onAdd}
            className="px-4 py-2 bg-gray-900 text-white rounded-lg text-label font-medium hover:bg-gray-800 transition-colors flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            {addLabel || 'Nuevo'}
          </button>
        </div>
      )}

      {data && data.length > 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-100">
                  {columns.map((col) => (
                    <th key={col.key} className="text-left px-6 py-4 text-label font-medium text-gray-500">
                      {col.label}
                    </th>
                  ))}
                  {!hideActions && (
                    <th
                      className={`px-6 py-4 text-label font-medium text-gray-500 ${
                        actionsAlign === 'center' ? 'text-center' : 'text-right'
                      }`}
                    >
                      Acciones
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {data.map((item: any, index: number) => (
                  <tr
                    key={item.id || index}
                    className={`border-b border-gray-50 hover:bg-gray-50 transition-colors ${onRowClick ? 'cursor-pointer' : ''}`}
                    {...(onRowClick
                      ? {
                          tabIndex: 0,
                          onClick: () => onRowClick(item),
                          onKeyDown: (event: React.KeyboardEvent) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              onRowClick(item);
                            }
                          },
                        }
                      : {})}
                  >
                    {columns.map((col) => (
                      <td key={col.key} className="px-6 py-4 text-label text-gray-900">
                        {col.render ? col.render(item) : item[col.key]}
                      </td>
                    ))}
                    {!hideActions && (
                    <td className={`px-6 py-4 ${actionsAlign === 'center' ? 'text-center' : 'text-right'}`}>
                      {rowActions ? (
                        <div
                          className={`flex items-center gap-2 ${
                            actionsAlign === 'center' ? 'justify-center' : 'justify-end'
                          }`}
                        >
                          {rowActions(item)}
                        </div>
                      ) : (
                        <span className="text-label text-gray-300">—</span>
                      )}
                    </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
          <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={menuItems.find(i => i.label.toLowerCase() === title.toLowerCase())?.icon || ''} />
            </svg>
          </div>
          <h3 className="text-body font-medium text-gray-900 mb-2">{emptyMessage}</h3>
          <p className="text-gray-500 text-label mb-6">{emptyHint || 'Aún no hay registros en el sistema.'}</p>
          {onAdd && (
            <button 
              onClick={onAdd}
              className="px-6 py-3 bg-gray-900 text-white font-semibold text-label rounded-lg hover:bg-gray-800 transition-colors"
            >
              {addLabel || `Crear ${title.toLowerCase()}`}
            </button>
          )}
        </div>
      )}
    </motion.div>
  );
}
