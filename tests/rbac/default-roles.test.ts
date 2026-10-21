// ensureDefaultRoles tidak boleh menimpa kustomisasi role bawaan brand yang sudah ada; role kustom warisan "Admin"
// dari seeder hanya dibuat bila belum ada.
import "../helpers/testEnv";
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { ensureLegacyAdminRole } from "../../prisma/seeders/rolePermissionSeeder";
import { basePrisma } from "../../server/config/prisma";
import { DEFAULT_ROLES, LEGACY_ADMIN_PERMISSIONS, PERMISSIONS } from "../../server/rbac/catalog";
import { ensureDefaultRoles } from "../../server/rbac/defaultRoles";
import { migrateTestDb } from "../helpers/db";

const codesOf = async (roleId: string) =>
  (await basePrisma().rolePermission.findMany({ where: { roleId }, select: { permission: { select: { code: true } } } }))
    .map((r) => r.permission.code)
    .sort();

describe("ensureDefaultRoles tidak menimpa kustomisasi", () => {
  before(async () => {
    await migrateTestDb();
    const { runSeed } = await import("../../prisma/seeders/main");
    await runSeed();
  });
  after(async () => {
    await basePrisma().$disconnect();
  });

  it("Admin kustom warisan: set hasil seed brand baru = set hasil migrasi 007 + 012 + 013", async () => {
    const db = basePrisma();
    const migrated = await db.role.findFirstOrThrow({ where: { brand: { slug: "albana-clodi" }, name: "Admin" } });
    const brand = await db.brand.create({ data: { name: "Seed Fresh", slug: "seed-fresh-dr" } });
    const seeded = await ensureLegacyAdminRole(db, brand.id);
    assert.deepEqual(await codesOf(seeded.id), await codesOf(migrated.id));
    assert.deepEqual(await codesOf(migrated.id), [...LEGACY_ADMIN_PERMISSIONS].sort());
  });

  it("Brand User & Admin kustom tetap setelah ensure/seed ulang; Brand Admin tetap punya semua kode", async () => {
    const db = basePrisma();
    const brand = await db.brand.findUniqueOrThrow({ where: { slug: "albana-clodi" } });
    const brandUser = await db.role.findUniqueOrThrow({ where: { brandId_name: { brandId: brand.id, name: "Brand User" } } });
    const admin = await db.role.findUniqueOrThrow({ where: { brandId_name: { brandId: brand.id, name: "Admin" } } });
    const brandAdmin = await db.role.findUniqueOrThrow({
      where: { brandId_name: { brandId: brand.id, name: "Brand Admin" } },
    });
    assert.equal(brandUser.isDefault, true);
    assert.equal(brandAdmin.isDefault, true);
    assert.equal(admin.isDefault, false);

    const all = PERMISSIONS.map((p) => p.code);
    for (const role of [brandUser, admin]) {
      const before = await codesOf(role.id);
      const added = all.find((c) => !before.includes(c));
      assert.ok(added, `perlu satu kode non-template untuk ${role.name}`);
      await db.rolePermission.deleteMany({ where: { roleId: role.id, permission: { code: before[0] } } });
      const addedPerm = await db.permission.findUniqueOrThrow({ where: { code: added } });
      await db.rolePermission.create({ data: { roleId: role.id, permissionId: addedPerm.id } });
    }
    // Brand Admin kehilangan satu kode
    await db.rolePermission.deleteMany({ where: { roleId: brandAdmin.id, permission: { code: all[0] } } });

    const customUser = await codesOf(brandUser.id);
    const customAdmin = await codesOf(admin.id);
    await ensureDefaultRoles(db, brand.id);
    assert.deepEqual(await codesOf(brandUser.id), customUser);
    assert.deepEqual(await codesOf(brandAdmin.id), [...all].sort());

    await db.rolePermission.deleteMany({ where: { roleId: brandAdmin.id, permission: { code: all[1] } } });
    const { runSeed } = await import("../../prisma/seeders/main");
    await runSeed();
    assert.deepEqual(await codesOf(brandUser.id), customUser);
    assert.deepEqual(await codesOf(admin.id), customAdmin);
    assert.deepEqual(await codesOf(brandAdmin.id), [...all].sort());
    assert.equal((await db.role.findUniqueOrThrow({ where: { id: admin.id } })).isDefault, false);
  });

  it("brand baru hanya mendapat Brand Admin & Brand User dengan permission template", async () => {
    const db = basePrisma();
    const brand = await db.brand.create({ data: { name: "Fresh", slug: "fresh-dr" } });
    const roles = await ensureDefaultRoles(db, brand.id);
    assert.deepEqual(Object.keys(roles).sort(), ["Brand Admin", "Brand User"]);
    const template = DEFAULT_ROLES.find((r) => r.name === "Brand User")?.permissions;
    assert.ok(Array.isArray(template));
    assert.deepEqual(await codesOf(roles["Brand User"].id), [...template].sort());
    assert.equal((await codesOf(roles["Brand Admin"].id)).length, PERMISSIONS.length);
    const created = await db.role.findMany({ where: { brandId: brand.id }, select: { name: true, isDefault: true } });
    assert.deepEqual(
      created.sort((a, b) => a.name.localeCompare(b.name)),
      [
        { name: "Brand Admin", isDefault: true },
        { name: "Brand User", isDefault: true },
      ],
    );
  });

  it("seeder: Admin kustom warisan dibuat bila belum ada (LEGACY_ADMIN_PERMISSIONS), tidak diubah bila sudah ada", async () => {
    const db = basePrisma();
    const brand = await db.brand.create({ data: { name: "Legacy", slug: "legacy-dr" } });
    const created = await ensureLegacyAdminRole(db, brand.id);
    const row = await db.role.findUniqueOrThrow({ where: { id: created.id } });
    assert.deepEqual({ name: row.name, isDefault: row.isDefault }, { name: "Admin", isDefault: false });
    assert.deepEqual(await codesOf(created.id), [...LEGACY_ADMIN_PERMISSIONS].sort());

    await db.rolePermission.deleteMany({ where: { roleId: created.id, permission: { code: "order.read" } } });
    const custom = await codesOf(created.id);
    const again = await ensureLegacyAdminRole(db, brand.id);
    assert.equal(again.id, created.id);
    assert.deepEqual(await codesOf(created.id), custom);
  });
});
