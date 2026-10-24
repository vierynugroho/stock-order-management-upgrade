// lib/role-access.ts
// Logika murni halaman Role Access: batas pemberian hak di sisi UI (pengelompokan permission: lib/permission-groups.ts).
// Hanya untuk UX (menonaktifkan pilihan yang pasti ditolak); API tetap menegakkan semua aturan.
import type { ApiMember, ApiRole } from "@/types/api";

export const BRAND_ADMIN_ROLE_NAME = "Brand Admin";
/** Label level platform (users.isPlatformAdmin), bukan role per brand. */
export const SUPERADMIN_LABEL = "Superadmin";
/** Label Superadmin di mode Global (tanpa brand aktif). */
export const GLOBAL_MODE_LABEL = `${SUPERADMIN_LABEL} · Global`;
export const NOT_OWNED_PERMISSION_TITLE = "Anda tidak memiliki izin ini";

/** Konteks pelaku (dari `usePermissions`). */
export interface ActorContext {
  permissions: readonly string[];
  isPlatformAdmin: boolean;
  /** Nama role pelaku di brand aktif. */
  role: string | null;
}

/** Pelaku dianggap Brand Admin bila Superadmin (platform admin) atau role-nya di brand aktif adalah Brand Admin (nama role unik per brand). */
export const actorIsBrandAdmin = (actor: ActorContext) => actor.isPlatformAdmin || actor.role === BRAND_ADMIN_ROLE_NAME;

/**
 * Label role untuk Header/Profil/Dashboard: "Superadmin" (level platform) didahulukan, diikuti role di brand aktif
 * bila ada (mis. "Superadmin · Brand Admin"), atau "Superadmin · Global" di mode Global; selain itu nama role brand, atau "-".
 */
export function roleDisplayLabel(
  user: (Pick<ActorContext, "isPlatformAdmin" | "role"> & { mode?: "global" | "brand" }) | null | undefined
): string {
  if (!user) return "-";
  if (user.isPlatformAdmin && user.mode === "global") return GLOBAL_MODE_LABEL;
  if (user.isPlatformAdmin) return user.role ? `${SUPERADMIN_LABEL} · ${user.role}` : SUPERADMIN_LABEL;
  return user.role || "-";
}

/** Kode di `codes` yang tidak dimiliki pelaku (API menolak menyimpan role berisi kode ini: 403). */
export const codesMissingFromActor = (codes: readonly string[], actor: Pick<ActorContext, "permissions">) =>
  codes.filter((code) => !actor.permissions.includes(code));

/** Checkbox permission nonaktif bila role read-only (Brand Admin) atau pelaku tidak memiliki permission itu. */
export const isPermissionLocked = (code: string, actor: Pick<ActorContext, "permissions">, readOnly = false) =>
  readOnly || !actor.permissions.includes(code);

/** Role boleh diberikan pelaku: isi role ⊆ permission pelaku; role Brand Admin hanya oleh Brand Admin / Superadmin. */
export function isRoleAssignable(role: Pick<ApiRole, "isBrandAdmin" | "permissionCodes">, actor: ActorContext): boolean {
  if (role.isBrandAdmin && !actorIsBrandAdmin(actor)) return false;
  return codesMissingFromActor(role.permissionCodes, actor).length === 0;
}

/** Alasan tombol Hapus role nonaktif; null = boleh dihapus. */
export function roleDeleteBlockReason(role: Pick<ApiRole, "isDefault" | "memberCount">): string | null {
  if (role.isDefault) return "Role bawaan tidak bisa dihapus";
  if (role.memberCount > 0) return "Role masih dipakai anggota dan tidak bisa dihapus";
  return null;
}

/** Alasan baris anggota tidak bisa diubah role / dikeluarkan oleh pelaku; null = boleh. */
export function memberActionBlockReason(
  member: Pick<ApiMember, "userId" | "role">,
  actor: ActorContext & { userId: string | null },
  roles: readonly Pick<ApiRole, "id" | "isBrandAdmin">[]
): string | null {
  if (member.userId === actor.userId) return "Anda tidak bisa mengubah atau mengeluarkan diri sendiri";
  const memberIsBrandAdmin = roles.find((r) => r.id === member.role.id)?.isBrandAdmin ?? member.role.name === BRAND_ADMIN_ROLE_NAME;
  if (memberIsBrandAdmin && !actorIsBrandAdmin(actor)) return "Hanya Brand Admin atau Superadmin yang dapat mengubah Brand Admin";
  return null;
}

export const SLUG_PATTERN = /^[a-z0-9-]+$/;
