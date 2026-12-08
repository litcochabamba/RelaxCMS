import { QueryClient } from '@tanstack/react-query';

/**
 * Cliente de React Query único de la app. Vive en su propio módulo para que
 * main.tsx pueda empezar a pedir datos antes de que React termine de arrancar.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      gcTime: 10 * 60 * 1000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});
