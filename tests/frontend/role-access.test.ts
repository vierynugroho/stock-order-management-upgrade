// Unit test logika murni halaman Role Access (lib/role-access.ts).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  actorIsBrandAdmin,
  codesMissingFromActor,
  isPermissionLocked,
  isRoleAssignable,
  memberActionBlockReason,
  roleDeleteBlockReason,
  roleDisplayLabel,
  SLUG_PATTERN,
} from "../../lib/role-access";
import { PERMISSIONS } from "../../server/rbac/catalog";

const actor = (permissions: string[], role: string | null = "Kasir", isPlatformAdmin = false) => ({
  permissions,
  role,
  isPlatformAdmin,
});

describe("batas pemberian hak (UI)", () => {
  const kasir = actor(["order.read", "order.create", "user.invite"]);

  it("checkbox terkunci bila read-only atau pelaku tidak memiliki kodenya", () => {
    assert.equal(isPermissionLocked("order.read", kasir), false);
    assert.equal(isPermissionLocked("product.read", kasir), true);
    assert.equal(isPermissionLocked("order.read", kasir, true), true);
    assert.deepEqual(codesMissingFromActor(["order.read", "product.read"], kasir), ["product.read"]);
  });

  it("role assignable hanya bila subset; Brand Admin hanya untuk Brand Admin / Superadmin", () => {
    assert.equal(isRoleAssignable({ isBrandAdmin: false, permissionCodes: ["order.read"] }, kasir), true);
    assert.equal(isRoleAssignable({ isBrandAdmin: false, permissionCodes: ["order.read", "product.read"] }, kasir), false);
    const all = PERMISSIONS.map((p) => p.code);
    const brandAdminRole = { isBrandAdmin: true, permissionCodes: all };
    assert.equal(isRoleAssignable(brandAdminRole, actor(all, "Brand Admin")), true);
    assert.equal(isRoleAssignable(brandAdminRole, actor(all, "Superrole")), false);
    assert.equal(isRoleAssignable(brandAdminRole, actor(all, null, true)), true);
    assert.equal(actorIsBrandAdmin(actor([], null, true)), true);
  });

  it("hapus role diblokir untuk role bawaan & role yang masih dipakai", () => {
    assert.match(roleDeleteBlockReason({ isDefault: true, memberCount: 0 }) ?? "", /bawaan/);
    assert.match(roleDeleteBlockReason({ isDefault: false, memberCount: 2 }) ?? "", /dipakai/);
    assert.equal(roleDeleteBlockReason({ isDefault: false, memberCount: 0 }), null);
  });

  it("baris anggota: diri sendiri & Brand Admin (oleh non-Brand Admin) terkunci", () => {
    const roles = [{ id: "r-admin", isBrandAdmin: true }, { id: "r-kasir", isBrandAdmin: false }];
    const me = { ...kasir, userId: "u1" };
    assert.ok(memberActionBlockReason({ userId: "u1", role: { id: "r-kasir", name: "Kasir" } }, me, roles));
    assert.ok(memberActionBlockReason({ userId: "u2", role: { id: "r-admin", name: "Brand Admin" } }, me, roles));
    assert.equal(memberActionBlockReason({ userId: "u2", role: { id: "r-kasir", name: "Kasir" } }, me, roles), null);
    const brandAdmin = { ...actor([], "Brand Admin"), userId: "u1" };
    assert.equal(memberActionBlockReason({ userId: "u2", role: { id: "r-admin", name: "Brand Admin" } }, brandAdmin, roles), null);
    // Daftar role belum/tidak termuat: fallback ke nama role.
    assert.ok(memberActionBlockReason({ userId: "u2", role: { id: "x", name: "Brand Admin" } }, me, []));
  });

  it("label role: Superadmin (platform) didahulukan, lalu role brand aktif", () => {
    assert.equal(roleDisplayLabel({ isPlatformAdmin: true, role: "Brand Admin" }), "Superadmin · Brand Admin");
    assert.equal(roleDisplayLabel({ isPlatformAdmin: true, role: null }), "Superadmin");
    assert.equal(roleDisplayLabel({ isPlatformAdmin: false, role: "Brand User" }), "Brand User");
    assert.equal(roleDisplayLabel({ isPlatformAdmin: false, role: null }), "-");
    assert.equal(roleDisplayLabel(undefined), "-");
    // Mode Global (platform admin tanpa brand aktif).
    assert.equal(roleDisplayLabel({ isPlatformAdmin: true, role: null, mode: "global" }), "Superadmin · Global");
    assert.equal(roleDisplayLabel({ isPlatformAdmin: true, role: null, mode: "brand" }), "Superadmin");
    assert.equal(roleDisplayLabel({ isPlatformAdmin: false, role: null, mode: "global" }), "-");
  });

  it("slug brand: huruf kecil, angka, tanda hubung", () => {
    assert.ok(SLUG_PATTERN.test("albana-bandung-2"));
    for (const bad of ["Albana", "albana bandung", "albana_bdg", ""]) assert.equal(SLUG_PATTERN.test(bad), false, bad);
  });
});
