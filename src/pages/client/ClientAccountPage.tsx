import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  CalendarDays,
  CalendarPlus,
  Globe2,
  Home,
  LayoutDashboard,
  Loader2,
  LogOut,
  Mail,
  Menu,
  MessageSquare,
  Phone,
  Save,
  ShieldCheck,
  User,
  UserRound,
  X,
  XCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { clientApi } from '../../api/client';
import CountryPhoneInput from '../../components/common/CountryPhoneInput';
import { useCountryCodes } from '../../hooks/useCountryCodes';
import { useAuthStore } from '../../store/authStore';
import { useHotelDataStore } from '../../store/hotelStore';
import MessagesInbox from '../../components/messages/MessagesInbox';
import { cn } from '../../utils/helpers';
import type { ClientAccount } from '../../types';

// Mismo fondo de barra lateral que el panel de administración.
const SIDEBAR_BG = 'color-mix(in srgb, var(--brand-secondary), #000 25%)';

interface ClientReservation {
  id: string;
  check_in: string;
  check_out: string;
  room_type: string;
  adults: number | null;
  children_count: number | null;
  status: string | null;
  message?: string | null;
  created_at: string | null;
}

interface ClientComment {
  id: string;
  content: string;
  status: string | null;
  created_at: string | null;
}

interface ClientPayload {
  client: ClientAccount & { created_at?: string | null; last_login?: string | null };
  reservations: ClientReservation[];
  comments: ClientComment[];
}

type ClientSection = 'resumen' | 'datos' | 'reservas' | 'mensajes' | 'comentarios';

const SECTIONS: { id: ClientSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'resumen', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'datos', label: 'Datos', icon: UserRound },
  { id: 'reservas', label: 'Reservaciones', icon: CalendarDays },
  { id: 'mensajes', label: 'Mensajes', icon: Mail },
  { id: 'comentarios', label: 'Comentarios', icon: MessageSquare },
];

const STATUS_LABELS: Record<string, string> = {
  pending: 'Pendiente',
  confirmed: 'Confirmada',
  cancelled: 'Cancelada',
  completed: 'Completada',
  approved: 'Aprobado',
  rejected: 'Rechazado',
};

const GENDER_LABELS: Record<string, string> = {
  femenino: 'Femenino',
  masculino: 'Masculino',
  otro: 'Otro',
  'prefiero-no-decir': 'Prefiero no decirlo',
};

const GENDER_OPTIONS = [
  { value: '', label: 'Sin especificar' },
  { value: 'femenino', label: 'Femenino' },
  { value: 'masculino', label: 'Masculino' },
  { value: 'otro', label: 'Otro' },
  { value: 'prefiero-no-decir', label: 'Prefiero no decirlo' },
];

const fieldClass =
  'w-full px-4 py-3 border border-gray-200 rounded-lg text-gray-900 text-label focus:outline-none focus:ring-2 focus:ring-gray-900/10 focus:border-gray-900 transition-all';
const labelClass = 'block text-label font-medium text-gray-700 mb-2';

function formatDate(value: string | null | undefined) {
  if (!value) return '—';
  // Las fechas de la base vienen como `YYYY-MM-DD`: se leen al mediodía local
  // para que el día no se corra en zonas horarias detrás de UTC.
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('es-BO', { day: '2-digit', month: 'short', year: 'numeric' });
}

function InfoCard({ label, value, Icon }: { label: string; value: string; Icon: typeof User }) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 p-4">
      <p className="flex items-center gap-2 text-label uppercase tracking-wider text-gray-400">
        <Icon className="w-3.5 h-3.5" /> {label}
      </p>
      <p className="mt-1 text-label font-medium text-gray-900 break-words">{value}</p>
    </div>
  );
}

function SectionHeader({ title, count, Icon }: { title: string; count?: number; Icon: typeof User }) {
  return (
    <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-gray-100">
      <h2 className="flex items-center gap-2 font-serif text-subtitle text-gray-900">
        <Icon className="w-5 h-5 text-gray-400" /> {title}
      </h2>
      {count !== undefined && <span className="text-label text-gray-400">{count}</span>}
    </div>
  );
}

function ReservationsList({
  reservations,
  onCancel,
}: {
  reservations: ClientReservation[];
  onCancel: (id: string) => Promise<boolean>;
}) {
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const handleCancel = async (id: string) => {
    setCancellingId(id);
    const cancelled = await onCancel(id);
    setCancellingId(null);
    if (cancelled) setConfirmingId(null);
  };

  return (
    <section className="bg-white rounded-xl border border-gray-100">
      <SectionHeader title="Mis reservas" count={reservations.length} Icon={CalendarDays} />
      {reservations.length === 0 ? (
        <p className="px-6 py-8 text-label text-gray-500">
          Todavía no tenés reservas registradas. Cuando reserves, vas a verlas acá.
        </p>
      ) : (
        <ul className="divide-y divide-gray-50">
          {reservations.map((reservation) => (
            <li key={reservation.id} className="px-6 py-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-label font-medium text-gray-900">{reservation.room_type}</p>
                <span className="rounded-full bg-gray-50 px-2 py-1 text-label uppercase tracking-wider text-gray-500">
                  {STATUS_LABELS[reservation.status || ''] || reservation.status || 'Pendiente'}
                </span>
              </div>
              <p className="mt-1 text-label text-gray-500">
                {formatDate(reservation.check_in)} → {formatDate(reservation.check_out)} ·{' '}
                {reservation.adults || 1} adultos
                {reservation.children_count ? ` · ${reservation.children_count} niños` : ''}
                {reservation.created_at ? ` · solicitada el ${formatDate(reservation.created_at)}` : ''}
              </p>
              {reservation.message ? (
                <p className="mt-2 rounded-lg bg-gray-50 px-3 py-2 text-label leading-relaxed text-gray-600">
                  {reservation.message}
                </p>
              ) : null}
              {reservation.status === 'pending' &&
                (confirmingId === reservation.id ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="text-label text-gray-500">¿Cancelar esta reserva?</span>
                    <button
                      type="button"
                      onClick={() => handleCancel(reservation.id)}
                      disabled={cancellingId === reservation.id}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-gray-900 px-3 py-1.5 text-label font-medium text-white transition-colors hover:bg-gray-800 disabled:opacity-60"
                    >
                      {cancellingId === reservation.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5" />
                      )}
                      Sí, cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmingId(null)}
                      className="rounded-lg px-3 py-1.5 text-label font-medium text-gray-500 transition-colors hover:bg-gray-50 hover:text-gray-900"
                    >
                      Volver
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmingId(reservation.id)}
                    className="mt-3 inline-flex items-center gap-1.5 text-label font-medium text-gray-500 transition-colors hover:text-red-600"
                  >
                    <XCircle className="h-3.5 w-3.5" /> Cancelar reserva
                  </button>
                ))}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function CommentsList({ comments }: { comments: ClientComment[] }) {
  return (
    <section className="bg-white rounded-xl border border-gray-100">
      <SectionHeader title="Mis comentarios" count={comments.length} Icon={MessageSquare} />
      {comments.length === 0 ? (
        <p className="px-6 py-8 text-label text-gray-500">Todavía no dejaste comentarios.</p>
      ) : (
        <ul className="divide-y divide-gray-50">
          {comments.map((comment) => (
            <li key={comment.id} className="px-6 py-4">
              <p className="text-label text-gray-800">{comment.content}</p>
              <p className="mt-1 text-label text-gray-400">
                {formatDate(comment.created_at)} ·{' '}
                {STATUS_LABELS[comment.status || ''] || comment.status || 'Pendiente'}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

interface ProfileFormProps {
  client: ClientAccount;
  onSaved: (client: ClientAccount) => void;
}

/**
 * Datos que el cliente puede completar o corregir después de registrarse.
 * El alias no se edita: es su forma de ingresar.
 */
function ProfileForm({ client, onSaved }: ProfileFormProps) {
  const queryClient = useQueryClient();
  const { data: countries = [], isLoading: loadingCountries } = useCountryCodes();

  const [name, setName] = useState(client.name);
  const [email, setEmail] = useState(client.email || '');
  const [iso, setIso] = useState(client.country_iso || '');
  const [dial, setDial] = useState(client.country_dial || '');
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState(client.gender || '');
  const [age, setAge] = useState(client.age !== null && client.age !== undefined ? String(client.age) : '');
  const [profession, setProfession] = useState(client.profession || '');
  const [saving, setSaving] = useState(false);

  // El teléfono se guarda completo (+591…) y en el formulario se muestra solo
  // la parte local, al lado del código de área elegido.
  useEffect(() => {
    if (dial && phone) return;
    if (countries.length === 0) return;

    const stored = countries.find(
      (country) => country.iso === (client.country_iso || iso) && country.dial === (client.country_dial || dial)
    );
    const fallback = stored || countries[0];
    setIso(fallback.iso);
    setDial(fallback.dial);

    const digits = (client.phone || '').replace(/\D/g, '');
    const dialDigits = fallback.dial.replace(/\D/g, '');
    setPhone(digits.startsWith(dialDigits) ? digits.slice(dialDigits.length) : digits);
    // Se ejecuta al cargar los países y cuando cambia la cuenta.
  }, [countries, client, iso, dial, phone]);

  const handleSave = async () => {
    if (!dial) {
      toast.error('Elegí tu país y código de área');
      return;
    }
    setSaving(true);
    const result = await clientApi.updateProfile({
      name,
      email: email.trim(),
      country_iso: iso,
      dial_code: dial,
      phone,
      gender,
      age: age.trim() ? Number(age) : null,
      profession,
    });
    setSaving(false);

    if (result.error || !result.data) {
      toast.error(result.error || 'No se pudo guardar el perfil');
      return;
    }
    toast.success('Datos actualizados');
    // Los formularios del sitio (Contacto, Comentarios) se autocompletan con estos datos.
    void queryClient.invalidateQueries({ queryKey: ['clientProfile'] });
    onSaved(result.data as ClientAccount);
  };

  return (
    <section className="bg-white rounded-xl border border-gray-100">
      <SectionHeader title="Mis datos" Icon={UserRound} />

      <div className="px-6 py-5 grid gap-4 sm:grid-cols-2">
        <div>
          <label className={labelClass} htmlFor="profile-name">Nombre</label>
          <input
            id="profile-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            className={fieldClass}
            maxLength={80}
          />
        </div>

        <div>
          <label className={labelClass} htmlFor="profile-email">
            Correo <span className="font-normal text-gray-400">(opcional)</span>
          </label>
          <input
            id="profile-email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className={fieldClass}
            placeholder="tucorreo@ejemplo.com"
          />
        </div>

        <div>
          <label className={labelClass}>Celular</label>
          <CountryPhoneInput
            countries={countries}
            iso={iso}
            dial={dial}
            phone={phone}
            onCountryChange={(country) => {
              setIso(country.iso);
              setDial(country.dial);
            }}
            onPhoneChange={setPhone}
            placeholder={loadingCountries ? 'Cargando países...' : 'Número de celular'}
          />
        </div>

        <div>
          <label className={labelClass} htmlFor="profile-gender">Género</label>
          <select
            id="profile-gender"
            value={gender}
            onChange={(event) => setGender(event.target.value)}
            className={fieldClass}
          >
            {GENDER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className={labelClass} htmlFor="profile-age">Edad</label>
          <input
            id="profile-age"
            type="number"
            min={13}
            max={120}
            value={age}
            onChange={(event) => setAge(event.target.value)}
            className={fieldClass}
            placeholder="Opcional"
          />
        </div>

        <div>
          <label className={labelClass} htmlFor="profile-profession">Profesión</label>
          <input
            id="profile-profession"
            value={profession}
            onChange={(event) => setProfession(event.target.value)}
            className={fieldClass}
            placeholder="Opcional"
            maxLength={80}
          />
        </div>
      </div>

      <div className="px-6 pb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-label text-gray-400">Tu alias no se puede cambiar: es con lo que ingresás.</p>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center gap-2 px-4 py-2 bg-gray-900 text-white text-label font-medium rounded-lg hover:bg-gray-800 transition-colors disabled:opacity-50"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Guardar cambios
        </button>
      </div>
    </section>
  );
}

function SummarySection({
  client,
  reservations,
  comments,
  onOpen,
  onQuickBook,
}: {
  client: ClientAccount;
  reservations: ClientReservation[];
  comments: ClientComment[];
  onOpen: (section: ClientSection) => void;
  onQuickBook: () => void;
}) {
  return (
    <div className="space-y-6">
      {/* Reserva rápida: abre el formulario de la web con los datos de la cuenta ya cargados. */}
      <section
        className="overflow-hidden rounded-xl border border-[color-mix(in_srgb,var(--brand-accent)_35%,transparent)] p-6 text-white sm:p-7"
        style={{ backgroundColor: SIDEBAR_BG }}
      >
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="min-w-0">
            <p className="text-label uppercase tracking-[0.3em] text-[var(--brand-accent)]">Reserva rápida</p>
            <h2 className="mt-2 font-serif text-subtitle">Reservá con tus datos</h2>
            <p className="mt-2 max-w-md text-label leading-relaxed text-white/70">
              Abrimos el formulario de la web con tu nombre y tu celular ya cargados. Solo elegís
              las fechas y la habitación.
            </p>
            <div className="mt-4 flex flex-wrap gap-2 text-label">
              {[
                { label: client.name, Icon: User },
                { label: client.phone || 'Sin teléfono', Icon: Phone },
                { label: client.country_name || 'Sin país', Icon: Globe2 },
              ].map(({ label, Icon }) => (
                <span
                  key={label}
                  className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-white/80"
                >
                  <Icon className="h-3 w-3 shrink-0" />
                  <span className="truncate">{label}</span>
                </span>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={onQuickBook}
            className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-[var(--brand-accent)] px-5 py-3 text-label font-semibold text-[var(--brand-secondary)] transition-all hover:brightness-110"
          >
            <CalendarPlus className="h-4 w-4" /> Reservar ahora
          </button>
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        <InfoCard label="Nombre" value={client.name} Icon={User} />
        <InfoCard label="País" value={client.country_name || 'Sin país'} Icon={Globe2} />
        <InfoCard label="Correo" value={client.email || 'Sin correo'} Icon={Mail} />
        <InfoCard label="Teléfono" value={client.phone || 'Sin teléfono'} Icon={Phone} />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <InfoCard label="Género" value={GENDER_LABELS[client.gender || ''] || 'Sin especificar'} Icon={UserRound} />
        <InfoCard label="Edad" value={client.age ? `${client.age} años` : 'Sin especificar'} Icon={User} />
        <InfoCard label="Profesión" value={client.profession || 'Sin especificar'} Icon={ShieldCheck} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {[
          {
            key: 'reservas' as ClientSection,
            label: 'Reservaciones',
            count: reservations.length,
            hint: reservations.length ? 'Ver el detalle de tus estadías' : 'Todavía no reservaste',
            Icon: CalendarDays,
          },
          {
            key: 'comentarios' as ClientSection,
            label: 'Comentarios',
            count: comments.length,
            hint: comments.length ? 'Ver lo que publicaste' : 'Todavía no comentaste',
            Icon: MessageSquare,
          },
        ].map(({ key, label, count, hint, Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => onOpen(key)}
            className="flex items-center gap-4 rounded-xl border border-gray-100 bg-white p-5 text-left hover:border-gray-200 hover:shadow-sm transition-all"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-50 text-gray-500">
              <Icon className="h-5 w-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-label uppercase tracking-wider text-gray-400">{label}</span>
              <span className="block text-subtitle font-medium text-gray-900">{count}</span>
              <span className="block text-label text-gray-500">{hint}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

export default function ClientAccountPage() {
  const [payload, setPayload] = useState<ClientPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [section, setSection] = useState<ClientSection>('resumen');
  // Celular: el menú se oculta y se abre como panel lateral desde el botón ☰.
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);
  const { logout } = useAuthStore();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hotelName } = useHotelDataStore();

  // Página aparte con el tema oscuro del panel (html.admin-dark en index.css).
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('admin-dark');
    return () => root.classList.remove('admin-dark');
  }, []);

  useEffect(() => {
    let active = true;
    clientApi.me().then((result) => {
      if (!active) return;
      if (result.error || !result.data) {
        setError(result.error || 'No se pudo cargar tu cuenta');
        setLoading(false);
        return;
      }
      setPayload(result.data as ClientPayload);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  // El formulario público precarga los datos de la cuenta al detectar la sesión;
  // acá solo hay que llevar al cliente hasta esa sección.
  const handleQuickBook = () => {
    navigate('/#reservar');
  };

  // Cancelar libera la unidad: el backend cambia el estado y la disponibilidad
  // pública deja de incluirla en la próxima consulta.
  const handleCancelReservation = async (id: string) => {
    const result = await clientApi.cancelReservation(id);
    if (result.error) {
      toast.error(result.error);
      return false;
    }

    setPayload((current) =>
      current
        ? {
            ...current,
            reservations: current.reservations.map((reservation) =>
              reservation.id === id ? { ...reservation, status: 'cancelled' } : reservation
            ),
          }
        : current
    );
    queryClient.invalidateQueries({ queryKey: ['roomAvailability'] });
    toast.success('Reserva cancelada. La habitación volvió a quedar libre.');
    return true;
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-gray-500">
        <Loader2 className="w-6 h-6 animate-spin mr-3" /> Cargando tu cuenta...
      </div>
    );
  }

  if (error || !payload) {
    return (
      <div className="min-h-screen flex items-center justify-center px-6">
        <div className="max-w-md text-center">
          <ShieldCheck className="w-10 h-10 text-gray-300 mx-auto mb-4" />
          <h1 className="font-serif text-title text-gray-900 mb-2">No pudimos abrir tu cuenta</h1>
          <p className="text-label text-gray-500 mb-6">{error}</p>
          <button
            type="button"
            onClick={() => navigate('/auth/login')}
            className="px-5 py-3 bg-gray-900 text-white text-label font-medium rounded-lg hover:bg-gray-800 transition-colors"
          >
            Iniciar sesión
          </button>
        </div>
      </div>
    );
  }

  const { client, reservations, comments } = payload;
  const sectionLabel = SECTIONS.find((item) => item.id === section)?.label || 'Mi cuenta';

  return (
    <div className="flex min-h-screen flex-col bg-gray-100 lg:h-screen lg:flex-row lg:overflow-hidden">
      {/* Sidebar con el mismo lenguaje visual que el panel de administración. */}
      {/* Fondo oscuro detrás del menú abierto en el celular */}
      {menuOpen && (
        <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setMenuOpen(false)} aria-hidden="true" />
      )}
      <aside
        id="client-menu"
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col text-white transition-transform duration-300',
          'lg:static lg:z-auto lg:w-64 lg:max-w-none lg:shrink-0 lg:translate-x-0 lg:border-r lg:border-[color-mix(in_srgb,var(--brand-accent)_12%,transparent)]',
          menuOpen ? 'translate-x-0' : '-translate-x-full'
        )}
        style={{ backgroundColor: SIDEBAR_BG }}
      >
        <div className="relative border-b border-white/10 px-6 py-5">
          <button
            type="button"
            onClick={() => setMenuOpen(false)}
            aria-label="Cerrar menú"
            className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-lg text-white/60 hover:bg-white/5 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
          <p className="truncate font-serif text-subtitle font-semibold leading-none" title={hotelName}>
            {hotelName}
          </p>
          <p className="mt-2 text-label text-[var(--brand-accent)]">Mi cuenta</p>
          <p className="mt-0.5 truncate text-label text-white/50">@{client.username}</p>
        </div>

        <nav className="flex min-h-0 flex-1 flex-col overflow-y-auto py-3">
          {/* Reserva rápida: acción principal de la cuenta. */}
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              handleQuickBook();
            }}
            className="mx-3 mb-2 flex shrink-0 items-center gap-3 whitespace-nowrap rounded-lg bg-[var(--brand-accent)] px-3 py-3 text-label font-semibold text-[var(--brand-secondary)] transition-all hover:brightness-110"
          >
            <CalendarPlus className="h-4 w-4 shrink-0" />
            Reservar ahora
          </button>

          <div className="mx-6 my-1 border-t border-white/10" />

          {SECTIONS.map(({ id, label, icon: Icon }) => {
            const count =
              id === 'reservas' ? reservations.length : id === 'comentarios' ? comments.length : 0;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setSection(id);
                  setMenuOpen(false);
                }}
                aria-current={section === id ? 'page' : undefined}
                className={cn(
                  'flex w-full shrink-0 items-center gap-3 whitespace-nowrap border-r-2 px-6 py-3 text-label transition-all',
                  section === id
                    ? 'border-[var(--brand-accent)] bg-[rgb(255_255_255_/_0.08)] text-[var(--brand-accent)]'
                    : 'border-transparent text-white/60 hover:bg-white/5 hover:text-white'
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {label}
                {count > 0 && (
                  <span className="ml-auto rounded-full bg-white/10 px-2 py-0.5 text-label text-white/70">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="space-y-1 border-t border-white/10 p-3">
          <Link
            to="/"
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-label text-white/60 transition-colors hover:bg-white/5 hover:text-white"
          >
            <Home className="h-4 w-4" />
            Ir al sitio
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-label text-white/60 transition-colors hover:bg-white/5 hover:text-white"
          >
            <LogOut className="h-4 w-4" />
            Cerrar sesión
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col lg:min-h-0">
        <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-gray-200 bg-gray-50 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Abrir menú"
            aria-controls="client-menu"
            aria-expanded={menuOpen}
            className="-ml-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-gray-700 hover:bg-gray-200 lg:hidden"
          >
            <Menu className="h-6 w-6" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-serif text-subtitle text-gray-900">{sectionLabel}</h1>
            <p className="text-label text-gray-500 lg:hidden">@{client.username}</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-3 sm:flex">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--brand-accent)] text-label font-bold text-[var(--brand-secondary)]">
                {client.name.charAt(0).toUpperCase()}
              </div>
              <div className="hidden md:block">
                <p className="text-label font-medium text-gray-900">{client.name}</p>
                <p className="text-label text-gray-500">Cliente</p>
              </div>
            </div>
            <Link
              to="/"
              title="Ir al sitio"
              className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-label text-gray-600 transition-colors hover:text-gray-900 lg:hidden"
            >
              <Home className="h-4 w-4" />
              <span className="hidden sm:inline">Sitio</span>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-label text-gray-600 transition-colors hover:text-gray-900 lg:hidden"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Salir</span>
            </button>
          </div>
        </header>

        <main className="flex-1 lg:min-h-0 lg:overflow-y-auto">
          <motion.div
            key={section}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="panel-content"
          >
            {section === 'resumen' && (
              <SummarySection
                client={client}
                reservations={reservations}
                comments={comments}
                onOpen={setSection}
                onQuickBook={handleQuickBook}
              />
            )}

            {section === 'datos' && (
              <ProfileForm
                client={client}
                onSaved={(updated) => setPayload((current) => (current ? { ...current, client: updated } : current))}
              />
            )}

            {section === 'reservas' && (
              <ReservationsList
                reservations={reservations}
                onCancel={handleCancelReservation}
              />
            )}

            {/* Solo con esta pestaña abierta hay sondeo; al salir se desmonta y se detiene. */}
            {section === 'mensajes' && (
              <MessagesInbox scope="client" permissions={{ reply: true, close: true, remove: false, markRead: false }} />
            )}

            {section === 'comentarios' && <CommentsList comments={comments} />}
          </motion.div>
        </main>
      </div>
    </div>
  );
}
