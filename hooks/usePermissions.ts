// hooks/usePermissions.ts
import { useCallback, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useCurrentUser } from "@/hooks/useAuth";
import { saveToken } from "@/lib/auth";
import { hasAccess, type AccessRule } from "@/lib/permissions";
import { isGlobalMode, type SessionContext } from "@/lib/global-mode";
import { requestSwitchBrand } from "@/lib/services/brand.service";
import type { BrandRef, UserBrand } from "@/types/api";

const EMPTY: string[] = [];
const NO_BRANDS: UserBrand[] = [];

export interface PermissionsState {
    /** true bila brand aktif memberi permission `code`. */
    can: (code: string) => boolean;
    /** true bila memenuhi aturan akses (salah satu permission / platform admin). */
    canAccess: (rule: AccessRule | undefined) => boolean;
    permissions: string[];
    isPlatformAdmin: boolean;
    activeBrand: BrandRef | null;
    brands: UserBrand[];
    role: string | null;
    /** Platform admin tanpa brand aktif (mode Global). */
    isGlobalMode: boolean;
    /** Konteks untuk aturan murni lib/global-mode. */
    session: SessionContext;
    isLoading: boolean;
    isError: boolean;
}

/** Permission & brand dari `GET /auth/current` (query `["currentUser"]`). */
export function usePermissions(): PermissionsState {
    const { data, isLoading, isError } = useCurrentUser();
    const user = data?.responseObject;
    const permissions = user?.permissions ?? EMPTY;
    const isPlatformAdmin = user?.isPlatformAdmin ?? false;

    const can = useCallback((code: string) => permissions.includes(code), [permissions]);
    const canAccess = useCallback(
        (rule: AccessRule | undefined) => hasAccess(rule, { permissions, isPlatformAdmin }),
        [permissions, isPlatformAdmin]
    );

    const activeBrand = user?.activeBrand ?? null;
    const session = useMemo<SessionContext>(
        () => ({ isPlatformAdmin, hasActiveBrand: activeBrand !== null, permissions }),
        [isPlatformAdmin, activeBrand, permissions]
    );

    return useMemo(
        () => ({
            can,
            canAccess,
            permissions,
            isPlatformAdmin,
            activeBrand,
            brands: user?.brands ?? NO_BRANDS,
            role: user?.role ?? null,
            isGlobalMode: Boolean(user) && isGlobalMode(session),
            session,
            isLoading,
            isError,
        }),
        [can, canAccess, permissions, isPlatformAdmin, activeBrand, user, session, isLoading, isError]
    );
}

/** Kunci `switchingId` untuk pindah ke mode Global (`brandId: null`). */
export const GLOBAL_SWITCH_ID = "global";

/**
 * Ganti brand aktif (`null` = mode Global, hanya platform admin): simpan token baru, kosongkan cache React Query, lalu muat ulang ke `redirectTo` (default /dashboard).
 * Dipakai navigasi penuh (bukan router.push) agar semua komponen yang sudah ter-mount (Header, Sidebar)
 * ikut memuat data brand baru — observer React Query lama tidak refetch setelah `queryClient.clear()`.
 */
export function useSwitchBrand() {
    const queryClient = useQueryClient();
    const [switchingId, setSwitchingId] = useState<string | null>(null);

    const switchBrand = useCallback(
        async (brandId: string | null, redirectTo = "/dashboard"): Promise<void> => {
            setSwitchingId(brandId ?? GLOBAL_SWITCH_ID);
            try {
                const token = await requestSwitchBrand(brandId);
                saveToken(token);
                queryClient.clear();
                window.location.assign(redirectTo);
            } catch (error) {
                setSwitchingId(null);
                throw error;
            }
        },
        [queryClient]
    );

    return { switchBrand, switchingId, isSwitching: switchingId !== null };
}
