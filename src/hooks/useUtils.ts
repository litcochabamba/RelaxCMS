import { useEffect, useState, useCallback } from 'react';

export function useScrollPosition() {
  const [scrollY, setScrollY] = useState(0);
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      const y = window.scrollY;
      setScrollY(y);
      setIsScrolled(y > 50);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return { scrollY, isScrolled };
}

/**
 * Avisa cuando el elemento entra en pantalla (una sola vez). Usa una ref de
 * función: si el componente aparece después del primer render (por ejemplo,
 * cuando termina de cargar una consulta), igual se empieza a observar.
 */
export function useIntersectionObserver(
  options: IntersectionObserverInit = {}
) {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const ref = useCallback((node: HTMLDivElement | null) => setElement(node), []);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    if (!element || isVisible) return;

    // Umbral 0 con un margen abajo: el elemento aparece cuando su borde de
    // arriba entra en pantalla. Con un umbral en % (p. ej. 0.1), una sección
    // más alta que diez pantallas —Servicios en celular— nunca llegaba a él.
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setIsVisible(true);
        observer.disconnect();
      }
    }, { threshold: 0, rootMargin: '0px 0px -10% 0px', ...options });

    observer.observe(element);
    return () => observer.disconnect();
    // Las opciones se leen al empezar a observar; no reinician la observación.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [element, isVisible]);

  return { ref, isVisible };
}

export function useMediaQuery(query: string) {
  // Se evalúa en el primer render: si se esperara al efecto, en pantallas
  // anchas se vería un parpadeo del menú móvil antes del de escritorio.
  const [matches, setMatches] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia(query).matches;
  });

  useEffect(() => {
    if (!window.matchMedia) return;
    const media = window.matchMedia(query);
    setMatches(media.matches);
    const listener = (e: MediaQueryListEvent) => setMatches(e.matches);
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, [query]);

  return matches;
}

export function useDebounce<T>(value: T, delay: number): T {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const handler = setTimeout(() => setDebouncedValue(value), delay);
    return () => clearTimeout(handler);
  }, [value, delay]);

  return debouncedValue;
}

export function useLocalStorage<T>(key: string, initialValue: T) {
  const [storedValue, setStoredValue] = useState<T>(() => {
    try {
      const item = window.localStorage.getItem(key);
      return item ? JSON.parse(item) : initialValue;
    } catch {
      return initialValue;
    }
  });

  const setValue = useCallback((value: T | ((val: T) => T)) => {
    const valueToStore = value instanceof Function ? value(storedValue) : value;
    setStoredValue(valueToStore);
    window.localStorage.setItem(key, JSON.stringify(valueToStore));
  }, [key, storedValue]);

  return [storedValue, setValue] as const;
}
