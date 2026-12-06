import { useState, lazy, Suspense } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../../store/authStore';
import ConnectionStatus from './shared/ConnectionStatus';
import CountryCodesEditor from '../../components/admin/CountryCodesEditor';
import StayScheduleSettings from '../../components/admin/StayScheduleSettings';
import ThemeToneSettings from '../../components/admin/ThemeToneSettings';
import { useHotels, adminPromotionsQueryOptions } from '../../hooks/useQueries';
import { Loader2 } from 'lucide-react';
import { menuItems } from './shared/menuItems';

const sectionLoaders = {
  dashboard: () => import('./sections/DashboardOverview'),
  rooms: () => import('./sections/RoomsSection'),
  services: () => import('./sections/ServicesSection'),
  hero: () => import('./sections/HeroSection'),
  gallery: () => import('./sections/GallerySection'),
  attractions: () => import('./sections/AttractionsSection'),
  comments: () => import('./sections/CommentsSection'),
  reservations: () => import('./sections/ReservationsSection'),
  promotions: () => import('./sections/PromotionsSection'),
  users: () => import('./sections/UsersSection'),
  clients: () => import('./sections/ClientsSection'),
};

const DashboardOverview = lazy(sectionLoaders.dashboard);
const RoomsSection = lazy(sectionLoaders.rooms);
const ServicesSection = lazy(sectionLoaders.services);
const HeroSection = lazy(sectionLoaders.hero);
const GallerySection = lazy(sectionLoaders.gallery);
const AttractionsSection = lazy(sectionLoaders.attractions);
const CommentsSection = lazy(sectionLoaders.comments);
const ReservationsSection = lazy(sectionLoaders.reservations);
const PromotionsSection = lazy(sectionLoaders.promotions);
const UsersSection = lazy(sectionLoaders.users);
const ClientsSection = lazy(sectionLoaders.clients);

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
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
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
      <aside className={`${sidebarOpen ? 'w-64' : 'w-20'} shrink-0 bg-gray-900 text-white transition-all duration-300 flex flex-col`}>
        {/* Logo */}
        <div className="h-16 flex items-center px-6 border-b border-white/10">
          {sidebarOpen ? (
            <span className="text-subtitle font-serif font-semibold">CMS Hotel</span>
          ) : (
            <span className="text-body font-serif font-semibold mx-auto">H</span>
          )}
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto py-4">
          {/* Ir a Web button */}
          <a
            href="/"
            className="w-full flex items-center gap-3 px-6 py-3 text-label text-white/60 hover:text-white hover:bg-white/5 transition-all"
          >
            <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
            </svg>
            {sidebarOpen && <span>Ir a Web</span>}
          </a>
          {menuItems.map((item) => (
            <button
              key={item.id}
              onClick={() => setActiveSection(item.id)}
              onMouseEnter={() => prefetchSection(item.id)}
              onFocus={() => prefetchSection(item.id)}
              className={`w-full flex items-center gap-3 px-6 py-3 text-label transition-all ${
                activeSection === item.id
                  ? 'bg-white/10 text-white border-r-2 border-white'
                  : 'text-white/60 hover:text-white hover:bg-white/5'
              }`}
            >
              <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={item.icon} />
              </svg>
              {sidebarOpen && <span>{item.label}</span>}
            </button>
          ))}
        </nav>

        {/* Toggle */}
        <div className="p-4 border-t border-white/10">
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="w-full flex items-center justify-center gap-2 py-2 text-white/60 hover:text-white transition-colors text-label"
          >
            <svg className={`w-5 h-5 transition-transform ${sidebarOpen ? '' : 'rotate-180'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
            </svg>
            {sidebarOpen && <span>Contraer</span>}
          </button>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        {/* Top bar */}
        <header className="h-16 shrink-0 bg-white border-b border-gray-200 flex items-center justify-between px-6">
          <h1 className="text-subtitle font-serif text-gray-900">
            {menuItems.find(i => i.id === activeSection)?.label || 'Panel de Control'}
          </h1>
          <div className="flex items-center gap-4">
            <ConnectionStatus />
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-gray-900 flex items-center justify-center text-white text-label font-bold">
                {user?.name?.charAt(0) || 'A'}
              </div>
              <div className="hidden md:block">
                <p className="text-label font-medium text-gray-900">{user?.name || 'Admin'}</p>
                <p className="text-label text-gray-500">{user?.role || 'admin'}</p>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="px-4 py-2 text-label text-gray-500 hover:text-gray-900 transition-colors"
            >
              Cerrar Sesión
            </button>
          </div>
        </header>

        {/* Content area */}
        <main className="flex-1 min-h-0 p-6 overflow-y-auto">
          <Suspense fallback={<SectionFallback />}>
            {activeSection === 'dashboard' && (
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

            {activeSection === 'settings' && (
              <motion.div
                key="settings"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
              >
                <div className="space-y-6">
                  <ThemeToneSettings />
                  <StayScheduleSettings />
                  <CountryCodesEditor />
                </div>
              </motion.div>
            )}

            {activeSection === 'hero' && <HeroSection />}
            {activeSection === 'rooms' && <RoomsSection />}
            {activeSection === 'services' && <ServicesSection />}
            {activeSection === 'gallery' && <GallerySection />}
            {activeSection === 'attractions' && <AttractionsSection />}
            {activeSection === 'comments' && <CommentsSection />}
            {activeSection === 'reservations' && <ReservationsSection />}
            {activeSection === 'promotions' && <PromotionsSection />}
            {activeSection === 'users' && <UsersSection />}
            {activeSection === 'clients' && <ClientsSection />}
          </Suspense>
        </main>
      </div>
    </div>
  );
}
