import { clsx, type ClassValue } from 'clsx';

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

export function formatDate(dateString: string): string {
  return new Date(dateString).toLocaleDateString('es-BO', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export function formatCurrency(amount: number, currency: string = 'BOB'): string {
  return new Intl.NumberFormat('es-BO', {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
  }).format(amount);
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export function truncate(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength).trimEnd() + '...';
}

/**
 * Números de WhatsApp del hotel. El campo puede tener uno o varios separados
 * por coma («59165045178, 59154785452»); cada uno queda solo con dígitos.
 */
export function whatsAppNumbers(value: string | null | undefined): string[] {
  return (value || '')
    .split(/[,;\n]+/)
    .map((part) => part.replace(/[^0-9]/g, ''))
    .filter((digits) => digits.length >= 8);
}

/** Celular o tableta: ahí WhatsApp se abre en la app. */
function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

/**
 * Enlace de WhatsApp con el mensaje armado: en celular abre la app (wa.me) y
 * en computadora va directo a WhatsApp Web. Si el hotel tiene varios números,
 * cada mensaje va a uno de ellos al azar, para repartir las consultas.
 */
export function generateWhatsAppUrl(phones: string, message: string): string {
  const numbers = whatsAppNumbers(phones);
  const phone = numbers[Math.floor(Math.random() * numbers.length)] ?? '';
  const text = encodeURIComponent(message);
  return isMobileDevice()
    ? `https://wa.me/${phone}?text=${text}`
    : `https://web.whatsapp.com/send?phone=${phone}&text=${text}`;
}

/**
 * Prepara la apertura de WhatsApp antes de una petición al servidor. En
 * computadora abre la pestaña dentro del clic (si se abriera después de la
 * espera, el navegador la bloquearía) y luego la lleva al chat; en celular
 * abre la app desde la misma página.
 */
export function prepareWhatsApp() {
  const tab = isMobileDevice() ? null : window.open('about:blank', '_blank');
  if (tab) {
    tab.document.write(
      '<!doctype html><title>WhatsApp</title><body style="font-family:system-ui,sans-serif;padding:2rem;color:#374151">Abriendo WhatsApp…</body>'
    );
  }
  return {
    open(url: string) {
      if (tab) tab.location.replace(url);
      else window.location.href = url;
    },
    cancel() {
      tab?.close();
    },
  };
}

/**
 * Número de WhatsApp legible: `59162665925` → `+591 62665925`.
 *
 * El número se guarda solo con dígitos y código de país —es lo que necesita el
 * enlace de `wa.me`—, así que la separación se hace al mostrarlo.
 */
export function formatWhatsApp(value: string): string {
  const digits = (value || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.length > 8) return `+${digits.slice(0, digits.length - 8)} ${digits.slice(-8)}`;
  return `+${digits}`;
}

export function getInitials(name: string): string {
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

export function validateEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function validatePhone(phone: string): boolean {
  return /^[+]?[\d\s()-]{7,15}$/.test(phone);
}
