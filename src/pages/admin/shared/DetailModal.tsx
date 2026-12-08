import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

/** Mismo ancho y alto para todos los detalles del panel; lo que sobra se desplaza dentro. */
const SIZE = 'h-[min(88vh,36rem)] w-[min(92vw,44rem)]';

/**
 * Detalle de una fila del panel (Comentarios, Reservas…). Encabezado, cuerpo en
 * paneles con desplazamiento propio y pie con las acciones.
 */
export default function DetailModal({
  open,
  title,
  subtitle,
  badge,
  footer,
  suspendEscape = false,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  /** Etiqueta de estado junto al título. */
  badge?: ReactNode;
  /** Botones de acción, alineados a la derecha. */
  footer?: ReactNode;
  /** Mientras hay una confirmación encima, Escape es de ella y no cierra este detalle. */
  suspendEscape?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !suspendEscape) onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, suspendEscape, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-gray-900/50 p-4 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`${SIZE} flex flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl`}
      >
        <header className="flex items-start justify-between gap-4 border-b border-gray-100 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h3 className="truncate text-subtitle font-serif text-gray-900">{title}</h3>
              {badge}
            </div>
            {subtitle ? <p className="mt-0.5 text-label text-gray-500">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="-mr-2 shrink-0 rounded-lg p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">{children}</div>

        {footer ? (
          <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-gray-100 px-6 py-4">
            {footer}
          </footer>
        ) : null}
      </div>
    </div>,
    document.body
  );
}

/** Panel con título; agrupa datos relacionados dentro del detalle. */
export function Panel({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-gray-100 bg-gray-50 p-4 ${className}`}>
      <h4 className="mb-3 text-label font-medium uppercase tracking-wider text-gray-500">{title}</h4>
      {children}
    </section>
  );
}

/** Dato con su etiqueta dentro de un panel. */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-label text-gray-500">{label}</p>
      <div className="break-words text-body text-gray-900">{children}</div>
    </div>
  );
}

/** Botones del pie del detalle, con el mismo estilo en todas las secciones. */
export const modalButton = {
  neutral:
    'inline-flex items-center gap-2 rounded-lg bg-gray-100 px-4 py-2 text-label font-medium text-gray-700 transition-colors hover:bg-gray-200 disabled:opacity-50',
  primary:
    'inline-flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-label font-medium text-white transition-colors hover:bg-green-700 disabled:opacity-50',
  danger:
    'inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-label font-medium text-white transition-colors hover:bg-red-700 disabled:opacity-50',
  dangerSoft:
    'inline-flex items-center gap-2 rounded-lg border border-red-200 px-4 py-2 text-label font-medium text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50',
};
