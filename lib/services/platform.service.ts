// lib/services/platform.service.ts
import api from "@/lib/api";
import type {
    ApiMember,
    ApiPlatformBrand,
    ApiPlatformBrandRoles,
    ApiResponse,
    CreateBrandPayload,
    NewMemberPayload,
} from "@/types/api";

export async function fetchPlatformBrands(): Promise<ApiPlatformBrand[]> {
    const res = await api.get<ApiResponse<ApiPlatformBrand[]>>("/platform/brands");
    return res.data?.responseObject ?? [];
}

/** Buat brand + role bawaan (Brand Admin/Brand User). */
export async function createPlatformBrand(payload: CreateBrandPayload): Promise<ApiPlatformBrand> {
    const res = await api.post<ApiResponse<ApiPlatformBrand>>("/platform/brands", payload);
    return res.data.responseObject;
}

/** Tambah Brand Admin ke brand `brandId` (role selalu Brand Admin). */
export async function addPlatformBrandAdmin(brandId: string, payload: NewMemberPayload): Promise<ApiMember> {
    const res = await api.post<ApiResponse<ApiMember>>(`/platform/brands/${brandId}/members`, payload);
    return res.data.responseObject;
}

/** Role brand `brandId` beserta jumlah izin & anggotanya. */
export async function fetchPlatformBrandRoles(brandId: string): Promise<ApiPlatformBrandRoles> {
    const res = await api.get<ApiResponse<ApiPlatformBrandRoles>>(`/platform/brands/${brandId}/roles`);
    return res.data.responseObject;
}
