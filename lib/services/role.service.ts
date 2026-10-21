// lib/services/role.service.ts
import api from "@/lib/api";
import type { ApiResponse, ApiRole, PermissionGroup, RolePayload } from "@/types/api";

/** Katalog permission dikelompokkan per resource (`role.manage`). */
export async function fetchPermissionGroups(): Promise<PermissionGroup[]> {
    const res = await api.get<ApiResponse<PermissionGroup[]>>("/permissions");
    return res.data?.responseObject ?? [];
}

export async function fetchRoles(): Promise<ApiRole[]> {
    const res = await api.get<ApiResponse<ApiRole[]>>("/roles");
    return res.data?.responseObject ?? [];
}

export async function createRole(payload: RolePayload): Promise<ApiRole> {
    const res = await api.post<ApiResponse<ApiRole>>("/roles", payload);
    return res.data.responseObject;
}

export async function updateRole(id: string, payload: RolePayload): Promise<ApiRole> {
    const res = await api.put<ApiResponse<ApiRole>>(`/roles/${id}`, payload);
    return res.data.responseObject;
}

export async function deleteRole(id: string): Promise<void> {
    await api.delete<ApiResponse<null>>(`/roles/${id}`);
}
