import { createContext, useCallback, useContext } from 'react';
import { useQuery } from '@tanstack/react-query';
import { permissionsApi } from '../api/client';
import { useAuthStore } from '../store/authStore';
import { DEFAULT_MODERATOR, hasPermission, type PermissionAction } from '../shared/permissions';

export const PERMISSIONS_QUERY_KEY = ['rolePermissions'];

/**
 * Permisos de la sesión actual. El Administrador tiene todo sin esperar la
 * consulta; el Responsable usa lo guardado en Roles y permisos. El servidor
 * vuelve a validar cada acción: esto solo ordena lo que se muestra.
 */
export function usePermissions() {
  const role = useAuthStore((state) => state.user?.role);
  const isStaff = role === 'admin' || role === 'moderator';
  const query = useQuery({
    queryKey: PERMISSIONS_QUERY_KEY,
    queryFn: async () => {
      const result = await permissionsApi.get();
      if (result.error || !result.data) throw new Error(result.error || 'Sin permisos');
      return result.data;
    },
    enabled: isStaff,
    staleTime: 60 * 1000,
  });
  const moderator = query.data?.moderator ?? DEFAULT_MODERATOR;
  const can = useCallback(
    (module: string, action: PermissionAction = 'view') => hasPermission(role, moderator, module, action),
    [role, moderator]
  );
  return {
    role,
    isAdmin: role === 'admin',
    can,
    moderator,
    // El Responsable espera sus permisos reales antes de ver el menú.
    isLoading: role === 'moderator' && query.isLoading,
  };
}

/** Permisos de la sección abierta del panel (los lee DataSection y cada sección). */
export interface SectionPermissions {
  create: boolean;
  edit: boolean;
  delete: boolean;
}

export const SectionPermissionsContext = createContext<SectionPermissions>({ create: true, edit: true, delete: true });

export const useSectionPermissions = () => useContext(SectionPermissionsContext);
