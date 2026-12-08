import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { useIntersectionObserver } from '../../hooks/useUtils';
import { useHotels, useComments, useHotelConfig, useSubmitComment } from '../../hooks/useQueries';
import type { Comment } from '../../types';
import { useClientProfile } from '../../hooks/useClientProfile';
import toast from 'react-hot-toast';

/**
 * Reseñas de Inicio (diseño «Reseñas»): a la izquierda el formulario para
 * dejar un comentario; a la derecha cuatro tarjetas, dos por fila, que se
 * escriben solas. Con más de cuatro reseñas aprobadas, cada tanto una tarjeta
 * al azar se cambia por otra que no se está viendo.
 */

const SLOTS = 4;
const ROTATE_MS = 6000;
export const DEFAULT_COMMENTS_TITLE = 'Gracias por confiar en nosotros';

function getConfigValue(configs: Array<{ key: string; value: string }>, key: string, fallback: string): string {
  const item = configs.find((config) => config.key === key);
  return item?.value || fallback;
}

function monthYear(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('es-BO', { year: 'numeric', month: 'long' });
}

function Stars({ rating }: { rating: number }) {
  return (
    <span className="inline-flex gap-0.5" role="img" aria-label={`${rating} de 5 estrellas`}>
      {Array.from({ length: 5 }, (_, i) => (
        <svg
          key={i}
          width="16"
          height="16"
          viewBox="0 0 20 20"
          aria-hidden="true"
          style={{ fill: i < rating ? 'var(--brand-accent)' : 'rgb(var(--gray-200))' }}
        >
          <path d="M9.05 2.93c.3-.92 1.6-.92 1.9 0l1.07 3.29a1 1 0 0 0 .95.69h3.46c.97 0 1.37 1.24.59 1.81l-2.8 2.03a1 1 0 0 0-.36 1.12l1.07 3.29c.3.92-.76 1.69-1.54 1.12l-2.8-2.03a1 1 0 0 0-1.18 0l-2.8 2.03c-.78.57-1.84-.2-1.54-1.12l1.07-3.29a1 1 0 0 0-.36-1.12L2.98 8.72c-.78-.57-.38-1.81.59-1.81h3.46a1 1 0 0 0 .95-.69l1.07-3.29z" />
        </svg>
      ))}
    </span>
  );
}

export default function CommentsSection() {
  const reduce = useReducedMotion();
  const { ref, isVisible } = useIntersectionObserver();
  const { data: hotels } = useHotels();
  const hotelId = hotels?.[0]?.id || '';
  const { data: commentsData = [] } = useComments(hotelId);
  const { data: configsData = [] } = useHotelConfig(hotelId);
  const configs = (Array.isArray(configsData) ? configsData : []) as Array<{ key: string; value: string }>;
  const comments = (Array.isArray(commentsData) ? commentsData : []) as Comment[];
  const submitComment = useSubmitComment();
  const [form, setForm] = useState({ name: '', email: '', content: '' });
  const [submitted, setSubmitted] = useState(false);

  // Cliente con sesión: nombre y correo de su cuenta, solo en campos vacíos.
  const profile = useClientProfile();
  const withProfile = (base: { name: string; email: string; content: string }) =>
    profile ? { ...base, name: base.name || profile.name, email: base.email || profile.email } : base;
  useEffect(() => {
    if (profile) setForm((current) => withProfile(current));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  // Qué reseña va en cada tarjeta y cuántas letras lleva escritas.
  const [shown, setShown] = useState<number[]>([]);
  const [typed, setTyped] = useState<number[]>([]);
  const [hover, setHover] = useState(false);
  const shownRef = useRef<number[]>([]);
  shownRef.current = shown;

  const total = comments.length;
  const signature = comments.map((comment) => comment.id).join(',');

  // Al cargar (o si cambian las reseñas): las primeras cuatro, sin escribir aún.
  useEffect(() => {
    const first = Array.from({ length: Math.min(SLOTS, total) }, (_, i) => i);
    setShown(first);
    setTyped(first.map(() => 0));
  }, [signature, total]);

  // Escritura: todas las tarjetas con texto pendiente avanzan a la vez.
  const pending = shown.some((index, slot) => (typed[slot] ?? 0) < (comments[index]?.content.length ?? 0));
  useEffect(() => {
    if (!isVisible || !pending) return;
    if (reduce) {
      setTyped(shown.map((index) => comments[index]?.content.length ?? 0));
      return;
    }
    const timer = window.setTimeout(() => {
      setTyped((current) =>
        shownRef.current.map((index, slot) => Math.min((current[slot] ?? 0) + 1, comments[index]?.content.length ?? 0))
      );
    }, 28 + Math.random() * 30);
    return () => window.clearTimeout(timer);
  }, [isVisible, pending, typed, shown, comments, reduce]);

  // Renovación: con más de cuatro reseñas, una tarjeta al azar cambia por otra
  // que no se está viendo. Se detiene con el mouse encima.
  useEffect(() => {
    if (!isVisible || hover || total <= SLOTS) return;
    const timer = window.setInterval(() => {
      const current = shownRef.current;
      const hidden = comments.map((_, index) => index).filter((index) => !current.includes(index));
      if (hidden.length === 0) return;
      const slot = Math.floor(Math.random() * SLOTS);
      const next = hidden[Math.floor(Math.random() * hidden.length)];
      setShown((value) => value.map((index, k) => (k === slot ? next : index)));
      setTyped((value) => value.map((count, k) => (k === slot ? 0 : count)));
    }, ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [isVisible, hover, total, comments]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!hotelId) return;
    try {
      await submitComment.mutateAsync({ hotel_id: hotelId, ...form });
      toast.success('Comentario enviado. Será revisado antes de publicarse.');
      setForm(withProfile({ name: '', email: '', content: '' }));
      setSubmitted(true);
    } catch {
      toast.error('Error al enviar el comentario');
    }
  };

  const fieldClass =
    'w-full px-4 py-3 bg-white border border-gray-200 rounded-lg text-body text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900/10 focus:border-gray-900 transition-all';

  return (
    <section className="py-12 lg:py-16 bg-white">
      <div className="container-wide grid grid-cols-1 gap-y-10 lg:grid-cols-[438px_minmax(0,1fr)] lg:gap-x-16" ref={ref}>
        <h2 className="text-title font-serif text-gray-900 lg:col-span-2">
          {getConfigValue(configs, 'comments_title', DEFAULT_COMMENTS_TITLE)}
        </h2>

        {/* Deja tu comentario: mismo alto que las tarjetas */}
        <div className="order-2 lg:order-none flex flex-col justify-between gap-4 rounded-2xl border border-gray-100 bg-gray-50 px-6 py-8 sm:px-10">
          <h3 className="text-subtitle font-serif text-gray-900 text-center">Deja tu comentario</h3>
          {submitted ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-4 py-8 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-green-100">
                <svg className="h-8 w-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
              </div>
              <p className="text-body text-gray-600">¡Gracias! Tu comentario será revisado antes de publicarse.</p>
              <button type="button" onClick={() => setSubmitted(false)} className="text-label text-gray-900 underline">
                Enviar otro comentario
              </button>
            </div>
          ) : (
            <form id="deja-tu-comentario" onSubmit={handleSubmit} className="flex flex-1 flex-col justify-between gap-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="comentario-nombre" className="mb-2 block text-label text-gray-700">Nombre *</label>
                  <input id="comentario-nombre" type="text" required value={form.name}
                    onChange={(event) => setForm({ ...form, name: event.target.value })}
                    className={fieldClass} placeholder="Tu nombre" />
                </div>
                <div>
                  <label htmlFor="comentario-correo" className="mb-2 block text-label text-gray-700">Correo *</label>
                  <input id="comentario-correo" type="email" required value={form.email}
                    onChange={(event) => setForm({ ...form, email: event.target.value })}
                    className={fieldClass} placeholder="tu@correo.com" />
                </div>
              </div>
              <div>
                <label htmlFor="comentario-texto" className="mb-2 block text-label text-gray-700">Comentario *</label>
                <textarea id="comentario-texto" rows={5} required value={form.content}
                  onChange={(event) => setForm({ ...form, content: event.target.value })}
                  className={`${fieldClass} resize-none`} placeholder="Comparte tu experiencia..." />
              </div>
              <button type="submit" disabled={submitComment.isPending}
                className="w-full rounded-lg bg-gray-900 py-4 text-label uppercase tracking-wider text-white transition-all duration-300 hover:bg-gray-800 disabled:opacity-60">
                Enviar comentario
              </button>
              <p className="text-center text-label text-gray-500">Se publica cuando recepción lo revisa.</p>
            </form>
          )}
        </div>

        {/* Reseñas: dos por fila; se escriben solas */}
        <div
          className="order-1 lg:order-none grid grid-cols-1 gap-5 sm:grid-cols-2"
          aria-live="polite"
          onMouseEnter={() => setHover(true)}
          onMouseLeave={() => setHover(false)}
        >
          {Array.from({ length: SLOTS }, (_, slot) => {
            const comment = comments[shown[slot]];
            if (!comment) {
              return (
                <a
                  key={`invitacion-${slot}`}
                  href="#deja-tu-comentario"
                  className="flex min-h-[250px] flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-gray-300 p-7 text-center text-gray-900"
                >
                  <span className="text-subtitle font-serif">Tu reseña puede ir aquí</span>
                  <span className="text-label text-gray-500">Cuéntanos cómo fue tu estadía en el formulario.</span>
                </a>
              );
            }
            const count = typed[slot] ?? 0;
            const done = count >= comment.content.length;
            const rating = Math.round(Number(comment.rating));
            return (
              <article key={slot} className="flex min-h-[250px] flex-col gap-3.5 rounded-2xl border border-gray-100 bg-gray-50 p-7">
                {rating >= 1 && rating <= 5 ? <Stars rating={rating} /> : null}
                <p className="flex-1 text-body leading-relaxed text-gray-600">
                  <span className="sr-only">{comment.content}</span>
                  <span aria-hidden="true">
                    {comment.content.slice(0, count)}
                    {!done ? (
                      <span className="ml-0.5 inline-block h-[1em] w-0.5 animate-pulse align-[-0.12em]" style={{ backgroundColor: 'var(--brand-accent)' }} />
                    ) : null}
                  </span>
                </p>
                <div className={`flex items-center gap-3 transition-all duration-500 ${done ? 'opacity-100' : 'translate-y-1.5 opacity-0'}`}>
                  <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-gray-900 text-label text-white">
                    {comment.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="flex flex-col">
                    <span className="text-label text-gray-900">{comment.name}</span>
                    <span className="text-label text-gray-500">{monthYear(comment.created_at)}</span>
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
