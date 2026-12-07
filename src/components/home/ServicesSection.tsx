import { motion } from 'framer-motion';
import { useIntersectionObserver } from '../../hooks/useUtils';
import { useHotels, useServices, useHotelConfig } from '../../hooks/useQueries';
import { Loader2 } from 'lucide-react';
import { getServiceIcon } from '../../utils/serviceIcons';
import Media from '../common/Media';
import { serviceImage } from '../../utils/serviceImages';
import type { Service, Hotel } from '../../types';

const DEFAULT_TITLE = 'Servicios del hotel';
const DEFAULT_DESCRIPTION =
  'Todo lo que necesitas para una estancia perfecta. Disfruta de nuestras instalaciones y servicios diseñados para tu comodidad.';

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
// servicio tiene foto o video, ocupa el ancho de la card y el texto va debajo.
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
        <div className="-mx-6 -mt-9 mb-4 aspect-[16/9] overflow-hidden rounded-t-2xl bg-gray-100">
          <Media
            src={imageUrl}
            alt={name}
            className="transition-transform duration-500 group-hover:scale-[1.03]"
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

  // Sin servicios activos la sección no se muestra (antes salían servicios de
  // ejemplo que el hotel no tiene).
  if (!isLoading && services.length === 0) return null;

  return (
    <section className="py-12 lg:py-16 bg-white">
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
        ) : (
          // Sin grupos: una sola lista en el orden del panel (la consulta ya
          // ordena por `order` y trae solo los servicios activos).
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-10">
            {services.map((service, index) => (
              <ServiceCard
                key={service.id}
                name={service.name}
                description={service.description}
                icon={service.icon}
                imageUrl={serviceImage(service)}
                delay={index * 0.05}
                isVisible={isVisible}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
