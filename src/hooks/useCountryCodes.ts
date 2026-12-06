import { useQuery } from '@tanstack/react-query';
import { db } from '../api/client';
import type { CountryDialCode } from '../types';
import {
  COUNTRY_CODES_KEY,
  DEFAULT_COUNTRY_CODES,
  parseCountryCodes,
} from '../../functions/_lib/countries';

/**
 * Códigos de área configurados por el hotel (Configuración → Códigos de área).
 * El formulario de registro y el perfil del cliente usan esta lista, así que
 * agregar un país en el panel lo habilita sin tocar el código.
 *
 * Se lee directo de `configuracion_hotel` (tabla pública, igual que el resto del
 * contenido del sitio) y no pasa por una Pages Function: así cada visita no
 * gasta una de las llamadas diarias de Cloudflare. La lógica de lectura es la
 * misma del servidor (`functions/_lib/countries.ts`).
 *
 * `enabled` permite no pedir nada hasta que la pantalla realmente los necesite.
 */
export function useCountryCodes(enabled = true) {
  return useQuery({
    queryKey: ['countryDialCodes'],
    enabled,
    queryFn: async (): Promise<CountryDialCode[]> => {
      const { data, error } = await db.select<{ value: string | null }>('configuracion_hotel', {
        select: 'value',
        filters: { key: COUNTRY_CODES_KEY },
        order: { column: 'created_at', ascending: true },
        limit: 1,
      });

      if (error) {
        // Mejor una lista por defecto que un formulario sin países.
        console.warn('[country-codes] no se pudo leer la configuración:', error);
      }

      const rows = Array.isArray(data) ? data : [];
      const configured = parseCountryCodes(rows[0]?.value);
      return (configured.length > 0 ? configured : DEFAULT_COUNTRY_CODES)
        .filter((code) => code.active)
        .sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));
    },
    staleTime: 5 * 60 * 1000,
  });
}
