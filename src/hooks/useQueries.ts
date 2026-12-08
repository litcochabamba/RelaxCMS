import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { accountsApi, db } from '../api/client';
import { sessionFetch } from '../api/session';
import type {
  Hotel, HeroSlide, Service,
  Attraction, Comment, Inquiry, Reservation,
  Promotion, HotelConfig,
  RoomTypeInventory, RoomUnit, User
} from '../types';

// Hotels
// Exportado para poder precargar la pestaña de promociones desde el navbar sin
// duplicar la consulta ni la clave de caché.
export function hotelsQueryOptions() {
  return {
    queryKey: ['hotels'] as const,
    queryFn: async () => {
      const { data, error } = await db.select<Hotel>('hoteles', {
        filters: { active: true },
        order: { column: 'name', ascending: true },
      });
      if (error) throw new Error(error);
      return data || ([] as Hotel[]);
    },
  };
}

export function useHotels() {
  return useQuery(hotelsQueryOptions());
}

export function useHotel(slug: string) {
  return useQuery({
    queryKey: ['hotel', slug],
    queryFn: async () => {
      const { data, error } = await db.select<Hotel>('hoteles', {
        filters: { slug, active: true },
        single: true,
      });
      if (error) throw new Error(error);
      return data;
    },
    enabled: !!slug,
  });
}

// Hero Slides
// Las opciones se exportan para precargar el hero antes de que se monte la página.
export function heroSlidesQueryOptions(hotelId: string, includeInactive = false) {
  return {
    queryKey: ['heroSlides', hotelId, includeInactive] as const,
    queryFn: async () => {
      const params = {
        filters: includeInactive ? { hotel_id: hotelId } : { hotel_id: hotelId, active: true },
        order: { column: 'order', ascending: true },
      };
      // RLS oculta los slides inactivos al navegador: el panel los lee del servidor.
      const { data, error } = includeInactive
        ? await db.selectAdmin<HeroSlide>('hero_slides', params)
        : await db.select<HeroSlide>('hero_slides', params);
      if (error) throw new Error(error);
      return data || [];
    },
    enabled: !!hotelId,
  };
}

export function useHeroSlides(hotelId: string, includeInactive = false) {
  return useQuery(heroSlidesQueryOptions(hotelId, includeInactive));
}

export function useCreateHeroSlide() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: Omit<HeroSlide, 'id' | 'created_at' | 'updated_at'>) => {
      const { data: result, error } = await db.insert<HeroSlide>('hero_slides', data);
      if (error) throw new Error(error);
      return result;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['heroSlides'] });
    },
  });
}

export function useDeleteHeroSlide() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.delete('hero_slides', { id });
      if (error) throw new Error(error);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['heroSlides'] });
    },
  });
}

export function useUpdateHeroSlides() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<HeroSlide> }) => {
      const { error } = await db.update('hero_slides', data, { id });
      if (error) throw new Error(error);
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['heroSlides'] });
    },
  });
}

// Seed Hero Slides (demo data)
export function useSeedHeroSlides() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ hotelId, slides }: { hotelId: string; slides: Omit<import('../types').HeroSlide, 'id' | 'created_at' | 'updated_at'>[] }) => {
      let insertedCount = 0;
      for (const slide of slides) {
        const { error } = await db.insert('hero_slides', { ...slide, hotel_id: hotelId });
        if (error) throw new Error(error);
        insertedCount++;
      }
      return insertedCount;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['heroSlides'] });
    },
  });
}

// Inventario de tipos y unidades importado del PMS
export function useRoomTypes(hotelId: string, includeInactive = false) {
  return useQuery({
    queryKey: ['roomTypes', hotelId, includeInactive],
    queryFn: async () => {
      const params = {
        filters: includeInactive ? { hotel_id: hotelId } : { hotel_id: hotelId, active: true },
        order: { column: 'order', ascending: true },
      };
      // RLS oculta las filas inactivas al navegador: el panel las lee del servidor.
      const { data, error } = includeInactive
        ? await db.selectAdmin<RoomTypeInventory>('tipos_habitacion', params)
        : await db.select<RoomTypeInventory>('tipos_habitacion', params);
      if (error) throw new Error(error);
      return data || [];
    },
    enabled: !!hotelId,
  });
}

export function useRoomUnits(hotelId: string, includeInactive = false) {
  return useQuery({
    queryKey: ['roomUnits', hotelId, includeInactive],
    queryFn: async () => {
      const params = {
        filters: includeInactive ? { hotel_id: hotelId } : { hotel_id: hotelId, active: true },
        order: { column: 'order', ascending: true },
      };
      const { data, error } = includeInactive
        ? await db.selectAdmin<RoomUnit>('unidades_habitacion', params)
        : await db.select<RoomUnit>('unidades_habitacion', params);
      if (error) throw new Error(error);
      return data || [];
    },
    enabled: !!hotelId,
  });
}

// Habitaciones ocupadas en un rango de fechas (solo rótulos, sin datos del
// huésped). Las pendientes cuentan como ocupadas hasta que el hotel las cancele.
export function useRoomAvailability(hotelId: string, checkIn: string, checkOut: string) {
  return useQuery({
    queryKey: ['roomAvailability', hotelId, checkIn, checkOut],
    queryFn: async () => {
      const params = new URLSearchParams({
        hotel_id: hotelId,
        check_in: checkIn,
        check_out: checkOut,
      });
      const response = await fetch(`${import.meta.env.BASE_URL}api/public/availability?${params}`);
      const body = (await response.json().catch(() => null)) as
        | { data?: { rooms?: string[] | null } | null; error?: string | null }
        | null;
      if (!response.ok) {
        throw new Error(body?.error || 'No se pudo consultar la disponibilidad');
      }
      return body?.data?.rooms ?? [];
    },
    enabled: !!hotelId && !!checkIn && !!checkOut && checkOut > checkIn,
    staleTime: 30 * 1000,
  });
}

/**
 * Lo mismo que `useRoomAvailability`, con las fechas de cada estadía.
 *
 * La galería necesita saber CUÁNDO está ocupada una unidad para poder pintarla
 * como ocupada y ofrecer el botón de reserva solo para las libres. Comparte la
 * clave de caché con la versión simple para que reservar invalide las dos.
 */
export interface OccupiedRange {
  room_type: string;
  check_in: string;
  check_out: string;
}

export function useRoomAvailabilityRanges(
  hotelId: string,
  checkIn: string,
  checkOut: string,
  /** Pide además el estado de cada unidad hoy (galería). */
  withNow = false
) {
  return useQuery({
    queryKey: ['roomAvailability', hotelId, checkIn, checkOut, withNow],
    queryFn: async () => {
      const params = new URLSearchParams({
        hotel_id: hotelId,
        check_in: checkIn,
        check_out: checkOut,
        detail: '1',
        ...(withNow ? { now: '1' } : {}),
      });
      // Con la cookie de sesión el servidor reconoce al personal y manda las
      // fechas; sin ella devuelve solo las unidades ocupadas.
      const response = await fetch(`${import.meta.env.BASE_URL}api/public/availability?${params}`, {
        credentials: 'include',
      });
      const body = (await response.json().catch(() => null)) as
        | {
            data?: {
              rooms?: string[] | null;
              ranges?: OccupiedRange[] | null;
              free_soon?: string[] | null;
              free_from?: Array<{ room_type: string; free_from: string }> | null;
              states?: Array<{ room_type: string; status: number | null; status_label: string | null }> | null;
              now?: {
                busy?: string[] | null;
                freeFrom?: Array<{ room_type: string; free_from: string | null }> | null;
              } | null;
              schedule?: { check_in: string; check_out: string } | null;
            } | null;
            error?: string | null;
          }
        | null;
      if (!response.ok) {
        throw new Error(body?.error || 'No se pudo consultar la disponibilidad');
      }
      return {
        rooms: body?.data?.rooms ?? [],
        ranges: body?.data?.ranges ?? [],
        /** Unidades con salida conocida: «próxima a liberarse», sin fechas. */
        freeSoon: body?.data?.free_soon ?? [],
        /** Estado operativo del PMS por unidad; solo llega al personal. */
        states: body?.data?.states ?? [],
        /** Día en que cada unidad tomada vuelve a estar libre. */
        freeFrom: body?.data?.free_from ?? [],
        /**
         * Estado de hoy (solo con `withNow`): unidades ocupadas ahora y el día
         * desde el que se pueden reservar (null = sin fecha prevista).
         */
        now: {
          busy: body?.data?.now?.busy ?? [],
          freeFrom: body?.data?.now?.freeFrom ?? [],
        },
        /** Horario general del hotel según RelaxPMS; null si no respondió. */
        schedule: body?.data?.schedule ?? null,
      };
    },
    enabled: !!hotelId && !!checkIn && !!checkOut && checkOut > checkIn,
    staleTime: 30 * 1000,
  });
}

export function useUpdateRoomType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<RoomTypeInventory> }) => {
      const { error } = await db.update('tipos_habitacion', data as Record<string, unknown>, { id });
      if (error) throw new Error(error);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roomTypes'] });
    },
  });
}

export function useUpdateRoomUnit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<RoomUnit> }) => {
      const { error } = await db.update('unidades_habitacion', data as Record<string, unknown>, { id });
      if (error) throw new Error(error);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roomUnits'] });
    },
  });
}

// Servicios del hotel
export function useServices(hotelId: string, includeInactive = false) {
  return useQuery({
    queryKey: ['services', hotelId, includeInactive],
    queryFn: async () => {
      const params = {
        filters: includeInactive ? { hotel_id: hotelId } : { hotel_id: hotelId, active: true },
        order: { column: 'order', ascending: true },
      };
      const { data, error } = includeInactive
        ? await db.selectAdmin<Service>('servicios_hotel', params)
        : await db.select<Service>('servicios_hotel', params);
      if (error) throw new Error(error);
      return data || [];
    },
    enabled: !!hotelId,
  });
}

export function useCreateService() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: Partial<Service> & { hotel_id: string; name: string }) => {
      const { data: created, error } = await db.insert<Service>('servicios_hotel', data as Record<string, unknown>);
      if (error) throw new Error(error);
      return created;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['services'] });
    },
  });
}

export function useUpdateService() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<Service> }) => {
      const { error } = await db.update('servicios_hotel', data as Record<string, unknown>, { id });
      if (error) throw new Error(error);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['services'] });
    },
  });
}

export function useDeleteService() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.delete('servicios_hotel', { id });
      if (error) throw new Error(error);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['services'] });
    },
  });
}

// Attractions
export function useAttractions(hotelId: string, includeInactive = false) {
  return useQuery({
    queryKey: ['attractions', hotelId, includeInactive],
    queryFn: async () => {
      const { data, error } = await db.select<Attraction>('atractivos_turisticos', {
        filters: includeInactive ? { hotel_id: hotelId } : { hotel_id: hotelId, active: true },
        order: { column: 'order', ascending: true },
      });
      if (error) throw new Error(error);
      return data || [];
    },
    enabled: !!hotelId,
  });
}

export function useCreateAttraction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: Partial<Attraction> & { hotel_id: string; title: string }) => {
      const { data: created, error } = await db.insert<Attraction>('atractivos_turisticos', data as Record<string, unknown>);
      if (error) throw new Error(error);
      return created;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['attractions'] });
      queryClient.invalidateQueries({ queryKey: ['attractionsWithImages'] });
    },
  });
}

export function useUpdateAttraction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<Attraction> }) => {
      const { error } = await db.update('atractivos_turisticos', data as Record<string, unknown>, { id });
      if (error) throw new Error(error);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['attractions'] });
      queryClient.invalidateQueries({ queryKey: ['attractionsWithImages'] });
    },
  });
}

export function useDeleteAttraction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.delete('atractivos_turisticos', { id });
      if (error) throw new Error(error);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['attractions'] });
      queryClient.invalidateQueries({ queryKey: ['attractionsWithImages'] });
    },
  });
}

export function useAttractionsWithImages(hotelId: string, includeInactive = false) {
  return useQuery({
    queryKey: ['attractionsWithImages', hotelId, includeInactive],
    queryFn: async () => {
      const params = {
        filters: includeInactive ? { hotel_id: hotelId } : { hotel_id: hotelId, active: true },
        order: { column: 'order', ascending: true },
      };
      const { data: attractions, error: err1 } = includeInactive
        ? await db.selectAdmin<any>('atractivos_turisticos', params)
        : await db.select<any>('atractivos_turisticos', params);
      if (err1) throw new Error(err1);
      if (!attractions || attractions.length === 0) return [];

      // Fetch images for each attraction
      const results = await Promise.all(
        attractions.map(async (attr) => {
          const { data: images } = await db.select<any>('atractivo_imagenes', {
            filters: { attraction_id: attr.id },
            order: { column: 'order', ascending: true },
          });
          return { ...attr, images: images || [] };
        })
      );
      return results;
    },
    enabled: !!hotelId,
  });
}

// Comments
/**
 * Columnas públicas de un comentario aprobado. Se piden solo estas: el correo
 * de quien comenta nunca sale de la base hacia el navegador (además, la clave
 * pública no tiene permiso para leer esa columna: comentarios-privacidad.sql).
 */
const PUBLIC_COMMENT_COLUMNS = 'id,name,content,rating,created_at';
export type PublicComment = Pick<Comment, 'id' | 'name' | 'content' | 'rating' | 'created_at'>;

export function useComments(hotelId: string) {
  return useQuery({
    queryKey: ['comments', hotelId],
    queryFn: async () => {
      const { data, error } = await db.select<PublicComment>('comentarios', {
        select: PUBLIC_COMMENT_COLUMNS,
        filters: { hotel_id: hotelId, status: 'approved' },
        order: { column: 'created_at', ascending: false },
      });
      if (error) throw new Error(error);
      return data || [];
    },
    enabled: !!hotelId,
  });
}

// Usuarios del panel (sin exponer el hash de la contraseña).
export function useUsers(hotelId?: string) {
  return useQuery({
    queryKey: ['users', hotelId || 'all'],
    queryFn: async () => {
      // Va por el servidor (sesión + rol): la tabla `usuarios` no debe ser
      // legible con la clave pública de Supabase.
      const { data, error } = await accountsApi.list<User>('users');
      if (error) throw new Error(error);
      return (data || [])
        .filter((user) => !hotelId || user.hotel_id === hotelId)
        .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es'));
    },
  });
}

export function useSubmitComment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (comment: { hotel_id: string; name: string; email: string; content: string }) => {
      // Los comentarios públicos se envían por un endpoint sin sesión; el
      // backend valida y fuerza el estado `pending`.
      const response = await fetch(`${import.meta.env.BASE_URL}api/public/comment`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(comment),
      });
      const body = (await response.json().catch(() => null)) as { error?: string | null } | null;
      if (!response.ok) throw new Error(body?.error || 'No se pudo enviar el comentario');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['comments'] });
    },
  });
}

// Inquiries
export function useSubmitInquiry() {
  return useMutation({
    mutationFn: async (inquiry: { hotel_id: string; name: string; email: string; phone?: string; message: string }) => {
      // Endpoint público (valida, limita por IP e inserta con la clave secreta):
      // el CRUD del CMS exige sesión y un visitante no la tiene.
      // Con la cookie de sesión: si escribe un cliente, el mensaje queda en su cuenta.
      const response = await fetch(`${import.meta.env.BASE_URL}api/public/inquiry`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(inquiry),
      });
      const body = (await response.json().catch(() => null)) as { error?: string | null } | null;
      if (!response.ok) throw new Error(body?.error || 'No se pudo enviar el mensaje');
    },
  });
}

// Promotions
//
// Las opciones se exportan para que el navbar pueda precargar la pestaña al
// pasar el mouse o enfocarla: así el clic encuentra los datos ya en la caché de
// React Query y no arranca las dos consultas recién en ese momento.
export function promotionsQueryOptions(hotelId: string) {
  return {
    queryKey: ['promotions', hotelId] as const,
    queryFn: async () => {
      const { data, error } = await db.select<Promotion>('promociones', {
        filters: { hotel_id: hotelId, active: true },
        order: { column: 'created_at', ascending: false },
      });
      if (error) throw new Error(error);
      return data || [];
    },
    enabled: !!hotelId,
  };
}

export function usePromotions(hotelId: string) {
  return useQuery(promotionsQueryOptions(hotelId));
}

// Hotel Config
export function hotelConfigQueryOptions(hotelId: string) {
  return {
    queryKey: ['hotelConfig', hotelId] as const,
    queryFn: async () => {
      const { data, error } = await db.select<HotelConfig>('configuracion_hotel', {
        filters: { hotel_id: hotelId },
      });
      if (error) throw new Error(error);
      return data || [];
    },
    enabled: !!hotelId,
  };
}

export function useHotelConfig(hotelId: string) {
  return useQuery(hotelConfigQueryOptions(hotelId));
}

// Promociones en el panel: incluye las ocultas, a diferencia de la vista pública.
// Se leen por el backend autenticado: con la clave pública la base solo deja
// ver las activas, y una promoción ocultada desaparecía del panel.
// Igual que en la web, se exportan las opciones para precargar la sección.
export function adminPromotionsQueryOptions(hotelId: string) {
  return {
    queryKey: ['adminPromotions', hotelId] as const,
    queryFn: async () => {
      const { data, error } = await db.selectAdmin<Promotion>('promociones', {
        filters: { hotel_id: hotelId },
        order: { column: 'start_date', ascending: false },
      });
      if (error) throw new Error(error);
      return (data as Promotion[] | null) || [];
    },
    enabled: !!hotelId,
  };
}

export function useAdminPromotions(hotelId: string) {
  return useQuery(adminPromotionsQueryOptions(hotelId));
}

function usePromotionMutation<TArgs>(
  run: (args: TArgs) => Promise<{ error: string | null }>
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (args: TArgs) => {
      const { error } = await run(args);
      if (error) throw new Error(error);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['adminPromotions'] });
      queryClient.invalidateQueries({ queryKey: ['promotions'] });
    },
  });
}

export function useCreatePromotion() {
  return usePromotionMutation((data: Record<string, unknown>) => db.insert('promociones', data));
}

export function useUpdatePromotion() {
  return usePromotionMutation(({ id, data }: { id: string; data: Record<string, unknown> }) =>
    db.update('promociones', data, { id })
  );
}

export function useDeletePromotion() {
  return usePromotionMutation((id: string) => db.delete('promociones', { id }));
}

// Reservas (panel). Pasan por el backend autenticado: la tabla guarda datos
// personales de los huéspedes y no se lee con la clave anónima.
export function useReservations(hotelId: string) {
  return useQuery({
    queryKey: ['reservations', hotelId],
    queryFn: async () => {
      const response = await sessionFetch(
        `${import.meta.env.BASE_URL}api/admin/reservations?hotel_id=${encodeURIComponent(hotelId)}`
      );
      const body = (await response.json().catch(() => null)) as
        | { data?: Reservation[] | null; error?: string | null }
        | null;
      if (!response.ok) throw new Error(body?.error || 'No se pudieron cargar las reservas');
      return body?.data || [];
    },
    enabled: !!hotelId,
  });
}

// Cambiar el estado de una reserva desde el panel (confirmar, cancelar...).
export function useSetReservationStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: Reservation['status'] }) => {
      const response = await sessionFetch(`${import.meta.env.BASE_URL}api/admin/reservations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string | null } | null;
      if (!response.ok) throw new Error(body?.error || 'No se pudo actualizar la reserva');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reservations'] });
      queryClient.invalidateQueries({ queryKey: ['dashboardStats'] });
    },
  });
}

export function useDeleteReservation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const response = await sessionFetch(
        `${import.meta.env.BASE_URL}api/admin/reservations?id=${encodeURIComponent(id)}`,
        { method: 'DELETE' }
      );
      const body = (await response.json().catch(() => null)) as { error?: string | null } | null;
      if (!response.ok) throw new Error(body?.error || 'No se pudo eliminar la reserva');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reservations'] });
      queryClient.invalidateQueries({ queryKey: ['dashboardStats'] });
    },
  });
}

// Update hotel mutation
export function useUpdateHotel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<Hotel> }) => {
      const { error } = await db.update('hoteles', data as Record<string, unknown>, { id });
      if (error) throw new Error(error);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hotels'] });
    },
  });
}

// All comments for admin (incluye pendientes: requiere sesión del CMS).
export function useAllComments(hotelId: string) {
  return useQuery({
    queryKey: ['allComments', hotelId],
    queryFn: async () => {
      const response = await sessionFetch(
        `${import.meta.env.BASE_URL}api/admin/comments?hotel_id=${encodeURIComponent(hotelId)}`
      );
      const body = (await response.json().catch(() => null)) as
        | { data?: Comment[]; error?: string | null }
        | null;
      if (!response.ok) throw new Error(body?.error || 'No se pudieron cargar los comentarios');
      return body?.data || [];
    },
    enabled: !!hotelId,
  });
}

export interface DashboardStats {
  rooms: number;
  departments: number;
  units: number;
  roomTypes: number;
  reservations: number;
  reservationsMonth: number;
  pendingComments: number;
  approvedComments: number;
  attractions: number;
  activeAttractions: number;
  gallery: number;
  activity: Array<{ type: 'reservation' | 'comment' | 'inquiry'; text: string; date: string }>;
}

// Estadísticas reales del panel (lectura autenticada con la clave secreta).
export function useDashboardStats(hotelId: string) {
  return useQuery({
    queryKey: ['dashboardStats', hotelId],
    queryFn: async () => {
      const response = await sessionFetch(
        `${import.meta.env.BASE_URL}api/admin/stats?hotel_id=${encodeURIComponent(hotelId)}`
      );
      const body = (await response.json().catch(() => null)) as
        | { data?: DashboardStats; error?: string | null }
        | null;
      if (!response.ok || !body?.data) throw new Error(body?.error || 'No se pudieron cargar las estadísticas');
      return body.data;
    },
    enabled: !!hotelId,
  });
}

export function useSetCommentStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: 'pending' | 'approved' | 'rejected' }) => {
      const { error } = await db.update('comentarios', { status }, { id });
      if (error) throw new Error(error);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['allComments'] });
      queryClient.invalidateQueries({ queryKey: ['comments'] });
    },
  });
}

/** Corrige el texto de un comentario existente (misma fila, por id). */
export function useUpdateCommentContent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, content }: { id: string; content: string }) => {
      const { error } = await db.update('comentarios', { content }, { id });
      if (error) throw new Error(error);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['allComments'] });
      queryClient.invalidateQueries({ queryKey: ['comments'] });
    },
  });
}

export function useDeleteComment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.delete('comentarios', { id });
      if (error) throw new Error(error);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['allComments'] });
      queryClient.invalidateQueries({ queryKey: ['comments'] });
    },
  });
}

// All inquiries for admin
export function useAllInquiries(hotelId: string) {
  return useQuery({
    queryKey: ['allInquiries', hotelId],
    queryFn: async () => {
      const { data, error } = await db.select<Inquiry>('consultas', {
        filters: { hotel_id: hotelId },
        order: { column: 'created_at', ascending: false },
      });
      if (error) throw new Error(error);
      return data || [];
    },
    enabled: !!hotelId,
  });
}

// Hotel Config mutations
export function useUpsertHotelConfig() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ hotelId, key, value, group }: { hotelId: string; key: string; value: string; group?: string }) => {
      // Try to find existing config
      const { data: existing } = await db.select<HotelConfig>('configuracion_hotel', {
        filters: { hotel_id: hotelId, key },
        single: true,
      });
      if (existing) {
        const { error } = await db.update('configuracion_hotel', { value }, { id: existing.id });
        if (error) throw new Error(error);
      } else {
        const { error } = await db.insert('configuracion_hotel', {
          hotel_id: hotelId,
          key,
          value,
          group: group || 'general',
        });
        if (error) throw new Error(error);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hotelConfig'] });
    },
  });
}
