// Unit test logika murni halaman Role Access (lib/role-access.ts).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  actorIsOwner,
  buildPermissionMatrix,
  codesMissingFromActor,
  isPermissionLocked,
  isRoleAssignable,
  memberActionBlockReason,
  roleDeleteBlockReason,
  SLUG_PATTERN,
} from "../../lib/role-access";
import { PERMISSIONS } from "../../server/rbac/catalog";
import type { PermissionGroup } from "../../types/api";

/** Kelompokkan katalog seperti `GET /permissions`. */
const catalogGroups = (): PermissionGroup[] => {
  const groups = new Map<string, PermissionGroup>();
  for (const { code, resource, action, description } of PERMISSIONS) {
    if (!groups.has(resource)) groups.set(resource, { resource, permissions: [] });
    groups.get(resource)!.permissions.push({ code, action, description });
  }
  return [...groups.values()];
};

const actor = (permissions: string[], role: string | null = "Kasir", isPlatformAdmin = false) => ({
  permissions,
  role,
  isPlatformAdmin,
});

describe("buildPermissionMatrix", () => {
  it("baris = resource (urutan API), kolom = gabungan action, sel kosong bila tidak ada", () => {
    const groups: PermissionGroup[] = [
      { resource: "order", permissions: [
        { code: "order.read", action: "read", description: "r" },
        { code: "order.cancel", action: "cancel", description: "c" },
      ] },
      { resource: "role", permissions: [{ code: "role.manage", action: "manage", description: "m" }] },
    ];
    const m = buildPermissionMatrix(groups);
    assert.deepEqual(m.actions, ["read", "cancel", "manage"]);
    assert.deepEqual(m.rows.map((r) => r.resource), ["order", "role"]);
    assert.deepEqual(m.rows[0].cells.map((c) => c?.code ?? null), ["order.read", "order.cancel", null]);
    assert.deepEqual(m.rows[1].cells.map((c) => c?.code ?? null), [null, null, "role.manage"]);
  });

  it("katalog penuh: setiap kode tepat satu sel", () => {
    const m = buildPermissionMatrix(catalogGroups());
    const codes = m.rows.flatMap((r) => r.cells.filter((c) => c !== null).map((c) => c!.code));
    assert.deepEqual(codes.sort(), PERMISSIONS.map((p) => p.code).sort());
    for (const row of m.rows) assert.equal(row.cells.length, m.actions.length);
  });
});

describe("batas pemberian hak (UI)", () => {
  const kasir = actor(["order.read", "order.create", "user.invite"]);

  it("checkbox terkunci bila read-only atau pelaku tidak memiliki kodenya", () => {
    assert.equal(isPermissionLocked("order.read", kasir), false);
    assert.equal(isPermissionLocked("product.read", kasir), true);
    assert.equal(isPermissionLocked("order.read", kasir, true), true);
    assert.deepEqual(codesMissingFromActor(["order.read", "product.read"], kasir), ["product.read"]);
  });

  it("role assignable hanya bila subset; Owner hanya untuk Owner / platform admin", () => {
    assert.equal(isRoleAssignable({ isOwner: false, permissionCodes: ["order.read"] }, kasir), true);
    assert.equal(isRoleAssignable({ isOwner: false, permissionCodes: ["order.read", "product.read"] }, kasir), false);
    const all = PERMISSIONS.map((p) => p.code);
    const ownerRole = { isOwner: true, permissionCodes: all };
    assert.equal(isRoleAssignable(ownerRole, actor(all, "Owner")), true);
    assert.equal(isRoleAssignable(ownerRole, actor(all, "Superrole")), false);
    assert.equal(isRoleAssignable(ownerRole, actor(all, null, true)), true);
    assert.equal(actorIsOwner(actor([], null, true)), true);
  });

  it("hapus role diblokir untuk role bawaan & role yang masih dipakai", () => {
    assert.match(roleDeleteBlockReason({ isDefault: true, memberCount: 0 }) ?? "", /bawaan/);
    assert.match(roleDeleteBlockReason({ isDefault: false, memberCount: 2 }) ?? "", /dipakai/);
    assert.equal(roleDeleteBlockReason({ isDefault: false, memberCount: 0 }), null);
  });

  it("baris anggota: diri sendiri & Owner (oleh non-Owner) terkunci", () => {
    const roles = [{ id: "r-owner", isOwner: true }, { id: "r-kasir", isOwner: false }];
    const me = { ...kasir, userId: "u1" };
    assert.ok(memberActionBlockReason({ userId: "u1", role: { id: "r-kasir", name: "Kasir" } }, me, roles));
    assert.ok(memberActionBlockReason({ userId: "u2", role: { id: "r-owner", name: "Owner" } }, me, roles));
    assert.equal(memberActionBlockReason({ userId: "u2", role: { id: "r-kasir", name: "Kasir" } }, me, roles), null);
    const owner = { ...actor([], "Owner"), userId: "u1" };
    assert.equal(memberActionBlockReason({ userId: "u2", role: { id: "r-owner", name: "Owner" } }, owner, roles), null);
    // Tanpa daftar role (pelaku tanpa role.manage): fallback ke nama role.
    assert.ok(memberActionBlockReason({ userId: "u2", role: { id: "x", name: "Owner" } }, me, []));
  });

  it("slug brand: huruf kecil, angka, tanda hubung", () => {
    assert.ok(SLUG_PATTERN.test("albana-bandung-2"));
    for (const bad of ["Albana", "albana bandung", "albana_bdg", ""]) assert.equal(SLUG_PATTERN.test(bad), false, bad);
  });
});
