import type { QueryClient } from '@tanstack/react-query';
import {
  heroSlidesQueryOptions,
  hotelConfigQueryOptions,
  hotelsQueryOptions,
  promotionsQueryOptions,
} from '../hooks/useQueries';
import type { HeroSlide } from '../types';

/**
 * Calienta la carga antes de que React arranque.
 *
 * Sin esto, cada paso espera al anterior: código principal → código de la
 * página → datos del hotel → datos de las secciones → imagen del hero. Aquí se
 * lanzan a la vez el código de la página y los datos, y apenas se conoce el
 * hero se pide su imagen con prioridad alta. React Query comparte las
 * consultas en curso, así que no se pide nada dos veces.
 */

// Mismas rutas y mismos módulos que los `lazy()` de App.tsx.
const ROUTE_CHUNKS: Record<string, () => Promise<unknown>> = {
  '/': () => import('../pages/public/HomePage'),
  '/galeria': () => import('../pages/public/GalleryPage'),
  '/promociones': () => import('../pages/public/PromotionsPage'),
  '/contacto': () => import('../pages/public/ContactPage'),
};

const preloaded = new Set<string>();

function preloadImage(href: string | null | undefined, media: string) {
  if (!href) return;
  const key = `${media}|${href}`;
  if (preloaded.has(key)) return;
  preloaded.add(key);
  const link = document.createElement('link');
  link.rel = 'preload';
  link.as = 'image';
  link.href = href;
  link.media = media;
  link.setAttribute('fetchpriority', 'high');
  document.head.appendChild(link);
}

/** La primera imagen del hero: la vertical en móvil y la horizontal en escritorio. */
function preloadHeroImage(slides: HeroSlide[] | undefined) {
  const first = slides?.[0];
  if (!first) return;
  preloadImage(first.image_url, '(min-width: 768px)');
  preloadImage(first.image_mobile_url || first.image_url, '(max-width: 767px)');
}

export function warmUp(queryClient: QueryClient): void {
  if (typeof window === 'undefined') return;
  const path = window.location.pathname.replace(/\/+$/, '') || '/';

  // El código de la página empieza a bajar junto con el resto, no después.
  void ROUTE_CHUNKS[path]?.().catch(() => undefined);

  // Los datos del hotel se usan en toda la app (nombre, colores, contacto).
  void queryClient
    .ensureQueryData(hotelsQueryOptions())
    .then((hotels) => hotels[0]?.id ?? null)
    .catch(() => null)
    .then((hotelId) => {
      if (!hotelId) return;
      void queryClient.prefetchQuery(hotelConfigQueryOptions(hotelId));
      if (path !== '/') return;
      void queryClient.prefetchQuery(promotionsQueryOptions(hotelId));
      void queryClient
        .ensureQueryData(heroSlidesQueryOptions(hotelId))
        .then((slides) => preloadHeroImage(slides as HeroSlide[]))
        .catch(() => undefined);
    });
}
