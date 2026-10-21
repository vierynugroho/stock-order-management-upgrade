// lib/services/brand.service.ts
import api from "@/lib/api";
import type { SwitchBrandResponse } from "@/types/api";

/** Minta token baru dengan brand aktif `brandId` (403 bila bukan anggota). */
export async function requestSwitchBrand(brandId: string): Promise<string> {
    const response = await api.post<SwitchBrandResponse>("/auth/switch-brand", { brandId });
    const token = response.data?.responseObject?.token;
    if (!token) throw new Error(response.data?.message || "Gagal berpindah brand: token tidak diterima");
    return token;
}
