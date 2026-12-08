import { useHotels, useDashboardStats } from '../../../hooks/useQueries';
import type { Hotel } from '../../../types';
import { Loader2 } from 'lucide-react';

function relativeTime(value: string | null) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const minutes = Math.floor((Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return 'Ahora';
  if (minutes < 60) return `Hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Hace ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Ayer';
  if (days < 7) return `Hace ${days} días`;
  return date.toLocaleDateString('es-BO', { day: '2-digit', month: 'short' });
}

export default function DashboardOverview() {
  const { data: hotels } = useHotels();
  const hotel = (Array.isArray(hotels) ? hotels[0] : undefined) as Hotel | undefined;
  const hotelId = hotel?.id || '';
  const { data: stats, isLoading } = useDashboardStats(hotelId);

  const cards = [
    {
      label: 'Unidades',
      value: stats?.units ?? 0,
      detail: `${stats?.rooms ?? 0} habitaciones · ${stats?.departments ?? 0} departamentos`,
      color: 'bg-green-500',
    },
    { label: 'Reservas', value: stats?.reservations ?? 0, detail: `${stats?.reservationsMonth ?? 0} este mes`, color: 'bg-purple-500' },
    { label: 'Comentarios pendientes', value: stats?.pendingComments ?? 0, detail: `${stats?.approvedComments ?? 0} aprobados`, color: 'bg-orange-500' },
    { label: 'Atractivos', value: stats?.attractions ?? 0, detail: `${stats?.activeAttractions ?? 0} activos`, color: 'bg-blue-500' },
  ];

  const dotColor = (type: string) =>
    type === 'reservation' ? 'bg-green-500' : type === 'comment' ? 'bg-yellow-500' : 'bg-blue-500';

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {cards.map((card) => (
          <div key={card.label} className="bg-white rounded-xl p-6 border border-gray-200">
            <div className="flex items-center justify-between mb-3">
              <span className="text-label text-gray-500">{card.label}</span>
              <span className={`w-2 h-2 rounded-full ${card.color}`} />
            </div>
            {isLoading ? (
              <div className="h-9 flex items-center text-gray-400">
                <Loader2 className="w-5 h-5 animate-spin" />
              </div>
            ) : (
              <p className="text-subtitle font-bold text-[var(--brand-accent)]">{card.value}</p>
            )}
            <p className="text-label text-gray-500 mt-1">{card.detail}</p>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-gray-200">
        <div className="p-6 border-b border-gray-100">
          <h3 className="text-subtitle font-serif text-gray-900">Actividad Reciente</h3>
        </div>
        {isLoading ? (
          <div className="flex items-center justify-center py-10 text-gray-400">
            <Loader2 className="w-5 h-5 animate-spin" />
          </div>
        ) : stats && stats.activity.length > 0 ? (
          <div className="divide-y divide-gray-200/60">
            {stats.activity.map((item, index) => (
              <div key={`${item.type}-${index}`} className="p-4 flex items-center gap-4">
                <div className={`w-2 h-2 rounded-full ${dotColor(item.type)}`} />
                <div className="flex-1">
                  <p className="text-label text-gray-900">{item.text}</p>
                  <p className="text-label text-gray-500 mt-0.5">{relativeTime(item.date)}</p>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="p-6 text-label text-gray-500">Todavía no hay reservas, comentarios ni consultas registradas.</p>
        )}
      </div>
    </div>
  );
}
