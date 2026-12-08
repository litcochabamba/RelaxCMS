import { useQuery } from '@tanstack/react-query';
import { clientApi } from '../api/client';
import { useAuthStore } from '../store/authStore';

/** Datos de la cuenta que sirven para autocompletar formularios públicos. */
export interface ClientProfile {
  name: string;
  email: string;
  /** Teléfono tal como se guardó (puede incluir el código de área). */
  phone: string;
  country_iso: string;
  country_dial: string;
}

/**
 * Perfil del cliente con sesión, o `null` (visitante, staff, o sin datos).
 * Contacto, Comentarios y Reservas comparten esta consulta: una sola petición.
 */
export function useClientProfile(): ClientProfile | null {
  const { isAuthenticated, user } = useAuthStore();
  const isClient = isAuthenticated && user?.role === 'client';
  const { data } = useQuery({
    queryKey: ['clientProfile', user?.id ?? ''],
    enabled: isClient,
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: async () => {
      const result = await clientApi.me();
      const client = (result.data as { client?: Record<string, unknown> } | null)?.client;
      if (result.error || !client) return null;
      const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
      return {
        name: text(client.name),
        email: text(client.email),
        phone: text(client.phone),
        country_iso: text(client.country_iso).toUpperCase(),
        country_dial: text(client.country_dial),
      } satisfies ClientProfile;
    },
  });
  return isClient ? (data ?? null) : null;
}

/**
 * Separa el teléfono guardado en código de área + número local, según los
 * códigos habilitados. Si el país no está habilitado, devuelve `iso: ''`
 * (opción «Otro») con el código de la cuenta.
 */
export function splitClientPhone(
  profile: ClientProfile,
  countries: Array<{ iso: string; dial: string }>
): { iso: string; dial: string; local: string } | null {
  const digits = profile.phone.replace(/\D/g, '');
  if (!digits) return null;
  const matched = countries.find(
    (country) =>
      (profile.country_iso && country.iso === profile.country_iso) ||
      (profile.country_dial && country.dial === profile.country_dial)
  );
  let dial = profile.country_dial || matched?.dial || '';
  // Sin código guardado: se busca uno habilitado que sea prefijo del número (+…).
  if (!dial && profile.phone.trim().startsWith('+')) {
    const byPrefix = [...countries]
      .sort((a, b) => b.dial.length - a.dial.length)
      .find((country) => digits.startsWith(country.dial.replace(/\D/g, '')));
    if (byPrefix) return { iso: byPrefix.iso, dial: byPrefix.dial, local: digits.slice(byPrefix.dial.replace(/\D/g, '').length) };
  }
  if (!dial) return null;
  const dialDigits = dial.replace(/\D/g, '');
  const local = dialDigits && digits.startsWith(dialDigits) ? digits.slice(dialDigits.length) : digits;
  if (!dial.startsWith('+')) dial = `+${dialDigits}`;
  return { iso: matched?.iso ?? '', dial, local };
}
