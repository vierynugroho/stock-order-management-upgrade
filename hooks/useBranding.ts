// hooks/useBranding.ts
import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { authKeys } from "@/hooks/useAuth";
import { getCurrentUser, type CurrentUserResponse } from "@/lib/services/auth.service";
import * as appSettingsService from "@/lib/services/app-settings.service";
import { resolveBranding } from "@/lib/branding";
import { brandingSource } from "@/lib/branding-cache";
import { getToken } from "@/lib/auth";
import type { Branding, UpdateAppSettingsPayload } from "@/types/api";

export const appSettingsKeys = {
    all: ["appSettings"] as const,
    public: () => [...appSettingsKeys.all, "public"] as const,
    detail: () => [...appSettingsKeys.all, "detail"] as const,
};

/** Branding global publik (tanpa token). */
export function usePublicBranding() {
    return useQuery({
        queryKey: appSettingsKeys.public(),
        queryFn: appSettingsService.fetchPublicBranding,
        staleTime: 5 * 60 * 1000,
        retry: 1,
    });
}

/**
 * Branding efektif untuk UI: `branding` dari `/auth/current` bila sudah dimuat (brand aktif dengan fallback global),
 * selain itu branding publik, lalu bawaan. Observer `["currentUser"]` di sini `enabled: false`: hanya membaca cache
 * yang diisi Header/RouteGuard, tidak memanggil `/auth/current` di halaman login (tanpa token).
 */
export function useBranding(): Branding {
    return useEffectiveBranding().branding;
}

/**
 * Branding efektif + sumbernya (lib/branding-cache `brandingSource`). "pending" = data yang menentukan belum ada
 * (ber-token: /auth/current; tanpa token: public) → palet bawaan / style cache first paint tetap berlaku.
 */
export function useEffectiveBranding(): { branding: Branding; source: "current" | "public" | "pending" } {
    const { data: current } = useQuery<CurrentUserResponse, Error>({
        queryKey: authKeys.currentUser,
        queryFn: getCurrentUser,
        enabled: false,
    });
    const { data: publicBranding } = usePublicBranding();
    // Dibaca saat render: SSR tanpa window → false; saat hidrasi data API belum ada, jadi hasilnya tetap "pending".
    const hasToken = Boolean(getToken());
    const currentBranding = hasToken ? current?.responseObject?.branding : undefined;
    return useMemo(
        () => ({
            branding: resolveBranding(currentBranding, publicBranding),
            source: brandingSource({ hasToken, hasCurrent: Boolean(currentBranding), hasPublic: Boolean(publicBranding) }),
        }),
        [currentBranding, publicBranding, hasToken]
    );
}

/** GET /app-settings (platform admin). */
export function useAppSettings(enabled = true) {
    return useQuery({
        queryKey: appSettingsKeys.detail(),
        queryFn: appSettingsService.fetchAppSettings,
        enabled,
    });
}

/** PATCH /app-settings; branding publik & `/auth/current` ikut dimuat ulang agar tema/logo langsung berubah. */
export function useUpdateAppSettings() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (payload: UpdateAppSettingsPayload) => appSettingsService.updateAppSettings(payload),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: appSettingsKeys.all });
            queryClient.invalidateQueries({ queryKey: authKeys.currentUser });
        },
    });
}

export function useUploadLogo() {
    return useMutation({ mutationFn: (file: File) => appSettingsService.uploadLogo(file) });
}
