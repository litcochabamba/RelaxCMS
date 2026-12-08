import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  CheckCircle2,
  Inbox,
  Loader2,
  Lock,
  Mail,
  MessageCircle,
  Phone,
  Send,
  Tag,
  Trash2,
  UserCheck,
  UserRound,
} from 'lucide-react';
import ConfirmDialog from '../common/ConfirmDialog';
import { messagesApi, type Conversation, type MessagesScope, type Thread } from '../../api/messages';
import { cn } from '../../utils/helpers';

/**
 * Bandeja de Mensajes de Contacto con chat. La usan el panel (Administrador y
 * Responsable) y Mi cuenta del cliente.
 *
 * Sondeo: solo mientras este componente está montado (la página Mensajes
 * abierta) y la pestaña del navegador visible. Al salir se cancelan y se
 * borran las consultas: no queda nada activo. Una conversación cerrada se lee
 * una sola vez, sin sondeo ni respuestas.
 */

const LIST_POLL_MS = 15_000;
const THREAD_POLL_MS = 4_000;

interface InboxPermissions {
  reply: boolean;
  close: boolean;
  remove: boolean;
  markRead: boolean;
}

const dateTime = (value: string | null) =>
  value
    ? new Date(value).toLocaleString('es-BO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
    : '';

const waLink = (phone: string | null) => {
  const digits = (phone || '').replace(/\D/g, '');
  return digits.length >= 7 ? `https://wa.me/${digits}` : null;
};

export default function MessagesInbox({
  scope,
  hotelId,
  permissions,
}: {
  scope: MessagesScope;
  hotelId?: string;
  permissions: InboxPermissions;
}) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'open' | 'closed'>('open');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const isStaff = scope === 'admin';
  const listKey = useMemo(() => ['messages', scope, hotelId ?? ''] as const, [scope, hotelId]);

  // Al salir de Mensajes no queda ninguna consulta viva ni en caché.
  useEffect(
    () => () => {
      void queryClient.cancelQueries({ queryKey: ['messages'] });
      void queryClient.cancelQueries({ queryKey: ['messageThread'] });
      queryClient.removeQueries({ queryKey: ['messages'] });
      queryClient.removeQueries({ queryKey: ['messageThread'] });
    },
    [queryClient]
  );

  const list = useQuery({
    queryKey: listKey,
    queryFn: () => messagesApi.list(scope, hotelId),
    enabled: scope === 'client' || !!hotelId,
    refetchInterval: LIST_POLL_MS,
    refetchIntervalInBackground: false,
  });

  const conversations = useMemo(() => list.data ?? [], [list.data]);
  const open = conversations.filter((item) => item.status !== 'closed');
  const closed = conversations.filter((item) => item.status === 'closed');
  const visible = tab === 'open' ? open : closed;
  const selected = conversations.find((item) => item.id === selectedId) ?? null;

  return (
    <div className="grid gap-4 lg:h-[calc(100vh-7rem)] lg:grid-cols-[minmax(280px,360px)_minmax(0,1fr)]">
      {/* Lista */}
      <section
        className={cn(
          'flex min-h-0 flex-col overflow-hidden rounded-xl border border-gray-200 bg-white',
          selected && 'hidden lg:flex'
        )}
      >
        <div className="flex border-b border-gray-200 p-2">
          {[
            { id: 'open' as const, label: 'Abiertos', count: open.length },
            { id: 'closed' as const, label: 'Cerrados', count: closed.length },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                'flex-1 rounded-lg px-3 py-2 text-label transition-colors',
                tab === item.id
                  ? 'bg-[var(--brand-accent)] text-[var(--brand-secondary)]'
                  : 'text-gray-500 hover:text-gray-900'
              )}
            >
              {item.label} <span className="opacity-70">({item.count})</span>
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {list.isLoading ? (
            <div className="flex items-center justify-center py-16 text-gray-500">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : list.error ? (
            <p className="p-6 text-label text-red-600">{(list.error as Error).message}</p>
          ) : visible.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-16 text-center text-gray-500">
              <Inbox className="mb-3 h-8 w-8" />
              <p className="text-label">
                {tab === 'open'
                  ? isStaff
                    ? 'No hay mensajes abiertos.'
                    : 'No tenés mensajes abiertos. Escribinos desde Contacto con tu sesión iniciada.'
                  : 'No hay mensajes cerrados.'}
              </p>
            </div>
          ) : (
            <ul>
              {visible.map((item) => (
                <ConversationItem
                  key={item.id}
                  item={item}
                  active={item.id === selectedId}
                  unread={isStaff && item.status === 'pending'}
                  onSelect={() => setSelectedId(item.id)}
                />
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Conversación */}
      <section
        className={cn(
          'flex min-h-[60vh] flex-col overflow-hidden rounded-xl border border-gray-200 bg-white lg:min-h-0',
          !selected && 'hidden lg:flex'
        )}
      >
        {selected ? (
          <ThreadView
            key={selected.id}
            scope={scope}
            summary={selected}
            permissions={permissions}
            listKey={listKey}
            onBack={() => setSelectedId(null)}
            onRemoved={() => setSelectedId(null)}
          />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-gray-500">
            <MessageCircle className="mb-3 h-10 w-10" />
            <p className="text-label">Elegí un mensaje para ver la conversación.</p>
          </div>
        )}
      </section>
    </div>
  );
}

function ConversationItem({
  item,
  active,
  unread,
  onSelect,
}: {
  item: Conversation;
  active: boolean;
  unread: boolean;
  onSelect: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        aria-current={active ? 'true' : undefined}
        className={cn(
          'w-full border-b border-l-2 border-b-gray-100 px-4 py-3 text-left transition-colors',
          active ? 'border-l-[var(--brand-accent)] bg-gray-50' : 'border-l-transparent hover:bg-gray-50'
        )}
      >
        <div className="flex items-center gap-2">
          {unread && <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--brand-accent)]" aria-label="Sin leer" />}
          <p className={cn('min-w-0 flex-1 truncate text-label text-gray-900', unread && 'font-semibold')}>{item.name}</p>
          <span className="shrink-0 text-label text-gray-500">{dateTime(item.updated_at || item.created_at)}</span>
        </div>
        <p className="mt-1 truncate text-label text-gray-500">{item.message}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Badge Icon={item.registered ? UserCheck : UserRound}>{item.registered ? 'Registrado' : 'Visitante'}</Badge>
          {item.source === 'promotion' && <Badge Icon={Tag}>Promoción</Badge>}
          {item.replies > 0 && <Badge Icon={MessageCircle}>{item.replies}</Badge>}
        </div>
      </button>
    </li>
  );
}

function Badge({ Icon, children }: { Icon: typeof Tag; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-label text-gray-600">
      <Icon className="h-3 w-3" />
      {children}
    </span>
  );
}

function ThreadView({
  scope,
  summary,
  permissions,
  listKey,
  onBack,
  onRemoved,
}: {
  scope: MessagesScope;
  summary: Conversation;
  permissions: InboxPermissions;
  listKey: readonly unknown[];
  onBack: () => void;
  onRemoved: () => void;
}) {
  const queryClient = useQueryClient();
  const isStaff = scope === 'admin';
  const [draft, setDraft] = useState('');
  const [confirm, setConfirm] = useState<'close' | 'remove' | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const threadKey = ['messageThread', scope, summary.id];
  const wasClosed = summary.status === 'closed';
  // Sin cuenta nadie puede sumar mensajes: todo lo que hay ya vino en la lista,
  // así que no se pide la conversación ni se hace polling.
  const isVisitor = !summary.registered;

  const thread = useQuery({
    queryKey: threadKey,
    queryFn: () => messagesApi.thread(scope, summary.id),
    enabled: !isVisitor,
    retry: 1,
    // Cerrada: se lee una vez y nada más. Abierta: chat activo.
    staleTime: wasClosed ? Infinity : 0,
    refetchInterval: (query) =>
      wasClosed || (query.state.data as Thread | undefined)?.conversation.status === 'closed' ? false : THREAD_POLL_MS,
    refetchIntervalInBackground: false,
  });

  const conversation = thread.data?.conversation ?? summary;
  const messages = thread.data?.messages ?? [];
  const isClosed = conversation.status === 'closed';

  // El panel marca como leído lo pendiente al abrirlo.
  useEffect(() => {
    if (!isStaff || !permissions.markRead || summary.status !== 'pending') return;
    messagesApi
      .markRead(summary.id)
      .then(() => queryClient.invalidateQueries({ queryKey: listKey }))
      .catch(() => undefined);
  }, [isStaff, permissions.markRead, summary.id, summary.status, queryClient, listKey]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  const reply = useMutation({
    mutationFn: (body: string) => messagesApi.reply(scope, summary.id, body),
    onSuccess: () => {
      setDraft('');
      void queryClient.invalidateQueries({ queryKey: threadKey });
      void queryClient.invalidateQueries({ queryKey: listKey });
    },
    onError: (error) => toast.error((error as Error).message),
  });

  const close = useMutation({
    mutationFn: () => messagesApi.close(scope, summary.id),
    onSuccess: () => {
      setConfirm(null);
      toast.success('Conversación cerrada');
      void queryClient.invalidateQueries({ queryKey: threadKey });
      void queryClient.invalidateQueries({ queryKey: listKey });
    },
    onError: (error) => toast.error((error as Error).message),
  });

  const remove = useMutation({
    mutationFn: () => messagesApi.remove(summary.id),
    onSuccess: () => {
      setConfirm(null);
      toast.success('Mensaje eliminado');
      queryClient.removeQueries({ queryKey: threadKey });
      void queryClient.invalidateQueries({ queryKey: listKey });
      onRemoved();
    },
    onError: (error) => toast.error((error as Error).message),
  });

  const send = () => {
    const body = draft.trim();
    if (body && !reply.isPending) reply.mutate(body);
  };

  const whatsapp = waLink(conversation.phone);
  // Desde el lado del cliente, sus mensajes van a la derecha; en el panel, los del hotel.
  const mine = (author: 'client' | 'staff') => (isStaff ? author === 'staff' : author === 'client');

  return (
    <>
      <header className="flex flex-wrap items-start gap-3 border-b border-gray-200 px-4 py-3 sm:px-5">
        <button
          type="button"
          onClick={onBack}
          className="rounded-lg p-1.5 text-gray-500 hover:text-gray-900 lg:hidden"
          aria-label="Volver a la lista"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate font-serif text-subtitle text-gray-900">
            {isStaff ? conversation.name : conversation.source === 'promotion' ? 'Consulta de promoción' : 'Mensaje de contacto'}
          </p>
          {isStaff && (
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-label text-gray-500">
              <span className="inline-flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5" /> {conversation.email}
              </span>
              {conversation.phone && (
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5" /> {conversation.phone}
                </span>
              )}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isStaff && whatsapp && (
            <a
              href={whatsapp}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-label text-gray-700 hover:text-gray-900"
            >
              <MessageCircle className="h-4 w-4" /> WhatsApp
            </a>
          )}
          {permissions.close && !isClosed && (
            <button
              type="button"
              onClick={() => setConfirm('close')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[color-mix(in_srgb,var(--brand-accent)_45%,transparent)] px-3 py-2 text-label text-[var(--brand-accent)] hover:brightness-110"
            >
              <CheckCircle2 className="h-4 w-4" /> Cerrar mensaje
            </button>
          )}
          {isStaff && permissions.remove && (
            <button
              type="button"
              onClick={() => setConfirm('remove')}
              title="Eliminar mensaje"
              className="rounded-lg p-2 text-gray-500 hover:bg-red-50 hover:text-red-600"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </header>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-5 sm:px-5">
        <Bubble
          mine={mine('client')}
          author={isStaff ? conversation.name : 'Vos'}
          body={conversation.message}
          at={conversation.created_at}
        />
        {messages.map((message) => (
          <Bubble
            key={message.id}
            mine={mine(message.author)}
            author={
              message.author === 'staff'
                ? isStaff
                  ? message.author_name || 'Hotel'
                  : 'Hotel'
                : isStaff
                  ? conversation.name
                  : 'Vos'
            }
            body={message.body}
            at={message.created_at}
          />
        ))}
        {thread.isLoading && (
          <div className="flex justify-center py-4 text-gray-500">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        )}
        {thread.isError && !thread.data && (
          <p className="py-4 text-center text-label text-red-500">{(thread.error as Error).message}</p>
        )}
        <div ref={bottomRef} />
      </div>

      <footer className="border-t border-gray-200 p-3 sm:p-4">
        {isClosed ? (
          <p className="flex items-center gap-2 text-label text-gray-500">
            <Lock className="h-4 w-4 shrink-0" />
            Conversación cerrada{conversation.closed_at ? ` el ${dateTime(conversation.closed_at)}` : ''}. Ya no recibe mensajes.
          </p>
        ) : !conversation.registered ? (
          <p className="flex items-center gap-2 text-label text-gray-500">
            <UserRound className="h-4 w-4 shrink-0" />
            Escribió sin cuenta: la respuesta va por WhatsApp{conversation.phone ? '' : ' o correo'}.
          </p>
        ) : permissions.reply ? (
          <form
            className="flex items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              send();
            }}
          >
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  send();
                }
              }}
              rows={2}
              maxLength={2000}
              placeholder="Escribí una respuesta… (Enter envía, Shift+Enter salto de línea)"
              className="min-h-[3rem] flex-1 resize-none rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-body text-gray-900 placeholder:text-gray-500 focus:border-[var(--brand-accent)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!draft.trim() || reply.isPending}
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-[var(--brand-accent)] px-4 text-label font-semibold text-[var(--brand-secondary)] transition-all hover:brightness-110 disabled:opacity-40"
            >
              {reply.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              <span className="hidden sm:inline">Enviar</span>
            </button>
          </form>
        ) : (
          <p className="text-label text-gray-500">Tu rol puede ver este mensaje, pero no responderlo.</p>
        )}
      </footer>

      <ConfirmDialog
        open={confirm === 'close'}
        title="¿Cerrar este mensaje?"
        description="La conversación queda como resuelta: no admite respuestas nuevas ni se sigue actualizando."
        confirmLabel="Cerrar mensaje"
        busy={close.isPending}
        onConfirm={() => close.mutate()}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'remove'}
        title="¿Eliminar este mensaje?"
        description="Se borra el mensaje y toda su conversación. No se puede deshacer."
        confirmLabel="Eliminar"
        busy={remove.isPending}
        onConfirm={() => remove.mutate()}
        onCancel={() => setConfirm(null)}
      />
    </>
  );
}

function Bubble({ mine, author, body, at }: { mine: boolean; author: string; body: string; at: string }) {
  return (
    <div className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
      <div
        className={cn(
          'max-w-[85%] rounded-2xl px-4 py-2.5 sm:max-w-[70%]',
          mine
            ? 'rounded-br-md bg-[color-mix(in_srgb,var(--brand-accent)_22%,transparent)] text-gray-900'
            : 'rounded-bl-md bg-gray-100 text-gray-900'
        )}
      >
        <p className={cn('text-label', mine ? 'text-[var(--brand-accent)]' : 'text-gray-500')}>{author}</p>
        <p className="mt-0.5 whitespace-pre-wrap break-words text-body">{body}</p>
        <p className="mt-1 text-right text-label text-gray-500">{dateTime(at)}</p>
      </div>
    </div>
  );
}
