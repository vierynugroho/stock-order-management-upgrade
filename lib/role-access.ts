// lib/role-access.ts
// Logika murni halaman Role Access: matriks permission & batas pemberian hak di sisi UI.
// Hanya untuk UX (menonaktifkan pilihan yang pasti ditolak); API tetap menegakkan semua aturan.
import type { ApiMember, ApiRole, PermissionGroup } from "@/types/api";

export const OWNER_ROLE_NAME = "Owner";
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

/** Pelaku dianggap Owner bila platform admin atau role-nya di brand aktif adalah Owner (nama role unik per brand). */
export const actorIsOwner = (actor: ActorContext) => actor.isPlatformAdmin || actor.role === OWNER_ROLE_NAME;

/** Kode di `codes` yang tidak dimiliki pelaku (API menolak menyimpan role berisi kode ini: 403). */
export const codesMissingFromActor = (codes: readonly string[], actor: Pick<ActorContext, "permissions">) =>
  codes.filter((code) => !actor.permissions.includes(code));

/** Checkbox permission nonaktif bila role read-only (Owner) atau pelaku tidak memiliki permission itu. */
export const isPermissionLocked = (code: string, actor: Pick<ActorContext, "permissions">, readOnly = false) =>
  readOnly || !actor.permissions.includes(code);

/** Role boleh diberikan pelaku: isi role ⊆ permission pelaku; role Owner hanya oleh Owner / platform admin. */
export function isRoleAssignable(role: Pick<ApiRole, "isOwner" | "permissionCodes">, actor: ActorContext): boolean {
  if (role.isOwner && !actorIsOwner(actor)) return false;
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
  roles: readonly Pick<ApiRole, "id" | "isOwner">[]
): string | null {
  if (member.userId === actor.userId) return "Anda tidak bisa mengubah atau mengeluarkan diri sendiri";
  const memberIsOwner = roles.find((r) => r.id === member.role.id)?.isOwner ?? member.role.name === OWNER_ROLE_NAME;
  if (memberIsOwner && !actorIsOwner(actor)) return "Hanya Owner atau platform admin yang bisa mengubah Owner";
  return null;
}

export const SLUG_PATTERN = /^[a-z0-9-]+$/;
