// hooks/usePlatformBrands.ts
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { authKeys } from "@/hooks/useAuth";
import * as platformService from "@/lib/services/platform.service";
import type { CreateBrandPayload, NewMemberPayload } from "@/types/api";

export const platformBrandKeys = {
    all: ["platformBrands"] as const,
    lists: () => [...platformBrandKeys.all, "list"] as const,
    roles: (brandId: string) => [...platformBrandKeys.all, "roles", brandId] as const,
};

/** `enabled` = pelaku platform admin. */
export function usePlatformBrands(enabled = true) {
    return useQuery({
        queryKey: platformBrandKeys.lists(),
        queryFn: platformService.fetchPlatformBrands,
        enabled,
    });
}

/** Role satu brand; dimuat hanya saat baris brand dibuka (`enabled`). */
export function usePlatformBrandRoles(brandId: string, enabled = true) {
    return useQuery({
        queryKey: platformBrandKeys.roles(brandId),
        queryFn: () => platformService.fetchPlatformBrandRoles(brandId),
        enabled,
    });
}

/**
 * Daftar brand & role per brand ikut dimuat ulang (anggota Brand Admin bisa bertambah). Daftar `brands` platform admin
 * (BrandSwitcher) berasal dari `["currentUser"]`, jadi ikut dimuat ulang: brand baru langsung muncul, dan bila admin
 * menambahkan dirinya sebagai Brand Admin, role-nya ikut tampil.
 */
function useInvalidatePlatformBrands() {
    const queryClient = useQueryClient();
    return () => {
        queryClient.invalidateQueries({ queryKey: platformBrandKeys.all });
        queryClient.invalidateQueries({ queryKey: authKeys.currentUser });
    };
}

export function useCreatePlatformBrand() {
    const invalidate = useInvalidatePlatformBrands();
    return useMutation({
        mutationFn: (payload: CreateBrandPayload) => platformService.createPlatformBrand(payload),
        onSuccess: invalidate,
    });
}

export function useAddPlatformBrandAdmin() {
    const invalidate = useInvalidatePlatformBrands();
    return useMutation({
        mutationFn: ({ brandId, payload }: { brandId: string; payload: NewMemberPayload }) =>
            platformService.addPlatformBrandAdmin(brandId, payload),
        onSuccess: invalidate,
    });
}
