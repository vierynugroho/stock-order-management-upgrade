// lib/role-access.ts
// Logika murni halaman Role Access: matriks permission & batas pemberian hak di sisi UI.
// Hanya untuk UX (menonaktifkan pilihan yang pasti ditolak); API tetap menegakkan semua aturan.
import type { ApiMember, ApiRole, PermissionGroup } from "@/types/api";

export const BRAND_ADMIN_ROLE_NAME = "Brand Admin";
/** Label level platform (users.isPlatformAdmin), bukan role per brand. */
export const SUPERADMIN_LABEL = "Superadmin";
export const NOT_OWNED_PERMISSION_TITLE = "Anda tidak memiliki izin ini";

export interface MatrixCell {
  code: string;
  description: string;
}

export interface MatrixRow {
  resource: string;
  /** Sel per action (index sejajar `actions`); null = resource tidak punya action itu (sel kosong). */
  cells: (MatrixCell | null)[];
}

export interface PermissionMatrix {
  /** Gabungan action semua resource, urut kemunculan pertama di katalog. */
  actions: string[];
  rows: MatrixRow[];
}

/** Baris = resource (urutan dari API), kolom = gabungan action. */
export function buildPermissionMatrix(groups: readonly PermissionGroup[]): PermissionMatrix {
  const actions: string[] = [];
  for (const group of groups) {
    for (const { action } of group.permissions) {
      if (!actions.includes(action)) actions.push(action);
    }
  }
  const rows = groups.map((group) => ({
    resource: group.resource,
    cells: actions.map((action) => {
      const permission = group.permissions.find((p) => p.action === action);
      return permission ? { code: permission.code, description: permission.description } : null;
    }),
  }));
  return { actions, rows };
}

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
 * bila ada (mis. "Superadmin · Brand Admin"); selain itu nama role brand, atau "-".
 */
export function roleDisplayLabel(user: Pick<ActorContext, "isPlatformAdmin" | "role"> | null | undefined): string {
  if (!user) return "-";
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
