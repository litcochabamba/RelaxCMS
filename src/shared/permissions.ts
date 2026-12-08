/**
 * Roles y permisos del panel. Lo usan el navegador (menú, botones y la página
 * Roles y permisos) y el servidor (functions/), que es quien realmente valida.
 *
 * - Administrador: todos los permisos, en todos los módulos actuales y futuros.
 * - Responsable (moderator): lo que el Administrador marque en Roles y permisos.
 *   Sin nada guardado, rige DEFAULT_MODERATOR.
 * - Usuarios y Roles y permisos son siempre exclusivos del Administrador.
 */

export type PermissionAction = 'view' | 'create' | 'edit' | 'delete';

export const PERMISSION_ACTIONS: { id: PermissionAction; label: string }[] = [
  { id: 'view', label: 'Ver' },
  { id: 'create', label: 'Crear' },
  { id: 'edit', label: 'Editar' },
  { id: 'delete', label: 'Eliminar' },
];

export interface PermissionModule {
  id: string;
  label: string;
  group: 'Operación' | 'Sitio web' | 'Administración';
  /** Acciones que existen en el módulo; las demás no se pueden marcar. */
  actions: PermissionAction[];
  hint?: string;
}

const ALL: PermissionAction[] = ['view', 'create', 'edit', 'delete'];

export const PERMISSION_MODULES: PermissionModule[] = [
  { id: 'reservations', label: 'Reservas', group: 'Operación', actions: ['view', 'edit', 'delete'], hint: 'Editar = confirmar, completar o cancelar · Eliminar = borrar canceladas o completadas' },
  { id: 'messages', label: 'Mensajes', group: 'Operación', actions: ALL, hint: 'Crear = responder · Editar = cerrar y marcar leído' },
  { id: 'promotions', label: 'Promociones', group: 'Operación', actions: ALL },
  { id: 'comments', label: 'Comentarios', group: 'Operación', actions: ALL },
  { id: 'clients', label: 'Clientes', group: 'Operación', actions: ALL },
  { id: 'hero', label: 'Carrusel hero', group: 'Sitio web', actions: ALL },
  { id: 'rooms', label: 'Galería', group: 'Sitio web', actions: ALL, hint: 'Crear incluye importar desde RelaxPMS' },
  { id: 'services', label: 'Servicios del hotel', group: 'Sitio web', actions: ALL },
  { id: 'attractions', label: 'Atractivos turísticos', group: 'Sitio web', actions: ALL },
  { id: 'site-content', label: 'Editor del sitio (textos y avisos)', group: 'Sitio web', actions: ['view', 'edit'], hint: 'Panel lateral de edición sobre la web pública' },
  { id: 'system', label: 'Sistema', group: 'Administración', actions: ['view', 'edit'] },
  { id: 'appearance', label: 'Apariencia', group: 'Administración', actions: ['view', 'edit'] },
  { id: 'schedule', label: 'Horarios', group: 'Administración', actions: ['view', 'edit'] },
  { id: 'country-codes', label: 'Códigos de país', group: 'Administración', actions: ['view', 'edit'] },
];

/** Secciones que solo abre el Administrador; no se pueden delegar. */
export const ADMIN_ONLY_MODULES = new Set(['users', 'roles']);

export type RolePermissions = Record<string, PermissionAction[]>;

export const PERMISSIONS_CONFIG_KEY = 'role_permissions';

/** Lo que podía hacer el Responsable antes de existir esta página. */
export const DEFAULT_MODERATOR: RolePermissions = Object.fromEntries(
  PERMISSION_MODULES.filter((module) => module.group !== 'Administración').map((module) => [module.id, [...module.actions]])
);

const MODULE_BY_ID = new Map(PERMISSION_MODULES.map((module) => [module.id, module]));

/** Limpia lo guardado: solo módulos y acciones conocidos, y sin «ver» no hay nada. */
export function sanitizePermissions(value: unknown): RolePermissions {
  const result: RolePermissions = {};
  if (!value || typeof value !== 'object') return result;
  for (const [id, actions] of Object.entries(value as Record<string, unknown>)) {
    const module = MODULE_BY_ID.get(id);
    if (!module || !Array.isArray(actions)) continue;
    const allowed = module.actions.filter((action) => actions.includes(action));
    if (allowed.includes('view')) result[id] = allowed;
  }
  return result;
}

/** Lee el valor guardado en configuracion_hotel (JSON con { moderator: {...} }). */
export function parseStoredPermissions(raw: string | null | undefined): RolePermissions {
  if (!raw) return DEFAULT_MODERATOR;
  try {
    const parsed = JSON.parse(raw) as { moderator?: unknown };
    return parsed && typeof parsed === 'object' && 'moderator' in parsed
      ? sanitizePermissions(parsed.moderator)
      : DEFAULT_MODERATOR;
  } catch {
    return DEFAULT_MODERATOR;
  }
}

export function hasPermission(
  role: string | undefined,
  permissions: RolePermissions,
  module: string,
  action: PermissionAction
): boolean {
  if (role === 'admin') return true;
  if (role !== 'moderator' || ADMIN_ONLY_MODULES.has(module)) return false;
  return permissions[module]?.includes(action) ?? false;
}

/**
 * Claves de configuracion_hotel que pertenecen a un módulo concreto. Las demás
 * (textos, avisos, encabezados…) son del Editor del sitio.
 */
const CONFIG_KEY_MODULES: Record<string, string> = {
  theme_tone: 'appearance',
  page_header_style: 'appearance',
  checkin_time: 'schedule',
  checkout_time: 'schedule',
  country_dial_codes: 'country-codes',
  attractions_durations: 'attractions',
  nearby_places: 'attractions',
  gallery_unit_numbers: 'rooms',
  hero_content_offset_x: 'hero',
  [PERMISSIONS_CONFIG_KEY]: 'roles',
};

export function moduleForConfigKey(key: string): string {
  return CONFIG_KEY_MODULES[key] ?? 'site-content';
}

/** Tablas que edita el panel → módulo. `hoteles` son los datos y colores del hotel. */
export const TABLE_MODULES: Record<string, string> = {
  hoteles: 'system',
  hero_slides: 'hero',
  tipos_habitacion: 'rooms',
  unidades_habitacion: 'rooms',
  servicios_hotel: 'services',
  atractivos_turisticos: 'attractions',
  atractivo_imagenes: 'attractions',
  comentarios: 'comments',
  promociones: 'promotions',
};
