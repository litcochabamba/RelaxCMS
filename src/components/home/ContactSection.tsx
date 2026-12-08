import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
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
        <div ref={stageRef} className="relative grid grid-cols-1 gap-x-16 gap-y-10 lg:grid-cols-2">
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

            <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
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
              <h3 className="text-subtitle font-serif text-gray-900 mb-8">Envíanos un mensaje</h3>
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

          {/* Datos de contacto: debajo del guía */}
          <motion.div
            className="lg:col-start-1 lg:row-start-2"
            initial={{ opacity: 0, x: -40 }}
            animate={isVisible ? { opacity: 1, x: 0 } : {}}
            transition={{ duration: 0.8, delay: 0.1 }}
          >
            <div className="space-y-6 mb-10 lg:border-t lg:border-gray-200 lg:pt-10">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center shrink-0">
                  <svg className="w-5 h-5 text-gray-700" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z" /></svg>
                </div>
                <div>
                  {/*
                   * El número de contacto es el de WhatsApp: el teléfono del
                   * hotel ya no se edita desde el CMS y quedó con un país
                   * equivocado, así que no se muestra.
                   */}
                  <h4 className="font-semibold text-gray-900 mb-1">WhatsApp</h4>
                  {whatsAppNumbers(whatsapp).map((number) => (
                    <p key={number} className="text-gray-600">{formatWhatsApp(number)}</p>
                  ))}
                </div>
              </div>

              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center shrink-0">
                  <svg className="w-5 h-5 text-gray-700" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75" /></svg>
                </div>
                <div>
                  <h4 className="font-semibold text-gray-900 mb-1">Correo</h4>
                  <p className="text-gray-600">{email}</p>
                </div>
              </div>

              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center shrink-0">
                  <svg className="w-5 h-5 text-gray-700" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z" /></svg>
                </div>
                <div>
                  <h4 className="font-semibold text-gray-900 mb-1">Dirección</h4>
                  <p className="text-gray-600">{address}</p>
                </div>
              </div>
            </div>

            {/* Social links */}
            <div className="flex gap-4">
              {facebook && (
                <a href={facebook} target="_blank" rel="noopener noreferrer" className="w-11 h-11 rounded-full bg-gray-100 flex items-center justify-center text-gray-600 hover:bg-gray-900 hover:text-white transition-all duration-300" aria-label="Facebook">
                  <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
                </a>
              )}
              {instagram && (
                <a href={instagram} target="_blank" rel="noopener noreferrer" className="w-11 h-11 rounded-full bg-gray-100 flex items-center justify-center text-gray-600 hover:bg-gray-900 hover:text-white transition-all duration-300" aria-label="Instagram">
                  <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z"/></svg>
                </a>
              )}
              {tiktok && (
                <a href={tiktok} target="_blank" rel="noopener noreferrer" className="w-11 h-11 rounded-full bg-gray-100 flex items-center justify-center text-gray-600 hover:bg-gray-900 hover:text-white transition-all duration-300" aria-label="TikTok">
                  <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 00-.79-.05A6.34 6.34 0 003.15 15.2a6.34 6.34 0 0010.86 4.48v-7.1a8.16 8.16 0 004.77 1.52v-3.4a4.85 4.85 0 01-.19-.7z"/></svg>
                </a>
              )}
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
