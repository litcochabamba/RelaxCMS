import { useCallback, useEffect, useRef, useState } from 'react';

declare global {
  interface Window {
    turnstile?: {
      render: (
        element: HTMLElement,
        options: {
          sitekey: string;
          callback?: (token: string) => void;
          'error-callback'?: (code: string) => boolean | void;
          'expired-callback'?: () => void;
          'timeout-callback'?: () => void;
          theme?: 'light' | 'dark' | 'auto';
          retry?: 'auto' | 'never';
          'retry-interval'?: number;
          'refresh-expired'?: 'auto' | 'manual' | 'never';
        }
      ) => string;
      remove: (widgetId: string) => void;
      reset: (widgetId?: string) => void;
    };
  }
}

const SCRIPT_ID = 'cf-turnstile-script';
const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

/** Reintentos automáticos antes de pedirle al visitante que reintente a mano. */
const MAX_AUTO_RETRIES = 3;

let scriptPromise: Promise<void> | null = null;

function loadTurnstileScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise<void>((resolve, reject) => {
    const fail = () => {
      // Se permite volver a intentar la carga más adelante.
      scriptPromise = null;
      document.getElementById(SCRIPT_ID)?.remove();
      reject(new Error('turnstile'));
    };
    const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', fail);
      return;
    }
    const script = document.createElement('script');
    script.id = SCRIPT_ID;
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return scriptPromise;
}

type Status = 'loading' | 'verifying' | 'verified' | 'failed';

interface TurnstileWidgetProps {
  siteKey: string;
  onToken: (token: string) => void;
  /** Cambiarlo pide un token nuevo (los tokens son de un solo uso). */
  resetKey?: number;
  /** Fondo sobre el que se dibuja: 'dark' usa el widget oscuro y textos claros. */
  tone?: 'light' | 'dark';
}

/**
 * Captcha de Cloudflare Turnstile para el login y el registro.
 *
 * Los errores del lado del cliente (familias 300xxx / 600xxx) son transitorios
 * según Cloudflare: el widget se reinicia solo unas veces con espera creciente y,
 * si sigue fallando, muestra un botón para reintentar en vez de quedar trabado.
 * Sin clave pública no renderiza nada; la decisión de aceptar o no el ingreso
 * sin captcha se toma siempre en el servidor.
 */
export default function TurnstileWidget({ siteKey, onToken, resetKey = 0, tone = 'light' }: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const failuresRef = useRef(0);
  const retryTimerRef = useRef<number | null>(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;

  const [status, setStatus] = useState<Status>('loading');
  const [attempt, setAttempt] = useState(0);

  const clearRetryTimer = () => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  };

  const removeWidget = () => {
    clearRetryTimer();
    if (widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.remove(widgetIdRef.current);
      } catch {
        /* el widget ya no existe */
      }
    }
    widgetIdRef.current = null;
  };

  useEffect(() => {
    if (!siteKey) return;
    let cancelled = false;
    failuresRef.current = 0;
    setStatus('loading');
    onTokenRef.current('');

    loadTurnstileScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return;
        removeWidget();
        containerRef.current.innerHTML = '';
        setStatus('verifying');
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme: tone,
          // Los reintentos los controla este componente (con espera creciente).
          retry: 'never',
          'refresh-expired': 'auto',
          callback: (token: string) => {
            failuresRef.current = 0;
            setStatus('verified');
            onTokenRef.current(token);
          },
          'expired-callback': () => {
            // Turnstile renueva el token solo ('refresh-expired': 'auto').
            setStatus('verifying');
            onTokenRef.current('');
          },
          'timeout-callback': () => {
            setStatus('verifying');
            onTokenRef.current('');
            if (widgetIdRef.current) window.turnstile?.reset(widgetIdRef.current);
          },
          'error-callback': (code: string) => {
            onTokenRef.current('');
            failuresRef.current += 1;
            console.warn(`[turnstile] error ${code} (intento ${failuresRef.current})`);

            if (failuresRef.current > MAX_AUTO_RETRIES) {
              setStatus('failed');
              return true;
            }
            setStatus('verifying');
            clearRetryTimer();
            retryTimerRef.current = window.setTimeout(() => {
              retryTimerRef.current = null;
              if (!cancelled && widgetIdRef.current) window.turnstile?.reset(widgetIdRef.current);
            }, 1000 * failuresRef.current);
            return true; // error manejado: Turnstile no lanza ni ensucia la consola
          },
        });
      })
      .catch(() => {
        if (cancelled) return;
        console.warn('[turnstile] no se pudo cargar el script');
        setStatus('failed');
        onTokenRef.current('');
      });

    return () => {
      cancelled = true;
      removeWidget();
    };
  }, [siteKey, resetKey, attempt, tone]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  // Sin clave pública no se muestra nada: el detalle de configuración es
  // interno y nunca debe exponerse en la interfaz.
  if (!siteKey) return null;

  return (
    <div className="flex flex-col items-center gap-2">
      <div ref={containerRef} className="min-h-[65px]" />
      {status === 'failed' && (
        <div className={`text-center text-label ${tone === 'dark' ? 'text-white/70' : 'text-gray-500'}`}>
          <p>
            No pudimos completar la verificación. Si usás un bloqueador de anuncios o VPN,
            probá desactivarlo.
          </p>
          <button
            type="button"
            onClick={retry}
            className={`mt-1 font-semibold underline underline-offset-2 ${tone === 'dark' ? 'text-[var(--brand-accent)] hover:text-white' : 'text-gray-900 hover:text-gray-700'}`}
          >
            Reintentar verificación
          </button>
        </div>
      )}
    </div>
  );
}
