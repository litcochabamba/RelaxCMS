import { useEffect, useState, lazy, Suspense } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../../store/authStore';
import { useHotelDataStore } from '../../store/hotelStore';
import ConnectionStatus from './shared/ConnectionStatus';
import CountryCodesEditor from '../../components/admin/CountryCodesEditor';
import StayScheduleSettings from '../../components/admin/StayScheduleSettings';
import ThemeToneSettings from '../../components/admin/ThemeToneSettings';
import BrandColorsSettings from '../../components/admin/BrandColorsSettings';
import PageHeaderSettings from '../../components/admin/PageHeaderSettings';
import HotelSettingsForm from '../../components/admin/HotelSettingsForm';
import { useHotels, adminPromotionsQueryOptions } from '../../hooks/useQueries';
import { Loader2 } from 'lucide-react';
import { menuItems, ROLE_LABELS, visibleMenuGroups, type MenuItem } from './shared/menuItems';
import { SectionPermissionsContext, usePermissions } from '../../hooks/usePermissions';
import { ADMIN_ONLY_MODULES, PERMISSION_MODULES } from '../../shared/permissions';
import GalleryGuide from './guide/GalleryGuide';

const sectionLoaders = {
  dashboard: () => import('./sections/DashboardOverview'),
  rooms: () => import('./sections/RoomsSection'),
  services: () => import('./sections/ServicesSection'),
  hero: () => import('./sections/HeroSection'),
  attractions: () => import('./sections/AttractionsSection'),
  comments: () => import('./sections/CommentsSection'),
  reservations: () => import('./sections/ReservationsSection'),
  promotions: () => import('./sections/PromotionsSection'),
  users: () => import('./sections/UsersSection'),
  clients: () => import('./sections/ClientsSection'),
  roles: () => import('./sections/RolesSection'),
  messages: () => import('./sections/MessagesSection'),
};

const DashboardOverview = lazy(sectionLoaders.dashboard);
const RoomsSection = lazy(sectionLoaders.rooms);
const ServicesSection = lazy(sectionLoaders.services);
const HeroSection = lazy(sectionLoaders.hero);
const AttractionsSection = lazy(sectionLoaders.attractions);
const CommentsSection = lazy(sectionLoaders.comments);
const ReservationsSection = lazy(sectionLoaders.reservations);
const PromotionsSection = lazy(sectionLoaders.promotions);
const UsersSection = lazy(sectionLoaders.users);
const ClientsSection = lazy(sectionLoaders.clients);
const RolesSection = lazy(sectionLoaders.roles);
const MessagesSection = lazy(sectionLoaders.messages);

const PERMISSION_MODULE_IDS = new Set(PERMISSION_MODULES.map((module) => module.id));

function SectionFallback() {
  return (
    <div className="flex items-center justify-center py-24 text-gray-400">
      <Loader2 className="h-6 w-6 animate-spin" />
    </div>
  );
}

export default function AdminDashboard() {
  const [activeSection, setActiveSection] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  // Celular: el menú se oculta y se abre como panel lateral desde el botón ☰.
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  // En el celular el panel abierto siempre muestra los nombres (no se contrae).
  const navWide = sidebarOpen || mobileMenuOpen;
  const openSection = (id: string) => {
    setActiveSection(id);
    setMobileMenuOpen(false);
  };
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setMobileMenuOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileMenuOpen]);
  const [openMenus, setOpenMenus] = useState<Set<string>>(() => new Set());

  // Panel oscuro con el color del tema (ver html.admin-dark en index.css). Va en
  // <html> para que también lo tomen los diálogos montados con portal.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('admin-dark');
    return () => root.classList.remove('admin-dark');
  }, []);
  const toggleMenu = (id: string) =>
    setOpenMenus((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const { user, logout } = useAuthStore();
  // El título del menú es el nombre del hotel que se edita en Administración › Sistema.
  const { hotelName, logoUrl } = useHotelDataStore();
  const navigate = useNavigate();
  const { isAdmin, can, isLoading: permissionsLoading } = usePermissions();
  // Una página se ve si el rol tiene «Ver» en su módulo; Usuarios y Roles son
  // solo del Administrador; Dashboard y la guía, de todos.
  const canView = (id: string) =>
    ADMIN_ONLY_MODULES.has(id) ? isAdmin : PERMISSION_MODULE_IDS.has(id) ? can(id, 'view') : true;
  const visibleGroups = permissionsLoading ? [] : visibleMenuGroups(canView);
  // Sin permiso para la página guardada, se vuelve al Dashboard.
  const section = permissionsLoading ? 'loading' : canView(activeSection) ? activeSection : 'dashboard';
  const sectionPermissions = {
    create: can(section, 'create'),
    edit: can(section, 'edit'),
    delete: can(section, 'delete'),
  };
  const queryClient = useQueryClient();
  const { data: hotels } = useHotels();
  const hotelId = hotels?.[0]?.id || '';

  // Al pasar el mouse por "Promociones" la sección ya llega con sus datos.
  const prefetchSection = (id: string) => {
    // Al apuntar a una sección se descarga ya su código, para que abra sin espera.
    void sectionLoaders[id as keyof typeof sectionLoaders]?.();
    if (id !== 'promotions' || !hotelId) return;
    void queryClient.prefetchQuery(adminPromotionsQueryOptions(hotelId));
  };

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  return (
    <div className="h-screen overflow-hidden bg-gray-100 flex">
      {/* Sidebar */}
      {/* Fondo oscuro detrás del menú abierto en el celular */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setMobileMenuOpen(false)} aria-hidden="true" />
      )}
      <aside
        id="admin-menu"
        className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] transition-transform duration-300 lg:relative lg:z-auto lg:max-w-none lg:translate-x-0 lg:transition-all ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        } ${sidebarOpen ? 'lg:w-64' : 'lg:w-20'} shrink-0 min-h-0 overflow-hidden text-white flex flex-col border-r border-[color-mix(in_srgb,var(--brand-accent)_12%,transparent)]`} style={{ backgroundColor: 'color-mix(in srgb, var(--brand-secondary), #000 25%)' }}>
        {/* Logo */}
        <div className={`h-16 flex items-center border-b border-white/10 ${navWide ? 'px-6' : 'justify-center'}`}>
          {navWide ? (
            <span className="text-subtitle font-serif font-semibold truncate" title={hotelName}>{hotelName}</span>
          ) : logoUrl ? (
            // Contraído: el logo del hotel (Administración › Sistema); sin logo, la inicial.
            <img src={logoUrl} alt={hotelName} title={hotelName} className="h-10 w-10 rounded-lg object-cover" />
          ) : (
            <span className="text-body font-serif font-semibold" title={hotelName}>{hotelName.charAt(0).toUpperCase()}</span>
          )}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Cerrar menú"
            className="ml-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-white/60 hover:bg-white/5 hover:text-white lg:hidden"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Nav: secciones agrupadas por tarea */}
        <nav className="relative flex-1 min-h-0 overflow-y-auto overflow-x-hidden py-3" aria-label="Secciones del panel">
          {visibleGroups.map((group, index) => (
            <div key={group.label ?? 'top'} role="group" aria-label={group.label}>
              {group.label &&
                (navWide ? (
                  <p className="px-6 pt-5 pb-2 text-label text-white/40">{group.label}</p>
                ) : (
                  <div className={`mx-auto w-8 border-t border-white/10 ${index === 0 ? '' : 'my-3'}`} aria-hidden="true" />
                ))}
              {group.items.map((item) => {
                const renderItem = (entry: MenuItem, nested = false) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => openSection(entry.id)}
                    onMouseEnter={() => prefetchSection(entry.id)}
                    onFocus={() => prefetchSection(entry.id)}
                    title={navWide ? undefined : entry.label}
                    aria-current={activeSection === entry.id ? 'page' : undefined}
                    className={`flex items-center text-label transition-all ${
                      navWide ? `w-full gap-3 py-2.5 ${nested ? 'pl-12 pr-6' : 'px-6'}` : 'mx-auto my-0.5 h-11 w-11 justify-center rounded-lg'
                    } ${
                      activeSection === entry.id
                        ? `bg-[rgb(255_255_255_/_0.08)] text-[var(--brand-accent)] ${navWide ? 'border-r-2 border-[var(--brand-accent)]' : ''}`
                        : 'text-white/60 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={entry.icon} />
                    </svg>
                    {navWide ? <span>{entry.label}</span> : <span className="sr-only">{entry.label}</span>}
                  </button>
                );

                if (!item.children) return renderItem(item);

                // Desplegable (Manual): contraído el menú, se ven directo sus páginas.
                if (!navWide) return item.children.map((child) => renderItem(child));
                const childActive = item.children.some((child) => child.id === activeSection);
                const expanded = openMenus.has(item.id) || childActive;
                return (
                  <div key={item.id}>
                    <button
                      type="button"
                      onClick={() => toggleMenu(item.id)}
                      aria-expanded={expanded}
                      className={`flex w-full items-center gap-3 px-6 py-2.5 text-label transition-all ${
                        childActive ? 'text-white' : 'text-white/60 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={item.icon} />
                      </svg>
                      <span className="flex-1 text-left">{item.label}</span>
                      <svg
                        className={`w-4 h-4 shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`}
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 9l-7 7-7-7" />
                      </svg>
                    </button>
                    {expanded ? item.children.map((child) => renderItem(child, true)) : null}
                  </div>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Pie: salir a la web y contraer */}
        <div className="p-2 border-t border-white/10">
          <a
            href="/"
            title={navWide ? undefined : 'Ir a la web'}
            className={`flex items-center rounded-md text-label text-white/60 hover:text-white hover:bg-white/5 transition-all ${
              navWide ? 'w-full gap-3 px-4 py-2.5' : 'mx-auto h-11 w-11 justify-center'
            }`}
          >
            <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
            </svg>
            {navWide ? <span>Ir a la web</span> : <span className="sr-only">Ir a la web</span>}
          </a>
          <button
            type="button"
            onClick={() => setSidebarOpen(!sidebarOpen)}
            aria-expanded={sidebarOpen}
            className={`hidden lg:flex items-center rounded-md text-white/60 hover:text-white hover:bg-white/5 transition-colors text-label ${
              sidebarOpen ? 'w-full gap-3 px-4 py-2.5' : 'mx-auto h-11 w-11 justify-center'
            }`}
          >
            <svg className={`w-5 h-5 shrink-0 transition-transform ${sidebarOpen ? '' : 'rotate-180'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
            </svg>
            {navWide ? <span>Contraer</span> : <span className="sr-only">Expandir menú</span>}
          </button>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        {/* Top bar */}
        <header className="h-16 shrink-0 bg-gray-50 border-b border-gray-200 flex items-center justify-between gap-3 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Abrir menú"
            aria-controls="admin-menu"
            aria-expanded={mobileMenuOpen}
            className="-ml-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-gray-700 hover:bg-gray-200 lg:hidden"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          <h1 className="min-w-0 flex-1 truncate text-subtitle font-serif text-gray-900">
            {menuItems.find(i => i.id === section)?.label || 'Panel de Control'}
          </h1>
          <div className="flex shrink-0 items-center gap-2 sm:gap-4">
            <ConnectionStatus />
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-gray-900 flex items-center justify-center text-white text-label font-bold">
                {user?.name?.charAt(0) || 'A'}
              </div>
              <div className="hidden md:block">
                <p className="text-label font-medium text-gray-900">{user?.name || 'Admin'}</p>
                <p className="text-label text-gray-500">{ROLE_LABELS[user?.role || ''] || 'Usuario'}</p>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="px-2 py-2 text-label text-gray-500 hover:text-gray-900 transition-colors sm:px-4"
            >
              <span className="sm:hidden">Salir</span>
              <span className="hidden sm:inline">Cerrar Sesión</span>
            </button>
          </div>
        </header>

        {/* Content area */}
        <main className="flex-1 min-h-0 overflow-y-auto">
          <div className="panel-content">
          <SectionPermissionsContext.Provider value={sectionPermissions}>
          <Suspense fallback={<SectionFallback />}>
            {permissionsLoading && <SectionFallback />}
            {section === 'dashboard' && (
              <motion.div
                key="dashboard"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-6"
              >
                <DashboardOverview />
              </motion.div>
            )}

            {/* Administración: cada ajuste tiene su propia sección */}
            {section === 'system' && <HotelSettingsForm />}
            {section === 'appearance' && (
              <div className="space-y-6">
                <ThemeToneSettings />
                <BrandColorsSettings />
                <PageHeaderSettings />
              </div>
            )}
            {section === 'schedule' && <StayScheduleSettings />}
            {section === 'country-codes' && <CountryCodesEditor />}

            {section === 'hero' && <HeroSection />}
            {section === 'rooms' && <RoomsSection />}
            {section === 'services' && <ServicesSection />}
            {section === 'attractions' && <AttractionsSection />}
            {section === 'comments' && <CommentsSection />}
            {section === 'reservations' && <ReservationsSection />}
            {section === 'promotions' && <PromotionsSection />}
            {section === 'users' && <UsersSection />}
            {section === 'clients' && <ClientsSection />}
            {section === 'roles' && <RolesSection />}
            {section === 'messages' && <MessagesSection />}
            {section === 'guide-gallery' && <GalleryGuide />}
          </Suspense>
          </SectionPermissionsContext.Provider>
          </div>
        </main>
      </div>
    </div>
  );
}
