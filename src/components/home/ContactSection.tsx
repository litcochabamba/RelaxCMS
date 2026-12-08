import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowUpRight } from 'lucide-react';
import { useHotelDataStore } from '../../store/hotelStore';
import { useSubmitInquiry, useHotels, useHotelConfig } from '../../hooks/useQueries';
import { useIntersectionObserver } from '../../hooks/useUtils';
import toast from 'react-hot-toast';
import { cn, formatWhatsApp, whatsAppNumbers } from '../../utils/helpers';
import CountryPhoneInput from '../common/CountryPhoneInput';
import { useCountryCodes } from '../../hooks/useCountryCodes';
import { detectCountryIso } from '../../utils/detectCountry';
import { splitClientPhone, useClientProfile } from '../../hooks/useClientProfile';
import Bellhop, { type BellhopPose } from '../contact/Bellhop';

function getConfigValue(configs: any[], key: string, fallback: string): string {
  const item = configs.find(c => c.key === key);
  return item?.value || fallback;
}

type Field = 'name' | 'email' | 'phone' | 'message';
type Step = Field | 'ready';
/** idle: en su lugar guiando · walk/hop/stomp: va al botón · sent: lo pisó · back: vuelve. */
type Phase = 'idle' | 'walk' | 'hop' | 'stomp' | 'sent' | 'back';

const EMPTY = { name: '', email: '', phone: '', message: '' };
const NOT_DONE: Record<Field, boolean> = { name: false, email: false, phone: false, message: false };
// Ubicación del hotel: iframe de Google Maps (no necesita API key).
// Se busca por la ficha de Google («Hostal R. II») para que el mapa y la ruta
// muestren el nombre del hostal y no el del negocio vecino más cercano.
const MAP_PLACE = encodeURIComponent('Hostal R. II, Av independencia, Gral. Alvarez y, Cochabamba');
const MAP_EMBED = `https://maps.google.com/maps?q=${MAP_PLACE}&z=17&hl=es&output=embed`;
const MAP_DIRECTIONS = `https://www.google.com/maps/dir/?api=1&destination=${MAP_PLACE}`;
const THANKS = 'Gracias por escribirnos. Nos comunicaremos contigo a través de WhatsApp.';

const isValid = (field: Field, value: string) => {
  if (field === 'name') return value.trim().length >= 2;
  if (field === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
  if (field === 'phone') return value.replace(/\D/g, '').length >= 7;
  return value.trim().length >= 5;
};

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export default function ContactSection({ hideIntro = false }: { hideIntro?: boolean }) {
  const { hotelId, whatsapp, email, address, facebook, instagram, tiktok } = useHotelDataStore();
  const { data: hotels } = useHotels();
  const actualHotelId = hotels?.[0]?.id || hotelId || '';
  const { data: configs = [] } = useHotelConfig(actualHotelId);
  const submitInquiry = useSubmitInquiry();
  const { ref, isVisible } = useIntersectionObserver();
  const [form, setForm] = useState(EMPTY);
  // Teléfono: código de área (de los habilitados en el panel, u «Otro») + número.
  const { data: countries = [] } = useCountryCodes();
  const [country, setCountry] = useState<{ iso: string; dial: string } | null>(null);

  // El país se detecta una vez, entre los disponibles; si no está, queda «Otro».
  useEffect(() => {
    if (country || countries.length === 0) return;
    const iso = detectCountryIso();
    const match = countries.find((item) => item.iso === iso);
    setCountry(match ? { iso: match.iso, dial: match.dial } : { iso: '', dial: '+' });
  }, [countries, country]);

  // ---------- El botones guía ----------
  // Cada campo se «confirma» un momento después de quedar válido (o al salir de
  // él); recién ahí el botones pasa a la siguiente instrucción.
  const [done, setDone] = useState(NOT_DONE);
  const [phase, setPhase] = useState<Phase>('idle');
  const [grumble, setGrumble] = useState(false);
  const [pressed, setPressed] = useState(false);
  // Posición del botones mientras viaja (relativa al contenedor) y duración del tramo.
  const [travel, setTravel] = useState<{ x: number; y: number; dur: number } | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const homeRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const fieldRefs = {
    name: useRef<HTMLInputElement>(null),
    email: useRef<HTMLInputElement>(null),
    phone: useRef<HTMLDivElement>(null),
    message: useRef<HTMLTextAreaElement>(null),
  };
  const typingTimer = useRef<number>();
  const timers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };
  useEffect(
    () => () => {
      window.clearTimeout(typingTimer.current);
      timers.current.forEach((timer) => window.clearTimeout(timer));
    },
    []
  );

  const step: Step = !done.name ? 'name' : !done.email ? 'email' : !done.phone ? 'phone' : !done.message ? 'message' : 'ready';

  const focusField = (field: Field) => {
    const target = fieldRefs[field].current;
    const input = target instanceof HTMLDivElement ? target.querySelector<HTMLInputElement>('input[type="tel"]') : target;
    if (input && document.activeElement !== input) input.focus();
  };

  const confirm = (field: Field, value: string) => {
    if (!isValid(field, value)) return;
    setDone((current) => {
      if (current[field]) return current;
      const next = { ...current, [field]: true };
      const following: Field | undefined = (['name', 'email', 'phone', 'message'] as Field[]).find((f) => !next[f]);
      if (following) window.setTimeout(() => focusField(following), 0);
      return next;
    });
  };

  const change = (field: Field, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    window.clearTimeout(typingTimer.current);
    if (isValid(field, value)) {
      typingTimer.current = window.setTimeout(() => confirm(field, value), field === 'message' ? 1600 : 900);
    } else if (!(field === 'phone' && !value.trim() && done.phone)) {
      // Si un campo deja de ser válido, el botones vuelve a pedirlo. Un WhatsApp
      // omitido («Prefiero no») y vacío sigue contando como resuelto.
      setDone((current) => ({ ...current, [field]: false }));
    }
  };

  // ---------- Cliente con sesión: nombre, correo y WhatsApp de su cuenta ----------
  // Solo se completan los campos vacíos; lo que falte en la cuenta se ignora y
  // el botones salta directo al primer paso pendiente.
  const profile = useClientProfile();
  const prefilledFor = useRef('');
  const fromProfile = () => {
    if (!profile) return null;
    const phone = splitClientPhone(profile, countries);
    const loose = profile.phone.replace(/\D/g, '');
    return {
      name: profile.name,
      email: profile.email,
      phone: phone?.local ?? loose,
      country: phone ? { iso: phone.iso, dial: phone.dial } : null,
    };
  };
  const applyProfile = (base: typeof EMPTY) => {
    const data = fromProfile();
    if (!data) return false;
    const next = {
      ...base,
      name: base.name || data.name,
      email: base.email || data.email,
      phone: base.phone || data.phone,
    };
    setForm(next);
    if (!base.phone && data.phone && data.country) setCountry(data.country);
    setDone((current) => ({
      name: current.name || isValid('name', next.name),
      email: current.email || isValid('email', next.email),
      phone: current.phone || isValid('phone', next.phone),
      message: current.message,
    }));
    return true;
  };
  useEffect(() => {
    // Una vez por cuenta, cuando ya cargaron perfil y códigos de país.
    if (!profile || countries.length === 0 || !country) return;
    const key = `${profile.email}|${profile.phone}|${profile.name}`;
    if (prefilledFor.current === key) return;
    prefilledFor.current = key;
    applyProfile(form);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, countries, country]);

  const resetForm = () => {
    setDone(NOT_DONE);
    setGrumble(false);
    if (!applyProfile(EMPTY)) setForm(EMPTY);
  };

  // Rectángulo de un elemento relativo al contenedor donde viaja el botones.
  const relRect = (el: Element | null) => {
    const stage = stageRef.current?.getBoundingClientRect();
    const box = el?.getBoundingClientRect();
    if (!stage || !box) return null;
    return { x: box.left - stage.left, y: box.top - stage.top, w: box.width, h: box.height };
  };

  const walkTo = (
    to: { x: number; y: number },
    from: { x: number; y: number },
    then: () => void,
    walking: Phase = 'walk'
  ) => {
    const dur = Math.min(2.2, Math.max(0.7, Math.hypot(to.x - from.x, to.y - from.y) / 320));
    setPhase(walking);
    setTravel({ ...to, dur });
    later(then, dur * 1000);
  };

  /** Envía de verdad; devuelve false si el servidor lo rechazó. */
  const deliver = async () => {
    if (!hotelId) return false;
    const local = form.phone.trim();
    const dial = country?.dial || '';
    if (local && !/^\+\d{1,4}$/.test(dial)) {
      toast.error('Escribí el código de área de tu país, por ejemplo +51.');
      return false;
    }
    try {
      await submitInquiry.mutateAsync({ hotel_id: hotelId, ...form, phone: local ? `${dial} ${local}` : '' });
      toast.success(THANKS, { duration: 6000 });
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Error al enviar el mensaje');
      return false;
    }
  };

  const formReady = isValid('name', form.name) && isValid('email', form.email) && isValid('message', form.message);

  // «¿Quieres que envíe el mensaje por ti?» → camina, salta al botón y lo pisa.
  const sendForMe = () => {
    if (!formReady || phase !== 'idle') return;
    const home = relRect(homeRef.current);
    const button = relRect(buttonRef.current);
    if (!home || !button) return;
    const onButton = { x: button.x + button.w / 2 - 60, y: button.y - 160 };
    const beside = { x: Math.max(0, onButton.x - 150), y: onButton.y };

    const goHome = (from: { x: number; y: number }) =>
      walkTo(
        { x: home.x, y: home.y },
        from,
        () => {
          setPhase('idle');
          setTravel(null);
        },
        'back'
      );

    const press = async () => {
      setPhase('stomp');
      setPressed(true);
      const ok = await deliver();
      setPressed(false);
      if (!ok) {
        goHome(onButton);
        return;
      }
      setPhase('sent');
      later(() => {
        resetForm();
        goHome(onButton);
      }, 2600);
    };

    setTravel({ x: home.x, y: home.y, dur: 0 });
    if (prefersReducedMotion()) {
      setTravel({ ...onButton, dur: 0 });
      void press();
      return;
    }
    // Primero aparece en su lugar; un instante después empieza a caminar.
    later(
      () =>
        walkTo(beside, home, () => {
          setPhase('hop');
          setTravel({ ...onButton, dur: 0.6 });
          later(() => void press(), 600);
        }),
      60
    );
  };

  // Enviado con el botón, sin esperar al botones: se queja, pero cumple.
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (phase !== 'idle') return;
    setPressed(true);
    const ok = await deliver();
    setPressed(false);
    if (!ok) return;
    setGrumble(true);
    setPhase('sent');
    later(() => {
      resetForm();
      setPhase('idle');
    }, 3000);
  };

  const travelling = travel !== null;
  const first = form.name.trim().split(/\s+/)[0] || '';
  const lines: Record<Step, string> = {
    name: '¿Quieres comunicarte con nosotros? Primero escribe tu nombre.',
    email: `¡Un gusto, ${first}! Ahora tu correo, para poder responderte.`,
    phone: '¿Nos dejas tu WhatsApp? Es opcional, pero así te respondemos más rápido.',
    // Con los datos de la cuenta ya puestos, el saludo va con el nombre.
    message: profile && first ? `¡Hola, ${first}! Ya completé tus datos. Cuéntanos en qué podemos ayudarte.` : 'Perfecto. Cuéntanos en qué podemos ayudarte.',
    ready: '¿Quieres que envíe el mensaje por ti?',
  };
  const said = phase === 'sent' ? (grumble ? '¡Eh, ese era mi trabajo! Bueno… ¡enviado!' : '¡Listo, enviado!') : lines[step];
  const pose: BellhopPose =
    phase === 'walk' || phase === 'back' ? 'walking' : phase === 'hop' ? 'hop' : phase === 'stomp' ? 'stomp' : phase === 'sent' ? 'waving' : 'pointing';
  const glow = (target: Step) => (phase === 'idle' && step === target ? 'guide-glow' : '');

  const bubble = (
    <div
      role="status"
      aria-live="polite"
      key={said}
      className="guide-pop rounded-2xl px-5 py-4 text-white shadow-lg"
      style={{ backgroundColor: 'var(--brand-secondary)' }}
    >
      <p className="text-body leading-relaxed">{said}</p>
      {phase === 'idle' && step === 'phone' && (
        <button
          type="button"
          onClick={() => {
            setDone((current) => ({ ...current, phone: true }));
            window.setTimeout(() => focusField('message'), 0);
          }}
          className="mt-3 min-h-10 rounded-lg border border-[color-mix(in_srgb,var(--brand-accent)_60%,transparent)] px-4 text-label text-[var(--brand-accent)] transition-colors hover:bg-white/5"
        >
          Prefiero no
        </button>
      )}
      {phase === 'idle' && step === 'ready' && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={sendForMe}
            disabled={!formReady}
            className="min-h-11 rounded-lg bg-[var(--brand-accent)] px-4 text-label font-semibold text-[var(--brand-secondary)] transition-all hover:brightness-110 disabled:opacity-50"
          >
            ¡Sí, envíalo!
          </button>
          <button
            type="button"
            onClick={() => buttonRef.current?.focus()}
            className="min-h-11 rounded-lg border border-white/35 px-4 text-label text-white transition-colors hover:bg-white/5"
          >
            Lo envío yo
          </button>
        </div>
      )}
    </div>
  );

  return (
    <section id="contacto" className="py-12 lg:py-16 bg-white">
      <div className="container-wide relative" ref={ref}>
        <div ref={stageRef} className="relative grid grid-cols-1 gap-x-16 gap-y-10 lg:grid-cols-2 lg:grid-rows-[auto_1fr]">
          {/* Guía: arriba a la izquierda (en celular, antes del formulario) */}
          <motion.div
            className="lg:col-start-1 lg:row-start-1"
            initial={{ opacity: 0, x: -40 }}
            animate={isVisible ? { opacity: 1, x: 0 } : {}}
            transition={{ duration: 0.8 }}
          >
            {!hideIntro && (<>
            <h2 className="text-title font-serif text-gray-900 mb-6">
              {getConfigValue(configs, 'contact_title', 'Consulta sin<br />Compromiso').replace('<br />', '\n').split('\n').map((line, i) => (
                <span key={i}>{line}{i === 0 && <br />}</span>
              ))}
            </h2>
            <p className="text-gray-600 text-body leading-relaxed mb-10">
              {getConfigValue(configs, 'contact_description', 'Estamos aquí para ayudarte. Envíanos un mensaje y te responderemos lo antes posible.')}
            </p>
            </>)}

            <h3 className="text-subtitle font-serif text-gray-900 mb-6">Contáctanos</h3>
            <div className="flex flex-wrap items-start justify-center gap-x-4 gap-y-3">
              <div ref={homeRef} className={cn('h-[170px] w-[120px] shrink-0', travelling && 'invisible')}>
                {!travelling && <Bellhop pose={pose} happy={phase === 'sent'} />}
              </div>
              {!travelling && <div className="min-w-0 max-w-sm flex-1 basis-56">{bubble}</div>}
            </div>
          </motion.div>

          {/* Formulario: a la derecha, ocupa las dos filas */}
          <motion.div
            className="lg:col-start-2 lg:row-span-2 lg:row-start-1"
            initial={{ opacity: 0, x: 40 }}
            animate={isVisible ? { opacity: 1, x: 0 } : {}}
            transition={{ duration: 0.8, delay: 0.2 }}
          >
            <form
              onSubmit={handleSubmit}
              className="bg-gray-50 rounded-2xl p-8 lg:p-10 shadow-sm border border-gray-100"
            >
              <h3 className="hidden text-subtitle font-serif text-gray-900 mb-8 lg:block">Envíanos un mensaje</h3>
              <div className="space-y-5">
                <div>
                  <label htmlFor="contact-name" className="block text-label font-medium text-gray-700 mb-2">Nombre *</label>
                  <input
                    id="contact-name"
                    ref={fieldRefs.name}
                    type="text"
                    required
                    autoComplete="name"
                    value={form.name}
                    onChange={(e) => change('name', e.target.value)}
                    onBlur={(e) => confirm('name', e.target.value)}
                    className={cn('w-full px-4 py-3 bg-white border border-gray-200 rounded-lg text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900/10 focus:border-gray-900 transition-all', glow('name'))}
                    placeholder="Tu nombre completo"
                  />
                </div>
                <div>
                  <label htmlFor="contact-email" className="block text-label font-medium text-gray-700 mb-2">Correo *</label>
                  <input
                    id="contact-email"
                    ref={fieldRefs.email}
                    type="email"
                    required
                    autoComplete="email"
                    value={form.email}
                    onChange={(e) => change('email', e.target.value)}
                    onBlur={(e) => confirm('email', e.target.value)}
                    className={cn('w-full px-4 py-3 bg-white border border-gray-200 rounded-lg text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900/10 focus:border-gray-900 transition-all', glow('email'))}
                    placeholder="tu@correo.com"
                  />
                </div>
                <div>
                  <label className="block text-label font-medium text-gray-700 mb-2">Teléfono (WhatsApp)</label>
                  <div
                    ref={fieldRefs.phone}
                    className={cn('rounded-lg', glow('phone'))}
                    onBlur={() => confirm('phone', form.phone)}
                  >
                    <CountryPhoneInput
                      countries={countries}
                      iso={country?.iso ?? ''}
                      dial={country?.dial ?? '+'}
                      phone={form.phone}
                      allowOther
                      onCountryChange={(item) => setCountry({ iso: item.iso, dial: item.dial })}
                      onOtherDialChange={(dial) => setCountry({ iso: '', dial })}
                      onPhoneChange={(value) => change('phone', value)}
                      placeholder="Número de celular"
                      showCountryName={false}
                      className="bg-white"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="contact-message" className="block text-label font-medium text-gray-700 mb-2">Mensaje *</label>
                  <textarea
                    id="contact-message"
                    ref={fieldRefs.message}
                    rows={5}
                    required
                    value={form.message}
                    onChange={(e) => change('message', e.target.value)}
                    onBlur={(e) => confirm('message', e.target.value)}
                    className={cn('w-full px-4 py-3 bg-white border border-gray-200 rounded-lg text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900/10 focus:border-gray-900 transition-all resize-none', glow('message'))}
                    placeholder="Escribe tu mensaje..."
                  />
                </div>
                <button
                  ref={buttonRef}
                  type="submit"
                  disabled={submitInquiry.isPending || phase !== 'idle'}
                  className={cn(
                    'w-full py-4 bg-gray-900 text-white font-semibold text-label tracking-wider uppercase hover:bg-gray-800 transition-all duration-150 rounded-lg disabled:cursor-default',
                    pressed && 'translate-y-1 scale-[0.985] brightness-125',
                    glow('ready')
                  )}
                >
                  {submitInquiry.isPending ? 'Enviando...' : 'Enviar Mensaje'}
                </button>
              </div>
            </form>
          </motion.div>

          {/* Ubicación: debajo del botones; en escritorio alineada con el pie del formulario */}
          <motion.div
            className="flex flex-col lg:col-start-1 lg:row-start-2 lg:self-end"
            initial={{ opacity: 0, y: 30 }}
            animate={isVisible ? { opacity: 1, y: 0 } : {}}
            transition={{ duration: 0.8, delay: 0.3 }}
          >
            <h3 className="text-subtitle font-serif text-gray-900 mb-4">Ubicación</h3>
            <div className="relative h-64 overflow-hidden rounded-2xl border border-gray-100 shadow-sm lg:h-72">
              <iframe
                title="Ubicación del hotel en Google Maps"
                src={MAP_EMBED}
                className="absolute inset-0 h-full w-full border-0"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                allowFullScreen
              />
              <a
                href={MAP_DIRECTIONS}
                target="_blank"
                rel="noopener noreferrer"
                className="absolute bottom-4 left-4 z-10 inline-flex min-h-11 items-center gap-2 rounded-lg bg-gray-900 px-5 text-label font-semibold uppercase tracking-wider text-white shadow-lg transition-colors hover:bg-gray-800"
              >
                Cómo llegar
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          </motion.div>

          {/* El botones de viaje: camina, salta y pisa el botón sobre toda la sección */}
          {travelling && (
            <div
              className="pointer-events-none absolute left-0 top-0 z-20"
              style={{
                transform: `translate(${travel.x}px, ${travel.y}px)`,
                transition: travel.dur
                  ? `transform ${travel.dur}s ${phase === 'hop' ? 'cubic-bezier(.3,.7,.4,1)' : 'ease-in-out'}`
                  : 'none',
              }}
            >
              <Bellhop pose={pose} happy={phase === 'sent'} />
              {phase === 'sent' && (
                <div className="absolute bottom-[178px] left-1/2 w-60 -translate-x-1/2">{bubble}</div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
