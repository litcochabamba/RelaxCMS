import { useState } from 'react';
import toast from 'react-hot-toast';
import { useHotels, useReservations, useSetReservationStatus, useDeleteReservation } from '../../../hooks/useQueries';
import { useSectionPermissions } from '../../../hooks/usePermissions';
import { Mail, XCircle, Phone, Check, CheckCheck, Trash2 } from 'lucide-react';
import ConfirmDialog from '../../../components/common/ConfirmDialog';
import { DataSection } from '../shared/DataSection';
import DetailModal, { Field, Panel, modalButton } from '../shared/DetailModal';
import { formatDateTime, formatReservationDate } from '../shared/format';

type Status = 'pending' | 'confirmed' | 'cancelled' | 'completed';

const RESERVATION_STATUS: Record<string, { label: string; className: string }> = {
  pending: { label: 'Pendiente', className: 'bg-yellow-100 text-yellow-800' },
  confirmed: { label: 'Confirmada', className: 'bg-green-100 text-green-800' },
  cancelled: { label: 'Cancelada', className: 'bg-red-100 text-red-700' },
  completed: { label: 'Completada', className: 'bg-gray-100 text-gray-700' },
};

function StatusBadge({ status }: { status: string }) {
  const badge = RESERVATION_STATUS[status] || { label: status, className: 'bg-gray-100 text-gray-800' };
  return <span className={`px-2 py-1 rounded-full text-label ${badge.className}`}>{badge.label}</span>;
}

const guests = (item: any) =>
  `${item.adults || 1} adultos${item.children_count ? ` · ${item.children_count} niños` : ''}`;

// Reservas: solicitudes del formulario público, vinculadas a la cuenta del
// cliente cuando la hizo con sesión iniciada. La tabla es solo la lista; confirmar,
// cancelar o eliminar se hace desde el detalle de cada fila.
//
// Qué se puede hacer según el estado (el servidor lo vuelve a comprobar):
//   pendiente  → confirmar o cancelar
//   confirmada → marcar como completada o cancelar
//   cancelada / completada → solo eliminar
export default function ReservationsSection() {
  const perm = useSectionPermissions();
  const { data: hotels } = useHotels();
  const selectedHotelId = hotels?.[0]?.id;
  const { data: reservations, isLoading, error } = useReservations(selectedHotelId || '');
  const setStatus = useSetReservationStatus();
  const deleteReservation = useDeleteReservation();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'cancel' | 'delete' | null>(null);

  const selected = ((reservations || []) as any[]).find((item) => item.id === selectedId) || null;
  const status = (selected?.status || '') as Status | '';
  const busy = setStatus.isPending || deleteReservation.isPending;

  const close = () => {
    if (busy) return;
    setConfirm(null);
    setSelectedId(null);
  };

  const changeStatus = async (next: Exclude<Status, 'pending'>) => {
    if (!selected) return;
    try {
      await setStatus.mutateAsync({ id: selected.id, status: next });
      setConfirm(null);
      toast.success(
        next === 'confirmed' ? 'Reserva confirmada' : next === 'cancelled' ? 'Reserva cancelada' : 'Reserva marcada como completada'
      );
    } catch (mutationError) {
      setConfirm(null);
      toast.error(mutationError instanceof Error ? mutationError.message : 'No se pudo actualizar la reserva');
    }
  };

  const remove = async () => {
    if (!selected) return;
    try {
      await deleteReservation.mutateAsync(selected.id);
      setConfirm(null);
      setSelectedId(null);
      toast.success('Reserva eliminada');
    } catch (mutationError) {
      setConfirm(null);
      toast.error(mutationError instanceof Error ? mutationError.message : 'No se pudo eliminar la reserva');
    }
  };

  const canCancel = perm.edit && (status === 'pending' || status === 'confirmed');
  const canConfirm = perm.edit && status === 'pending';
  const canComplete = perm.edit && status === 'confirmed';
  const canDelete = perm.delete && (status === 'cancelled' || status === 'completed');

  return (
    <>
      <DataSection
        title="Reservas"
        isLoading={isLoading}
        error={error}
        data={reservations || []}
        hideActions
        onRowClick={(item: any) => setSelectedId(item.id)}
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
                <p className="mt-0.5 text-label text-gray-500">{guests(item)}</p>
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
                <p className="line-clamp-2 max-w-[14rem] text-label leading-relaxed text-gray-600">{item.message}</p>
              ) : (
                <span className="text-gray-300">—</span>
              ),
          },
          { key: 'status', label: 'Estado', render: (item: any) => <StatusBadge status={item.status} /> },
        ]}
        emptyMessage="No hay reservas registradas"
        emptyHint="Las solicitudes del formulario público de la web aparecen acá."
      />

      <DetailModal
        open={Boolean(selected)}
        title={selected?.guest_name || 'Reserva'}
        subtitle={selected ? `Solicitada el ${formatDateTime(selected.created_at)}` : undefined}
        badge={selected ? <StatusBadge status={selected.status} /> : null}
        suspendEscape={confirm !== null}
        onClose={close}
        footer={
          <>
            {canDelete && (
              <button type="button" className={modalButton.dangerSoft} onClick={() => setConfirm('delete')} disabled={busy}>
                <Trash2 className="h-4 w-4" /> Eliminar
              </button>
            )}
            {canCancel && (
              <button type="button" className={modalButton.dangerSoft} onClick={() => setConfirm('cancel')} disabled={busy}>
                <XCircle className="h-4 w-4" /> Cancelar reserva
              </button>
            )}
            {canConfirm && (
              <button type="button" className={modalButton.primary} onClick={() => void changeStatus('confirmed')} disabled={busy}>
                <Check className="h-4 w-4" /> Confirmar
              </button>
            )}
            {canComplete && (
              <button type="button" className={modalButton.primary} onClick={() => void changeStatus('completed')} disabled={busy}>
                <CheckCheck className="h-4 w-4" /> Marcar completada
              </button>
            )}
            <button type="button" className={modalButton.neutral} onClick={close}>
              Cerrar
            </button>
          </>
        }
      >
        {selected && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Panel title="Huésped">
                <div className="space-y-3">
                  <Field label="Nombre">
                    {selected.guest_name}
                    {selected.cliente_id ? (
                      <span className="ml-2 rounded-full bg-blue-50 px-2 py-0.5 text-label uppercase tracking-wider text-blue-700">
                        Cuenta de cliente
                      </span>
                    ) : null}
                  </Field>
                  <Field label="Celular">{selected.guest_phone || '—'}</Field>
                  <Field label="Correo">
                    {selected.guest_email ? (
                      <a href={`mailto:${selected.guest_email}`} className="hover:underline">
                        {selected.guest_email}
                      </a>
                    ) : (
                      '—'
                    )}
                  </Field>
                </div>
              </Panel>
              <Panel title="Estancia">
                <div className="space-y-3">
                  <Field label="Habitación">{selected.room_type}</Field>
                  <Field label="Huéspedes">{guests(selected)}</Field>
                  <Field label="Fechas">
                    {formatReservationDate(selected.check_in)} → {formatReservationDate(selected.check_out)}
                  </Field>
                </div>
              </Panel>
            </div>
            <Panel title="Mensaje">
              {selected.message ? (
                <p className="whitespace-pre-wrap break-words text-body leading-relaxed text-gray-900">{selected.message}</p>
              ) : (
                <p className="text-body text-gray-400">Sin mensaje.</p>
              )}
            </Panel>
            {(status === 'pending' || status === 'confirmed') && perm.delete && (
              <p className="text-label text-gray-500">Para eliminar esta reserva, primero cancélala.</p>
            )}
          </>
        )}
      </DetailModal>

      <ConfirmDialog
        open={confirm === 'cancel'}
        title="Cancelar reserva"
        description={`¿Cancelar la reserva de ${selected?.guest_name || 'este huésped'}? La habitación vuelve a quedar libre y ya no se podrá confirmar de nuevo.`}
        confirmLabel="Cancelar reserva"
        cancelLabel="Volver"
        confirmIcon={<XCircle className="h-4 w-4" />}
        busy={setStatus.isPending}
        onConfirm={() => void changeStatus('cancelled')}
        onCancel={() => {
          if (!busy) setConfirm(null);
        }}
      />
      <ConfirmDialog
        open={confirm === 'delete'}
        title="Eliminar reserva"
        description={`¿Eliminar la reserva de ${selected?.guest_name || 'este huésped'}? Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar reserva"
        busy={deleteReservation.isPending}
        onConfirm={() => void remove()}
        onCancel={() => {
          if (!busy) setConfirm(null);
        }}
      />
    </>
  );
}
