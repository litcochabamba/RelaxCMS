import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { AtSign, Eye, EyeOff, Loader2 } from 'lucide-react';
import { useAuthStore } from '../../store/authStore';
import TurnstileWidget from '../../components/auth/TurnstileWidget';
import CountryPhoneInput from '../../components/common/CountryPhoneInput';
import { useCountryCodes } from '../../hooks/useCountryCodes';
import { cn, formatWhatsApp, whatsAppNumbers } from '../../utils/helpers';
import { useHotelDataStore } from '../../store/hotelStore';
import toast from 'react-hot-toast';

const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || '';

type Mode = 'login' | 'register';

const inputClass =
  'w-full px-4 py-3 bg-white border border-white/20 rounded-lg text-gray-900 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-[var(--brand-accent)] transition-all';

const labelClass = 'block text-label text-white/85 mb-2';

/* Cielo nocturno: estrellas fijas (semilla constante, siempre el mismo cielo). */
const STARS = (() => {
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  return Array.from({ length: 140 }, (_, id) => {
    const big = rnd() > 0.9;
    const size = big ? 2.4 : 1 + rnd() * 1.2;
    return {
      id,
      left: `${(rnd() * 100).toFixed(2)}%`,
      top: `${(rnd() * 82).toFixed(2)}%`,
      size,
      opacity: 0.35 + rnd() * 0.65,
      glow: big,
      warm: rnd() > 0.85,
      // En pantallas chicas se muestra solo la mitad para no saturar.
      mobile: id % 2 === 0,
    };
  });
})();

const SKY = {
  backgroundColor: 'var(--brand-secondary)',
  backgroundImage:
    'radial-gradient(ellipse at 70% 15%, color-mix(in srgb, var(--brand-secondary), #ffffff 12%) 0%, var(--brand-secondary) 55%)',
};

const GOLD = 'var(--brand-accent)';

const SOCIAL_PATHS: Record<'Facebook' | 'Instagram' | 'TikTok', string> = {
  Facebook:
    'M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z',
  Instagram:
    'M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z',
  TikTok:
    'M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 00-.79-.05A6.34 6.34 0 003.15 15.2a6.34 6.34 0 0010.86 4.48v-7.1a8.16 8.16 0 004.77 1.52v-3.4a4.85 4.85 0 01-.19-.7z',
};

const goldButton =
  'w-full py-3 rounded-lg text-body tracking-wide text-[var(--brand-secondary)] bg-[var(--brand-accent)] hover:brightness-110 transition-all disabled:opacity-50';

export default function LoginPage() {
  const [mode, setMode] = useState<Mode>('login');

  // Ingreso
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Registro
  const [alias, setAlias] = useState('');
  const [name, setName] = useState('');
  const [registerPassword, setRegisterPassword] = useState('');
  const [showRegisterPassword, setShowRegisterPassword] = useState(false);
  const [countryIso, setCountryIso] = useState('');
  const [dialCode, setDialCode] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');

  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaReset, setCaptchaReset] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const { login, register, isLoading } = useAuthStore();
  const { hotelName, logoUrl, whatsapp, facebook, instagram, tiktok } = useHotelDataStore();
  const helpPhone = whatsAppNumbers(whatsapp).map(formatWhatsApp)[0];
  const socials = (
    [
      ['Facebook', facebook],
      ['Instagram', instagram],
      ['TikTok', tiktok],
    ] as const
  ).filter(([, url]) => Boolean(url));
  const navigate = useNavigate();
  // Solo se piden los países al abrir la pestaña de registro: entrar a la página
  // para iniciar sesión no necesita esa lista.
  const { data: countries = [], isLoading: loadingCountries } = useCountryCodes(mode === 'register');

  const selectedCountry = useMemo(
    () => countries.find((country) => country.iso === countryIso && country.dial === dialCode) || null,
    [countries, countryIso, dialCode]
  );

  // País por defecto: el primero de la lista configurada por el hotel.
  useEffect(() => {
    if (selectedCountry || countries.length === 0) return;
    const preferred = countries.find((country) => country.iso === 'BO') || countries[0];
    setCountryIso(preferred.iso);
    setDialCode(preferred.dial);
  }, [countries, selectedCountry]);

  const handleToken = useCallback((token: string) => setCaptchaToken(token), []);

  // El token de Turnstile pertenece al widget montado: al cambiar de pestaña se
  // descarta. El formulario nuevo monta su propio widget, que pide otro token
  // (no hace falta forzar un reinicio, que dibujaba el widget dos veces).
  useEffect(() => {
    setCaptchaToken('');
  }, [mode]);

  const resetCaptcha = () => {
    setCaptchaToken('');
    setCaptchaReset((value) => value + 1);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (waitingCaptcha) return;
    setSubmitting(true);
    try {
      await login(username, password, captchaToken);
      const stored = localStorage.getItem('auth_user');
      const role = stored ? (JSON.parse(stored) as { role?: string }).role : undefined;
      toast.success('¡Bienvenido!');
      navigate(role === 'client' ? '/cuenta' : '/admin');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Error al iniciar sesión');
      // El token de Turnstile es de un solo uso: se pide uno nuevo.
      resetCaptcha();
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dialCode) {
      toast.error('Elegí tu país y código de área');
      return;
    }
    if (waitingCaptcha) return;
    setSubmitting(true);
    try {
      await register({
        alias,
        name,
        password: registerPassword,
        country_iso: countryIso,
        dial_code: dialCode,
        phone,
        email: email.trim() || undefined,
        turnstileToken: captchaToken,
      });
      toast.success('¡Cuenta creada! Ya podés reservar con tu alias.');
      navigate('/cuenta');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo crear la cuenta');
      resetCaptcha();
    } finally {
      setSubmitting(false);
    }
  };

  const busy = submitting || isLoading;
  // Con captcha configurado no se envía nada hasta tener token: así se evita
  // el 400 "Falta completar el captcha" y el reinicio innecesario del widget.
  const waitingCaptcha = Boolean(TURNSTILE_SITE_KEY) && !captchaToken;

  return (
    <div className="relative min-h-screen overflow-hidden text-white" style={SKY}>
      {/* Cielo: estrellas, luna creciente dorada y siluetas de montañas */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        {STARS.map((star) => (
          <span
            key={star.id}
            className={cn('absolute rounded-full', !star.mobile && 'hidden sm:block')}
            style={{
              left: star.left,
              top: star.top,
              width: star.size,
              height: star.size,
              opacity: star.opacity,
              backgroundColor: star.warm ? '#f3dc8f' : '#ffffff',
              boxShadow: star.glow ? `0 0 6px ${star.warm ? '#f3dc8f' : '#ffffff'}` : undefined,
            }}
          />
        ))}
        <span
          className="absolute right-8 top-9 h-11 w-11 -rotate-[20deg] rounded-full lg:right-[8%] lg:top-[9%] lg:h-16 lg:w-16"
          style={{ boxShadow: `inset -11px 5px 0 0 ${GOLD}`, filter: 'drop-shadow(0 0 18px color-mix(in srgb, var(--brand-accent) 45%, transparent))' }}
        />
        <svg
          viewBox="0 0 1280 200"
          preserveAspectRatio="none"
          className="absolute bottom-0 left-0 h-[110px] w-full lg:h-[180px]"
        >
          <path d="M0 200 L0 120 L90 80 L170 112 L260 52 L340 96 L430 60 L520 104 L600 70 L700 118 L790 66 L880 98 L960 44 L1050 90 L1140 62 L1220 100 L1280 86 L1280 200 Z" fill="rgba(0,0,0,.28)" />
          <path d="M0 200 L0 160 L120 130 L230 152 L360 120 L480 150 L610 126 L740 156 L860 128 L990 152 L1110 132 L1280 150 L1280 200 Z" fill="rgba(0,0,0,.35)" />
        </svg>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
        className="relative mx-auto grid min-h-screen w-full max-w-6xl items-center gap-10 px-6 pb-32 pt-10 lg:grid-cols-[minmax(0,1fr)_460px] lg:gap-24 lg:px-12 lg:pb-40"
      >
        {/* Bienvenida */}
        <section className="flex flex-col items-center gap-4 text-center lg:items-start lg:text-left">
          <Link
            to="/"
            className="mb-4 inline-flex items-center gap-2 text-label text-white/70 transition-colors hover:text-[var(--brand-accent)]"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
            Volver al inicio
          </Link>
          <span className="text-label uppercase tracking-[0.16em]" style={{ color: GOLD }}>
            Bienvenido/a a
          </span>
          <img
            src={logoUrl || `${import.meta.env.BASE_URL}logo/relax.webp`}
            alt={hotelName}
            className="h-auto w-[210px] object-contain lg:w-[320px]"
          />
          <p className="max-w-[460px] text-body leading-snug text-white/90 lg:text-subtitle">
            Bajo el cielo de Cochabamba, tu descanso te espera.
          </p>
          <p className="max-w-[440px] text-label leading-relaxed text-white/70 lg:text-body">
            Inicia sesión para consultar tus reservas y descubrir nuestras promociones.
          </p>
          {socials.length > 0 && (
            <div className="mt-2 hidden items-center gap-3.5 lg:flex">
              <span className="text-label text-white/65">Síguenos</span>
              {socials.map(([label, url]) => (
                <a
                  key={label}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={label}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full border transition-colors hover:bg-[var(--brand-accent)] hover:text-[var(--brand-secondary)]"
                  style={{ borderColor: 'color-mix(in srgb, var(--brand-accent) 60%, transparent)' }}
                >
                  <svg className="h-[18px] w-[18px]" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path d={SOCIAL_PATHS[label]} />
                  </svg>
                </a>
              ))}
            </div>
          )}
          {helpPhone && (
            <p className="hidden text-label text-white/60 lg:block">¿Necesitas ayuda? WhatsApp {helpPhone}</p>
          )}
        </section>

        <div className="flex flex-col gap-6">
        <div
          className="rounded-[20px] border p-6 shadow-[0_24px_60px_rgba(0,0,0,0.35)] backdrop-blur-md sm:p-9"
          style={{
            backgroundColor: 'rgba(255,255,255,.06)',
            borderColor: 'color-mix(in srgb, var(--brand-accent) 35%, transparent)',
          }}
        >
          <div className="grid grid-cols-2 gap-1 rounded-full bg-white/10 p-1 mb-7" role="tablist">
            {([
              { id: 'login', label: 'Ingreso' },
              { id: 'register', label: 'Registro' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={mode === tab.id}
                onClick={() => setMode(tab.id)}
                className={cn(
                  'rounded-full py-2.5 text-body transition-all',
                  mode === tab.id
                    ? 'bg-[var(--brand-accent)] text-[var(--brand-secondary)] shadow-sm'
                    : 'text-white/70 hover:text-white'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <h1 className="text-title font-serif text-white mb-2">
            {mode === 'login' ? 'Iniciar Sesión' : 'Crear cuenta'}
          </h1>
          <p className="text-body text-white/70 mb-8">
            {mode === 'login'
              ? 'Ingresá con tu usuario del sistema o tu cuenta de cliente.'
              : 'Tu alias y tu celular alcanzan. Podés completar el resto después.'}
          </p>

          {mode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-5">
              <div>
                <label className={labelClass} htmlFor="login-username">Usuario</label>
                <input
                  id="login-username"
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className={inputClass}
                  placeholder="Tu usuario o alias"
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="login-password">Contraseña</label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={cn(inputClass, 'pr-12')}
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
                    tabIndex={-1}
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  >
                    {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>

              <TurnstileWidget siteKey={TURNSTILE_SITE_KEY} onToken={handleToken} resetKey={captchaReset} tone="dark" />

              <button
                type="submit"
                disabled={busy || waitingCaptcha}
                className={goldButton}
              >
                {busy ? 'Ingresando...' : waitingCaptcha ? 'Verificando...' : 'Ingresar'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-5">
              <div>
                <label className={labelClass} htmlFor="register-alias">Alias</label>
                <div className="relative">
                  <AtSign className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input
                    id="register-alias"
                    type="text"
                    required
                    autoComplete="username"
                    value={alias}
                    onChange={(e) => setAlias(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))}
                    className={cn(inputClass, 'pl-9')}
                    placeholder="tu.alias"
                    minLength={3}
                    maxLength={24}
                  />
                </div>
                <p className="mt-1 text-label text-white/60">
                  Así vas a ingresar: 3 a 24 caracteres, sin espacios ni mayúsculas.
                </p>
              </div>

              <div>
                <label className={labelClass} htmlFor="register-name">Nombre</label>
                <input
                  id="register-name"
                  type="text"
                  required
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={inputClass}
                  placeholder="Nombre y apellido"
                  maxLength={80}
                />
              </div>

              <div>
                <label className={labelClass} htmlFor="register-password">Contraseña</label>
                <div className="relative">
                  <input
                    id="register-password"
                    type={showRegisterPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={registerPassword}
                    onChange={(e) => setRegisterPassword(e.target.value)}
                    className={cn(inputClass, 'pr-12')}
                    placeholder="Mínimo 8 caracteres"
                    minLength={8}
                    maxLength={72}
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegisterPassword(!showRegisterPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
                    tabIndex={-1}
                    aria-label={showRegisterPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  >
                    {showRegisterPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>

              <div>
                <label className={labelClass}>Celular</label>
                <CountryPhoneInput
                  countries={countries}
                  iso={countryIso}
                  dial={dialCode}
                  phone={phone}
                  onCountryChange={(country) => {
                    setCountryIso(country.iso);
                    setDialCode(country.dial);
                  }}
                  onPhoneChange={setPhone}
                  placeholder={loadingCountries ? 'Cargando países...' : 'Número de celular'}
                />
                <p className="mt-1 text-label text-white/60">
                  Elegí el código de área: el país se completa solo.
                </p>
              </div>

              <div>
                <label className={labelClass} htmlFor="register-email">
                  Correo <span className="text-white/50">(opcional)</span>
                </label>
                <input
                  id="register-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputClass}
                  placeholder="tucorreo@ejemplo.com"
                />
                <p className="mt-1 text-label text-white/60">
                  Verificamos que el dominio reciba correo antes de guardarlo.
                </p>
              </div>

              <TurnstileWidget siteKey={TURNSTILE_SITE_KEY} onToken={handleToken} resetKey={captchaReset} tone="dark" />

              <button
                type="submit"
                disabled={busy || waitingCaptcha}
                className={cn(goldButton, 'inline-flex items-center justify-center gap-2')}
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                {busy ? 'Creando cuenta...' : waitingCaptcha ? 'Verificando...' : 'Crear cuenta'}
              </button>

              <p className="text-center text-label text-white/60">
                Al crear la cuenta aceptás que el hotel use tus datos para gestionar tus reservas.
              </p>
            </form>
          )}

          <p className="mt-6 text-center text-label text-white/60">
            {mode === 'login'
              ? 'Las cuentas de cliente se crean desde la pestaña Registro.'
              : 'El personal del hotel sigue ingresando con su usuario del sistema.'}
          </p>
          {selectedCountry && mode === 'register' && (
            <p className="sr-only" aria-live="polite">
              País seleccionado: {selectedCountry.name} {selectedCountry.dial}
            </p>
          )}
        </div>
        {helpPhone && (
          <p className="text-center text-label text-white/70 lg:hidden">¿Necesitas ayuda? WhatsApp {helpPhone}</p>
        )}
        </div>
      </motion.div>
    </div>
  );
}
