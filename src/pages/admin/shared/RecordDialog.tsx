import { useState } from 'react';
import { motion } from 'framer-motion';
import ImageUploadButton from '../../../components/admin/ImageUploadButton';
import { SERVICE_ICON_OPTIONS, DEFAULT_SERVICE_ICON, getServiceIcon } from '../../../utils/serviceIcons';
import { ChevronDown, Loader2, Check, X } from 'lucide-react';

// Formulario reutilizable de alta y edición para las secciones simples del
// panel (carrusel, servicios y atractivos). Cada sección declara sus campos y
// comparte el mismo diálogo, para que «Nuevo» y «Editar» se comporten igual.
export type RecordValues = Record<string, string | boolean>;

export type RecordField = {
  key: string;
  label: string;
  type?: 'text' | 'textarea' | 'number' | 'select' | 'icon' | 'image' | 'checkbox';
  placeholder?: string;
  hint?: string;
  options?: string[];
  wide?: boolean;
  /** En un select, deja escribir un valor que no está en la lista. */
  allowCustom?: boolean;
};

export function toNumber(value: string | boolean | undefined, fallback = 0) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function toText(value: string | boolean | undefined) {
  return String(value ?? '').trim();
}

/** Selector de iconos con la vista previa a la izquierda de cada opción. */
function IconSelect({ value, onChange }: { value: string; onChange: (icon: string) => void }) {
  const [open, setOpen] = useState(false);
  const Current = getServiceIcon(value);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-label text-gray-900 transition-colors hover:border-gray-400"
      >
        <Current className="h-4 w-4 shrink-0 text-gray-600" />
        <span className="flex-1 truncate text-left">{value}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-gray-400" />
      </button>

      {open ? (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-gray-300 bg-white py-1 shadow-lg">
            {SERVICE_ICON_OPTIONS.map((option) => {
              const Icon = getServiceIcon(option);
              const selected = option === value;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => {
                    onChange(option);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-label ${
                    selected ? 'bg-gray-100 font-medium text-gray-900' : 'text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0 text-gray-500" />
                  <span className="flex-1 truncate">{option}</span>
                  {selected ? <Check className="h-3.5 w-3.5 shrink-0" /> : null}
                </button>
              );
            })}
          </div>
        </>
      ) : null}
    </div>
  );
}

export function RecordDialog({
  open,
  title,
  description,
  fields,
  values,
  onChange,
  onSubmit,
  onClose,
  busy,
  error,
  submitLabel,
  imageFolder,
  children,
}: {
  open: boolean;
  title: string;
  description: string;
  fields: RecordField[];
  values: RecordValues;
  onChange: (key: string, value: string | boolean) => void;
  onSubmit: () => void;
  onClose: () => void;
  busy: boolean;
  error: string | null;
  submitLabel: string;
  imageFolder: string;
  children?: React.ReactNode;
}) {
  if (!open) return null;

  const controlClass =
    'w-full rounded-lg border border-gray-300 px-3 py-2 text-label text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900/10';

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-gray-900/40 p-4 sm:items-center">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-2xl rounded-2xl bg-white shadow-xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-gray-100 px-6 py-5">
          <div>
            <h3 className="font-serif text-subtitle text-gray-900">{title}</h3>
            <p className="mt-1 text-label text-gray-500">{description}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Cerrar"
            className="rounded-lg p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          className="space-y-4 px-6 py-5"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {fields.map((field) => {
              const value = values[field.key];
              return (
                <div key={field.key} className={field.wide ? 'sm:col-span-2' : ''}>
                  <span className="mb-1 block text-label font-medium text-gray-700">{field.label}</span>
                  {field.type === 'textarea' ? (
                    <textarea
                      rows={3}
                      value={String(value ?? '')}
                      placeholder={field.placeholder}
                      onChange={(event) => onChange(field.key, event.target.value)}
                      className={`${controlClass} resize-none`}
                    />
                  ) : field.type === 'icon' ? (
                    <IconSelect
                      value={String(value ?? '') || DEFAULT_SERVICE_ICON}
                      onChange={(icon) => onChange(field.key, icon)}
                    />
                  ) : field.type === 'select' ? (
                    <div className="space-y-2">
                      <select
                        value={
                          field.allowCustom && !(field.options || []).includes(String(value ?? ''))
                            ? '__new__'
                            : String(value ?? '')
                        }
                        onChange={(event) =>
                          onChange(field.key, event.target.value === '__new__' ? '' : event.target.value)
                        }
                        className={controlClass}
                      >
                        {(field.options || []).map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                        {field.allowCustom ? <option value="__new__">Otro grupo…</option> : null}
                      </select>
                      {field.allowCustom &&
                      !(field.options || []).includes(String(value ?? '')) ? (
                        <input
                          type="text"
                          value={String(value ?? '')}
                          placeholder={field.placeholder || 'Nombre del grupo'}
                          onChange={(event) => onChange(field.key, event.target.value)}
                          className={controlClass}
                          autoFocus
                        />
                      ) : null}
                    </div>
                  ) : field.type === 'image' ? (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="url"
                          value={String(value ?? '')}
                          placeholder={field.placeholder || 'https://…'}
                          onChange={(event) => onChange(field.key, event.target.value)}
                          className={`${controlClass} flex-1`}
                        />
                        <ImageUploadButton
                          folder={imageFolder}
                          label="Subir"
                          successMessage=""
                          disabled={busy}
                          onUploaded={(url) => onChange(field.key, url)}
                        />
                      </div>
                      {String(value ?? '') ? (
                        <img
                          src={String(value)}
                          alt=""
                          className="h-20 w-32 rounded-lg border border-gray-200 object-cover"
                        />
                      ) : null}
                    </div>
                  ) : field.type === 'checkbox' ? (
                    <label className="flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-label text-gray-700">
                      <input
                        type="checkbox"
                        checked={Boolean(value)}
                        onChange={(event) => onChange(field.key, event.target.checked)}
                        className="h-4 w-4 rounded border-gray-300"
                      />
                      {field.hint || 'Visible en el sitio'}
                    </label>
                  ) : (
                    <input
                      type={field.type === 'number' ? 'number' : 'text'}
                      value={String(value ?? '')}
                      placeholder={field.placeholder}
                      onChange={(event) => onChange(field.key, event.target.value)}
                      className={controlClass}
                    />
                  )}
                  {field.hint && field.type !== 'checkbox' ? (
                    <span className="mt-1 block text-label text-gray-400">{field.hint}</span>
                  ) : null}
                </div>
              );
            })}
          </div>

          {children ? <div className="border-t border-gray-100 pt-4">{children}</div> : null}

          {error ? (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-label text-red-700">{error}</p>
          ) : null}

          <div className="flex justify-end gap-2 border-t border-gray-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="rounded-lg px-4 py-2 text-label font-medium text-gray-600 hover:bg-gray-100 disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-lg bg-gray-900 px-4 py-2 text-label font-medium text-white transition-colors hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              {submitLabel}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
