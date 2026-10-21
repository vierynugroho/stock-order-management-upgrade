// hooks/useRoles.ts
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { authKeys } from "@/hooks/useAuth";
import * as roleService from "@/lib/services/role.service";
import type { RolePayload } from "@/types/api";

export const roleKeys = {
    all: ["roles"] as const,
    lists: () => [...roleKeys.all, "list"] as const,
    permissions: ["permissions", "catalog"] as const,
};

/** Katalog permission statis per deploy; `enabled` = pelaku punya `role.manage`. */
export function usePermissionCatalog(enabled = true) {
    return useQuery({
        queryKey: roleKeys.permissions,
        queryFn: roleService.fetchPermissionGroups,
        staleTime: Infinity,
        enabled,
    });
}

export function useRoles(enabled = true) {
    return useQuery({
        queryKey: roleKeys.lists(),
        queryFn: roleService.fetchRoles,
        enabled,
    });
}

/**
 * Setelah mutasi role: muat ulang daftar role, dan `["currentUser"]` bila role yang diubah adalah role pelaku
 * (permission pelaku ikut berubah → sidebar/guard harus menyesuaikan).
 */
function useInvalidateRoles() {
    const queryClient = useQueryClient();
    return (affectsActor: boolean) => {
        queryClient.invalidateQueries({ queryKey: roleKeys.lists() });
        if (affectsActor) queryClient.invalidateQueries({ queryKey: authKeys.currentUser });
    };
}

export function useCreateRole() {
    const invalidate = useInvalidateRoles();
    return useMutation({
        mutationFn: (payload: RolePayload) => roleService.createRole(payload),
        onSuccess: () => invalidate(false),
    });
}

export function useUpdateRole() {
    const invalidate = useInvalidateRoles();
    return useMutation({
        mutationFn: ({ id, payload }: { id: string; payload: RolePayload; affectsActor?: boolean }) =>
            roleService.updateRole(id, payload),
        onSuccess: (_, { affectsActor }) => invalidate(Boolean(affectsActor)),
    });
}

export function useDeleteRole() {
    const invalidate = useInvalidateRoles();
    return useMutation({
        mutationFn: (id: string) => roleService.deleteRole(id),
        onSuccess: () => invalidate(false),
    });
}
