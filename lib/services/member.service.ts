// lib/services/member.service.ts
import api from "@/lib/api";
import type { AddMemberPayload, ApiMember, ApiResponse } from "@/types/api";

export async function fetchMembers(): Promise<ApiMember[]> {
    const res = await api.get<ApiResponse<ApiMember[]>>("/members");
    return res.data?.responseObject ?? [];
}

/** Email baru → user dibuat (fullname + password wajib); email terdaftar → hanya ditautkan. */
export async function addMember(payload: AddMemberPayload): Promise<ApiMember> {
    const res = await api.post<ApiResponse<ApiMember>>("/members", payload);
    return res.data.responseObject;
}

export async function changeMemberRole(userId: string, roleId: string): Promise<ApiMember> {
    const res = await api.put<ApiResponse<ApiMember>>(`/members/${userId}`, { roleId });
    return res.data.responseObject;
}

/** Keluarkan dari brand aktif (akun user tetap ada). */
export async function removeMember(userId: string): Promise<void> {
    await api.delete<ApiResponse<null>>(`/members/${userId}`);
}
