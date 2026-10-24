// lib/services/app-settings.service.ts
import api from "@/lib/api";
import type {
    AppSettings,
    AppSettingsResponse,
    Branding,
    PublicAppSettingsResponse,
    UpdateAppSettingsPayload,
    UploadLogoResponse,
} from "@/types/api";

/** Branding global tanpa token (halaman login / sebelum `/auth/current` dimuat). */
export async function fetchPublicBranding(): Promise<Branding> {
    const res = await api.get<PublicAppSettingsResponse>("/app-settings/public");
    return res.data.responseObject;
}

/** Pengaturan global (platform admin). */
export async function fetchAppSettings(): Promise<AppSettings> {
    const res = await api.get<AppSettingsResponse>("/app-settings");
    return res.data.responseObject;
}

export async function updateAppSettings(payload: UpdateAppSettingsPayload): Promise<AppSettings> {
    const res = await api.patch<AppSettingsResponse>("/app-settings", payload);
    return res.data.responseObject;
}

/**
 * Upload logo (PNG/JPEG/WEBP ≤ 2 MB) → URL. Brand aktif + shop.manage = logo brand; Superadmin di mode Global = logo
 * aplikasi. URL lalu disimpan lewat PATCH /shop atau PATCH /app-settings. Content-Type multipart (dengan boundary)
 * dan Content-Length diisi browser.
 */
export async function uploadLogo(file: File): Promise<string> {
    const form = new FormData();
    form.append("file", file);
    const res = await api.post<UploadLogoResponse>("/uploads/logo", form);
    const url = res.data?.responseObject?.url;
    if (!url) throw new Error(res.data?.message || "Upload logo gagal: URL tidak diterima");
    return url;
}
