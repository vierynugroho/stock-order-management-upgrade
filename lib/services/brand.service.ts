// lib/services/brand.service.ts
import api from "@/lib/api";
import type { SwitchBrandPayload, SwitchBrandResponse } from "@/types/api";

/** Minta token baru dengan brand aktif `brandId` (403 bila bukan anggota); `null` = mode Global (hanya platform admin). */
export async function requestSwitchBrand(brandId: string | null): Promise<string> {
    const payload: SwitchBrandPayload = { brandId };
    const response = await api.post<SwitchBrandResponse>("/auth/switch-brand", payload);
    const token = response.data?.responseObject?.token;
    if (!token) throw new Error(response.data?.message || "Gagal berpindah brand: token tidak diterima");
    return token;
}
