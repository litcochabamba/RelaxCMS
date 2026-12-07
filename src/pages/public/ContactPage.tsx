import ContactSection from '../../components/home/ContactSection';
import PageHeader from '../../components/layout/PageHeader';
import { useHotelConfig, useHotels } from '../../hooks/useQueries';
import { useHotelDataStore } from '../../store/hotelStore';

export default function ContactPage() {
  const { hotelId: storeHotelId } = useHotelDataStore();
  const { data: hotels } = useHotels();
  const hotelId = (Array.isArray(hotels) ? hotels[0]?.id : undefined) || storeHotelId || '';
  const { data: configsData = [] } = useHotelConfig(hotelId);
  const configs = (Array.isArray(configsData) ? configsData : []) as Array<{ key: string; value: string }>;
  const value = (key: string, fallback: string) =>
    configs.find((config) => config.key === key)?.value?.trim() || fallback;

  // El título del panel puede traer saltos de línea; en la cabecera va en una sola línea.
  const title = value('contact_title', 'Consulta sin compromiso').replace(/<br\s*\/?>|\n/g, ' ').replace(/\s+/g, ' ');
  const description = value(
    'contact_description',
    'Estamos aquí para ayudarte. Envíanos un mensaje y te responderemos lo antes posible.'
  );

  return (
    <div className="min-h-screen bg-white">
      <PageHeader
        title={title}
        description={description}
        imageKey="contact_header_image"
        next={{ to: '/', label: 'Volver al inicio', ring: 'VOLVER AL INICIO · VOLVER AL INICIO · ' }}
      />
      <div className="mt-14">
        <ContactSection hideIntro />
      </div>
    </div>
  );
}
