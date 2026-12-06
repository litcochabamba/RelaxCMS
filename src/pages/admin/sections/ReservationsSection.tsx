import toast from 'react-hot-toast';
import { useHotels, useReservations, useSetReservationStatus } from '../../../hooks/useQueries';
import { Mail, XCircle, Phone, Check } from 'lucide-react';
import { DataSection } from '../shared/DataSection';
import { formatReservationDate } from '../shared/format';

const RESERVATION_STATUS: Record<string, { label: string; className: string }> = {
  pending: { label: 'Pendiente', className: 'bg-yellow-100 text-yellow-800' },
  confirmed: { label: 'Confirmada', className: 'bg-green-100 text-green-800' },
  cancelled: { label: 'Cancelada', className: 'bg-red-100 text-red-700' },
  completed: { label: 'Completada', className: 'bg-gray-100 text-gray-700' },
};

// Reservas: solicitudes del formulario público, vinculadas a la cuenta del
// cliente cuando la hizo con sesión iniciada.
export default function ReservationsSection() {
  const { data: hotels } = useHotels();
  const selectedHotelId = hotels?.[0]?.id;
  const { data: reservations, isLoading, error } = useReservations(selectedHotelId || '');
  const setStatus = useSetReservationStatus();

  const changeStatus = (id: string, status: 'confirmed' | 'cancelled' | 'completed') => {
    setStatus.mutate(
      { id, status },
      {
        onSuccess: () =>
          toast.success(
            status === 'confirmed'
              ? 'Reserva confirmada'
              : status === 'cancelled'
                ? 'Reserva cancelada'
                : 'Reserva marcada como completada'
          ),
        onError: (mutationError) =>
          toast.error(
            mutationError instanceof Error
              ? mutationError.message
              : 'No se pudo actualizar la reserva'
          ),
      }
    );
  };

  return (
    <DataSection
      title="Reservas"
      isLoading={isLoading}
      error={error}
      data={reservations || []}
      columns={[
        {
          key: 'guest_name',
          label: 'Huésped',
          render: (item: any) => (
            <div>
              <p className="font-medium text-gray-900">{item.guest_name}</p>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-label text-gray-500">
                <span className="inline-flex items-center gap-1">
                  <Phone className="w-3 h-3" /> {item.guest_phone}
                </span>
                {item.guest_email ? (
                  <span className="inline-flex items-center gap-1">
                    <Mail className="w-3 h-3" /> {item.guest_email}
                  </span>
                ) : null}
                {item.cliente_id ? (
                  <span className="rounded-full bg-blue-50 px-2 py-0.5 text-label uppercase tracking-wider text-blue-700">
                    Cuenta de cliente
                  </span>
                ) : null}
              </p>
            </div>
          ),
        },
        {
          key: 'room_type',
          label: 'Habitación',
          render: (item: any) => (
            <div>
              <p className="text-gray-900">{item.room_type}</p>
              <p className="mt-0.5 text-label text-gray-500">
                {item.adults || 1} adultos{item.children_count ? ` · ${item.children_count} niños` : ''}
              </p>
            </div>
          ),
        },
        {
          key: 'check_in',
          label: 'Fechas',
          render: (item: any) => (
            <div className="whitespace-nowrap">
              <p className="text-gray-900">{formatReservationDate(item.check_in)}</p>
              <p className="mt-0.5 text-label text-gray-500">hasta {formatReservationDate(item.check_out)}</p>
            </div>
          ),
        },
        {
          key: 'message',
          label: 'Mensaje',
          render: (item: any) =>
            item.message ? (
              <p className="max-w-[14rem] text-label leading-relaxed text-gray-600">{item.message}</p>
            ) : (
              <span className="text-gray-300">—</span>
            ),
        },
        {
          key: 'status',
          label: 'Estado',
          render: (item: any) => {
            const badge = RESERVATION_STATUS[item.status] || {
              label: item.status,
              className: 'bg-gray-100 text-gray-800',
            };
            return (
              <span className={`px-2 py-1 rounded-full text-label ${badge.className}`}>{badge.label}</span>
            );
          },
        },
      ]}
      rowActions={(item: any) => (
        <>
          {item.status !== 'confirmed' && item.status !== 'completed' && (
            <button
              type="button"
              onClick={() => changeStatus(item.id, 'confirmed')}
              disabled={setStatus.isPending}
              title="Confirmar reserva"
              className="p-2 text-gray-400 hover:text-green-600 hover:bg-green-50 rounded-lg transition-colors disabled:opacity-40"
            >
              <Check className="w-4 h-4" />
            </button>
          )}
          {item.status !== 'cancelled' && (
            <button
              type="button"
              onClick={() => changeStatus(item.id, 'cancelled')}
              disabled={setStatus.isPending}
              title="Cancelar reserva"
              className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-40"
            >
              <XCircle className="w-4 h-4" />
            </button>
          )}
        </>
      )}
      emptyMessage="No hay reservas registradas"
      emptyHint="Las solicitudes del formulario público de la web aparecen acá."
    />
  );
}
