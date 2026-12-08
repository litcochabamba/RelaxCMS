import MessagesInbox from '../../../components/messages/MessagesInbox';
import { useHotels } from '../../../hooks/useQueries';
import { useSectionPermissions } from '../../../hooks/usePermissions';
import type { Hotel } from '../../../types';

/**
 * Operación › Mensajes: lo que llega desde Contacto (y las consultas de
 * promociones). Responder = Crear · Cerrar y marcar leído = Editar.
 */
export default function MessagesSection() {
  const { data: hotels } = useHotels();
  const hotelId = ((Array.isArray(hotels) ? hotels[0] : undefined) as Hotel | undefined)?.id || '';
  const perm = useSectionPermissions();

  return (
    <MessagesInbox
      scope="admin"
      hotelId={hotelId}
      permissions={{ reply: perm.create, close: perm.edit, markRead: perm.edit, remove: perm.delete }}
    />
  );
}
