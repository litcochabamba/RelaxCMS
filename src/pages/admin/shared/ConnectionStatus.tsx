import { useCallback, useEffect, useState } from 'react';

type ConnectionState = 'checking' | 'online' | 'offline';

const RECHECK_MS = 5 * 60 * 1000;

const LABELS: Record<ConnectionState, string> = {
  checking: 'Verificando…',
  online: 'Conectado',
  offline: 'Sin conexión',
};

const DOT: Record<ConnectionState, string> = {
  checking: 'bg-amber-400 animate-pulse',
  online: 'bg-green-500',
  offline: 'bg-red-500',
};

/**
 * Indicador de conexión con el servidor para la barra superior del panel.
 *
 * Hace una consulta mínima a una tabla real con la clave pública (la misma que
 * usa el sitio) y sólo muestra «Conectado» o «Sin conexión»: no expone el
 * proveedor, el proyecto ni la lista de tablas. Se verifica al abrir el panel,
 * cada 5 minutos si la pestaña está visible, y al pulsarlo.
 */
export default function ConnectionStatus() {
  const [state, setState] = useState<ConnectionState>('checking');
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);

  const check = useCallback(async (manual: boolean) => {
    if (!manual && document.hidden) return;
    if (manual) setState('checking');

    const url = import.meta.env.VITE_SUPABASE_URL || '';
    const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';
    if (!url || !key) {
      setState('offline');
      setCheckedAt(new Date());
      return;
    }

    try {
      // Se consulta una tabla real: la raíz de la API responde 401 con la clave
      // pública aunque todo esté bien, y daba un falso «Sin conexión».
      const response = await fetch(`${url}/rest/v1/hoteles?select=id&limit=1`, {
        // Las claves sb_publishable_… no son JWT: van solo en `apikey`.
        headers: { apikey: key },
      });
      setState(response.ok ? 'online' : 'offline');
    } catch {
      setState('offline');
    }
    setCheckedAt(new Date());
  }, []);

  useEffect(() => {
    void check(true);
    const timer = window.setInterval(() => void check(false), RECHECK_MS);
    return () => window.clearInterval(timer);
  }, [check]);

  const time = checkedAt
    ? checkedAt.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })
    : null;
  const title =
    state === 'checking'
      ? 'Verificando la conexión…'
      : `${state === 'online' ? 'Servidor conectado' : 'Sin conexión con el servidor'}${
          time ? ` · verificado a las ${time}` : ''
        }. Pulsa para verificar de nuevo.`;

  return (
    <button
      type="button"
      onClick={() => void check(true)}
      title={title}
      aria-label={`${LABELS[state]}. Pulsa para verificar de nuevo.`}
      className="inline-flex items-center gap-2 rounded-full border border-gray-300 bg-white px-3 py-1.5 text-label font-medium text-gray-700 transition-colors hover:border-gray-400"
    >
      <span className={`h-2 w-2 rounded-full ${DOT[state]}`} />
      <span className="hidden sm:inline">{LABELS[state]}</span>
    </button>
  );
}
