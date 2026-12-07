/**
 * Enlaces del visor público de Google Maps (sin API key) que usa el mapa de
 * cada atractivo turístico.
 */

export interface MapCoordinates {
  lat: number;
  lng: number;
}

/** Visor público de Google Maps centrado en las coordenadas. */
export function googleEmbedUrl(latitude: number, longitude: number, zoom = 16): string {
  const lat = latitude.toFixed(5);
  const lng = longitude.toFixed(5);
  return `https://maps.google.com/maps?q=${lat}%2C${lng}&z=${zoom}&hl=es&output=embed`;
}

/** Enlace externo de Google Maps para "Cómo llegar". */
export function googleDirectionsLink(
  destination: MapCoordinates | string | null | undefined
): string {
  if (!destination) return 'https://www.google.com/maps';
  const query =
    typeof destination === 'string' ? destination : `${destination.lat},${destination.lng}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}`;
}
