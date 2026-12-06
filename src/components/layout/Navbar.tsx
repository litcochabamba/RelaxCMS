import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown, LogIn, User } from 'lucide-react';
import { useAuthStore } from '../../store/authStore';
import { useHotelDataStore } from '../../store/hotelStore';
import { useCmsPanelStore } from '../../store/cmsStore';
import { cn } from '../../utils/helpers';
import { prefetchPromotionsPage } from '../../utils/prefetchPromotions';

const BASE = import.meta.env.BASE_URL;

// Páginas del sitio, con una miniatura liviana (public/menu, WebP de ~400 px).
const navLinks = [
  { label: 'Inicio', href: '/', description: 'Portada, habitaciones y reserva', image: `${BASE}menu/inicio.webp` },
  { label: 'Galería', href: '/galeria', description: 'Habitaciones y departamentos en fotos', image: `${BASE}menu/galeria.webp` },
  { label: 'Promociones', href: '/promociones', description: 'Ofertas y paquetes vigentes', image: `${BASE}menu/promociones.webp` },
  { label: 'Contacto', href: '/contacto', description: 'Dirección, WhatsApp y mensaje', image: `${BASE}menu/contacto.webp` },
];

const ROLE_LABEL: Record<string, string> = {
  admin: 'Administrador',
  moderator: 'Moderador',
  client: 'Cliente',
};

/**
 * Navbar en forma de píldora: cerrada muestra el logo y el botón «Menú»; al
 * abrirse crece hasta ser una tarjeta con las páginas, el logo grande, la
 * cuenta y, para el personal del hotel, el «Modo edición» que abre el CMS.
 */
export default function Navbar() {
  const { isAuthenticated, user, logout } = useAuthStore();
  const { hotelName, logoUrl } = useHotelDataStore();
  // El logo sale de Administración › Sistema; sin logo cargado se usa el dorado de public/logo.
  const logo = logoUrl || `${BASE}logo/relax.webp`;
  const hotelId = useHotelDataStore((state) => state.hotelId);
  const queryClient = useQueryClient();
  const { isOpen: cmsOpen, toggle: toggleCms } = useCmsPanelStore();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const navRef = useRef<HTMLElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const isStaff = user?.role === 'admin' || user?.role === 'moderator';
  const initial = user?.name?.charAt(0).toUpperCase() || '';

  // Un solo lugar decide a dónde lleva la cuenta: al panel para el personal del
  // hotel y a la cuenta propia para los clientes.
  const accountLink = isStaff
    ? { to: '/admin', label: 'Panel de control' }
    : user?.role === 'client'
      ? { to: '/cuenta', label: 'Mi cuenta' }
      : null;

  // Al pasar el mouse, enfocar o tocar "Promociones" se descarga el chunk de la
  // página y se piden sus datos; el clic ya no arranca nada desde cero.
  const prefetchLink = (href: string) => {
    if (href === '/promociones') prefetchPromotionsPage(queryClient, hotelId);
  };

  // Se cierra al cambiar de página.
  useEffect(() => {
    setOpen(false);
  }, [location]);

  // Se cierra al tocar fuera o con Escape (el foco vuelve al botón).
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (navRef.current && !navRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const handleLogout = () => {
    logout();
    setOpen(false);
  };

  const handleCms = () => {
    toggleCms();
    setOpen(false);
  };

  return (
    // Capa fija que no intercepta clics: solo la píldora los recibe. En pantallas
    // medianas o grandes usa .container-wide, así su borde derecho coincide con
    // el del contenido de todas las secciones.
    <div className="pointer-events-none fixed inset-x-0 top-3 z-50">
      <div className="flex justify-end px-3 md:container-wide md:px-[10px]">
    <motion.nav
      ref={navRef}
      aria-label="Menú principal"
      initial={{ y: -80, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.5, ease: 'easeOut' }}
      className={cn(
        'pointer-events-auto shrink-0 overflow-hidden border border-white/15 text-white shadow-2xl shadow-black/25',
        'backdrop-blur-xl backdrop-saturate-150',
        // Crece desde la esquina superior derecha: hacia la izquierda y hacia abajo.
        'transition-[width,border-radius] duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)]',
        open
          ? 'w-[min(680px,calc(100vw-1.5rem))] rounded-[1.6rem] md:w-[min(680px,calc(100vw-6.5rem))]'
          : 'w-[9.5rem] rounded-full'
      )}
      style={{
        // El fondo sigue el color del sistema (Azul noche o Grafito cálido).
        backgroundColor: open
          ? 'color-mix(in srgb, var(--brand-secondary) 92%, transparent)'
          : 'color-mix(in srgb, var(--brand-secondary) 62%, transparent)',
      }}
    >
      {/* La píldora cerrada es solo el botón «Menú» */}
      <div className="flex justify-end p-1.5">
        <button
          ref={buttonRef}
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="menu-principal"
          aria-label={open ? 'Cerrar menú' : 'Abrir menú'}
          className={cn(
            'flex min-h-[44px] items-center justify-between gap-2 rounded-full py-1 pl-4 pr-1 text-label font-semibold',
            open ? 'border border-white/25' : 'w-full'
          )}
        >
          <span className="flex items-center gap-2">
            Menú
            <ChevronDown className={cn('h-4 w-4 transition-transform duration-300', open && 'rotate-180')} aria-hidden="true" />
          </span>
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-label font-bold"
            style={{ backgroundColor: 'var(--brand-accent)', color: '#1b160a' }}
            aria-hidden="true"
          >
            {isAuthenticated && initial ? initial : <User className="h-4 w-4" />}
          </span>
        </button>
      </div>

      {/* Tarjeta abierta */}
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id="menu-principal"
            key="menu"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.45, ease: [0.2, 0.8, 0.2, 1] }}
            className="overflow-hidden"
          >
            <div className="grid max-h-[calc(100svh-6rem)] gap-4 overflow-y-auto px-3.5 pb-4 pt-1">
              <p className="text-label text-white/55">Explorar</p>
              <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {navLinks.map((link) => {
                  const active = location.pathname === link.href;
                  return (
                    <li key={link.href}>
                      <Link
                        to={link.href}
                        aria-current={active ? 'page' : undefined}
                        onMouseEnter={() => prefetchLink(link.href)}
                        onFocus={() => prefetchLink(link.href)}
                        onTouchStart={() => prefetchLink(link.href)}
                        className={cn(
                          'group relative isolate flex aspect-[16/10] flex-col justify-end overflow-hidden rounded-2xl p-2.5 sm:aspect-[3/4]',
                          active && 'ring-2'
                        )}
                        style={active ? ({ '--tw-ring-color': 'var(--brand-accent)' } as CSSProperties) : undefined}
                      >
                        <img
                          src={link.image}
                          alt=""
                          loading="lazy"
                          className="absolute inset-0 -z-20 h-full w-full object-cover transition-transform duration-700 group-hover:scale-110"
                        />
                        <span className="absolute inset-0 -z-10 bg-gradient-to-t from-black/85 via-black/30 to-black/0" />
                        <span className="font-serif text-body">{link.label}</span>
                        <span className="text-label leading-snug text-white/75">{link.description}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>

              <Link to="/" aria-label={`${hotelName}, ir al inicio`} className="my-1 block rounded-2xl">
                <motion.img
                  src={logo}
                  alt=""
                  loading="lazy"
                  initial={{ opacity: 0, y: 8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ delay: 0.2, duration: 0.5 }}
                  className="mx-auto block h-auto max-h-72 w-full object-contain drop-shadow-[0_6px_18px_rgba(0,0,0,0.35)]"
                />
              </Link>

              <p className="text-label text-white/55">Tu cuenta</p>
              <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white/[0.06] p-3">
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-label font-bold"
                  style={{ backgroundColor: 'var(--brand-accent)', color: '#1b160a' }}
                  aria-hidden="true"
                >
                  {isAuthenticated && initial ? initial : <User className="h-5 w-5" />}
                </span>
                <span className="grid min-w-0 flex-1">
                  <span className="truncate font-semibold">{isAuthenticated ? user?.name : 'Visitante'}</span>
                  <span className="text-label text-white/60">
                    {isAuthenticated ? ROLE_LABEL[user?.role || ''] || 'Usuario' : 'Ingresa para reservar más rápido'}
                  </span>
                </span>
                <span className="flex flex-wrap gap-2">
                  {isAuthenticated ? (
                    <>
                      {accountLink && (
                        <Link
                          to={accountLink.to}
                          className="inline-flex min-h-[40px] items-center rounded-full bg-white px-4 text-label font-semibold text-gray-900"
                        >
                          {accountLink.label}
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="inline-flex min-h-[40px] items-center rounded-full border border-white/25 px-4 text-label transition-colors hover:border-white/60"
                      >
                        Cerrar sesión
                      </button>
                    </>
                  ) : (
                    <Link
                      to="/auth/login"
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-white px-4 text-label font-semibold text-gray-900"
                    >
                      <LogIn className="h-4 w-4" aria-hidden="true" />
                      Ingreso / Registro
                    </Link>
                  )}
                </span>
              </div>

              {/* Personal del hotel: el CMS se enciende como un modo, no como un botón más */}
              {isStaff && (
                <div
                  className="flex items-center justify-between gap-4 rounded-2xl border border-dashed p-3.5"
                  style={{ borderColor: 'color-mix(in srgb, var(--brand-accent) 60%, transparent)' }}
                >
                  <span className="grid">
                    <span id="modo-edicion" className="font-semibold">
                      Modo edición
                    </span>
                    <span className="text-label text-white/60">Abre el panel CMS para editar el contenido de esta página.</span>
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={cmsOpen}
                    aria-labelledby="modo-edicion"
                    onClick={handleCms}
                    className="relative h-[30px] w-[52px] shrink-0 rounded-full transition-colors"
                    style={{ backgroundColor: cmsOpen ? 'var(--brand-accent)' : 'rgba(255,255,255,0.2)' }}
                  >
                    <span
                      className={cn(
                        'absolute left-[3px] top-[3px] h-6 w-6 rounded-full bg-white transition-transform',
                        cmsOpen && 'translate-x-[22px]'
                      )}
                    />
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.nav>
      </div>
    </div>
  );
}
