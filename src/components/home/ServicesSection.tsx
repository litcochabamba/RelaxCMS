import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { useIntersectionObserver } from '../../hooks/useUtils';
import { useHotels, useServices, useHotelConfig } from '../../hooks/useQueries';
import { Loader2 } from 'lucide-react';
import { getServiceIcon } from '../../utils/serviceIcons';
import type { Service, Hotel } from '../../types';

/**
 * Configuración de los grupos de servicios guardada en
 * `configuracion_hotel.services_groups`: el orden del arreglo es el orden en
 * la portada y `visible` decide si el grupo se muestra.
 */
export interface ServiceGroupConfig {
  category: string;
  visible: boolean;
}

const DEFAULT_TITLE = 'Servicios del hotel';
const DEFAULT_DESCRIPTION =
  'Todo lo que necesitas para una estancia perfecta. Disfruta de nuestras instalaciones y servicios diseñados para tu comodidad.';

const FALLBACK_SERVICES: Array<Pick<Service, 'name' | 'description' | 'icon'>> = [
  { icon: 'Wifi', name: 'Wi-Fi Gratuito', description: 'Conexión de alta velocidad en todas las áreas del hotel.' },
  { icon: 'Waves', name: 'Piscina', description: 'Disfruta de nuestra piscina con vista panorámica.' },
  { icon: 'Sparkles', name: 'Spa & Bienestar', description: 'Relájate con nuestros tratamientos de masaje y bienestar.' },
  { icon: 'UtensilsCrossed', name: 'Restaurante', description: 'Cocina gourmet con ingredientes locales frescos.' },
  { icon: 'Dumbbell', name: 'Gimnasio', description: 'Equipamiento moderno para tu rutina de ejercicios.' },
  { icon: 'Car', name: 'Estacionamiento', description: 'Estacionamiento privado y seguro para huéspedes.' },
];

export function parseServiceGroups(value?: string | null): ServiceGroupConfig[] | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return null;
    const groups = parsed
      .filter(
        (item): item is { category: string; visible?: boolean } =>
          !!item && typeof item === 'object' && typeof (item as { category?: unknown }).category === 'string'
      )
      .map((item) => ({ category: item.category.trim(), visible: item.visible !== false }))
      .filter((item) => item.category !== '');
    return groups.length > 0 ? groups : null;
  } catch {
    return null;
  }
}

export function serializeServiceGroups(groups: ServiceGroupConfig[]): string {
  return JSON.stringify(groups.map((group) => ({ category: group.category, visible: group.visible })));
}

function getConfigValue(configs: Array<{ key: string; value: string }>, key: string, fallback: string): string {
  const item = configs.find((config) => config.key === key);
  return item?.value || fallback;
}

interface ServiceCardProps {
  name: string;
  description?: string | null;
  icon?: string | null;
  imageUrl?: string | null;
  delay: number;
  isVisible: boolean;
}

// Card rectangular con el icono sobresaliendo por el borde superior. Si la
// servicio tiene foto, la foto ocupa el ancho de la card y el texto va debajo.
function ServiceCard({ name, description, icon, imageUrl, delay, isVisible }: ServiceCardProps) {
  const Icon = getServiceIcon(icon);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={isVisible ? { opacity: 1, y: 0 } : {}}
      transition={{ duration: 0.5, delay }}
      className="group relative rounded-2xl border border-gray-200/80 bg-white px-6 pb-6 pt-9 shadow-[0_2px_10px_rgb(var(--gray-900)/0.04)] transition-all duration-300 hover:-translate-y-1 hover:border-gray-300 hover:shadow-[0_20px_40px_-24px_rgb(var(--gray-900)/0.45)]"
    >
      <span className="absolute -top-5 left-6 z-10 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-gray-900 text-white shadow-lg shadow-gray-900/25 ring-4 ring-white transition-colors duration-300 group-hover:bg-gray-700">
        <Icon className="h-5 w-5" strokeWidth={1.6} />
      </span>
      {imageUrl ? (
        <div className="-mx-6 -mt-9 mb-4 overflow-hidden rounded-t-2xl bg-gray-100">
          <img
            src={imageUrl}
            alt={name}
            loading="lazy"
            className="aspect-[16/9] w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        </div>
      ) : null}
      <h4 className="mb-1.5 text-body font-semibold leading-snug text-gray-900">{name}</h4>
      {description ? (
        <p className="text-label leading-relaxed text-gray-500">{description}</p>
      ) : null}
    </motion.div>
  );
}

export default function ServicesSection() {
  const { ref, isVisible } = useIntersectionObserver();

  const { data: hotels } = useHotels();
  const hotelId = (hotels as Hotel[] | null)?.[0]?.id || '';

  const { data: servicesData = [], isLoading } = useServices(hotelId);
  const services = (Array.isArray(servicesData) ? servicesData : []) as Service[];
  const { data: configsData = [] } = useHotelConfig(hotelId);
  const configs = (Array.isArray(configsData) ? configsData : []) as Array<{ key: string; value: string }>;

  const groupsConfig = getConfigValue(configs, 'services_groups', '');

  // Grupos en el orden configurado; los que existan en la base pero no en la
  // configuración se agregan al final y visibles, para no ocultar contenido.
  const groups = useMemo(() => {
    const categories = [...new Set(services.map((service) => service.category).filter(Boolean))];
    const configured = parseServiceGroups(groupsConfig) || [];
    const ordered: ServiceGroupConfig[] = configured.filter((group) => categories.includes(group.category));
    categories.forEach((category) => {
      if (!ordered.some((group) => group.category === category)) {
        ordered.push({ category, visible: true });
      }
    });
    return ordered;
  }, [services, groupsConfig]);

  const visibleGroups = groups.filter((group) => group.visible);
  // Si todos los grupos están ocultos desde el CMS, la sección no se muestra:
  // antes quedaba una franja con el título y la descripción pero sin tarjetas.
  const hasVisibleContent =
    services.length === 0 ||
    visibleGroups.some((group) =>
      services.some((service) => service.category === group.category)
    );

  if (!isLoading && !hasVisibleContent) return null;

  return (
    <section className="py-12 lg:py-16 bg-gray-50">
      <div className="container-wide" ref={ref}>
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={isVisible ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.8 }}
          className="text-center mb-16"
        >
          <h2 className="text-title font-serif text-gray-900 mb-6">
            {getConfigValue(configs, 'services_title', DEFAULT_TITLE)}
          </h2>
          <p className="text-gray-600 text-body max-w-2xl mx-auto">
            {getConfigValue(configs, 'services_description', DEFAULT_DESCRIPTION)}
          </p>
        </motion.div>

        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="animate-spin h-8 w-8 text-gray-400" />
            <span className="ml-3 text-gray-500">Cargando servicios...</span>
          </div>
        ) : services.length === 0 ? (
          /* Fallback services when DB is empty */
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-10">
            {FALLBACK_SERVICES.map((item, index) => (
              <ServiceCard
                key={item.name}
                name={item.name}
                description={item.description}
                icon={item.icon}
                delay={index * 0.05}
                isVisible={isVisible}
              />
            ))}
          </div>
        ) : (
          visibleGroups.map((group, groupIndex) => {
            const items = services.filter((service) => service.category === group.category);
            if (items.length === 0) return null;

            return (
              <div key={group.category} className="mb-16 last:mb-0">
                <motion.div
                  initial={{ opacity: 0, x: -20 }}
                  animate={isVisible ? { opacity: 1, x: 0 } : {}}
                  transition={{ duration: 0.6, delay: groupIndex * 0.1 }}
                  className="mb-8 flex items-center gap-4"
                >
                  <h3 className="text-subtitle font-semibold tracking-tight text-gray-900">{group.category}</h3>
                  <span className="h-px flex-1 bg-gray-200" />
                  <span className="text-label uppercase tracking-[0.25em] text-gray-400">
                    {items.length} {items.length === 1 ? 'detalle' : 'detalles'}
                  </span>
                </motion.div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-10">
                  {items.map((service, index) => (
                    <ServiceCard
                      key={service.id}
                      name={service.name}
                      description={service.description}
                      icon={service.icon}
                      imageUrl={service.image_url}
                      delay={groupIndex * 0.1 + index * 0.05}
                      isVisible={isVisible}
                    />
                  ))}
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
