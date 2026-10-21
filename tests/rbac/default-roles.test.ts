// ensureDefaultRoles tidak boleh menimpa kustomisasi role bawaan brand yang sudah ada.
import "../helpers/testEnv";
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { basePrisma } from "../../server/config/prisma";
import { PERMISSIONS } from "../../server/rbac/catalog";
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

  it("Admin kustom tetap setelah ensure/seed ulang; Owner tetap punya semua kode", async () => {
    const db = basePrisma();
    const brand = await db.brand.findUniqueOrThrow({ where: { slug: "albana-clodi" } });
    const admin = await db.role.findUniqueOrThrow({ where: { brandId_name: { brandId: brand.id, name: "Admin" } } });
    const owner = await db.role.findUniqueOrThrow({ where: { brandId_name: { brandId: brand.id, name: "Owner" } } });

    const before = await codesOf(admin.id);
    const removed = before[0];
    const all = PERMISSIONS.map((p) => p.code);
    const added = all.find((c) => !before.includes(c));
    assert.ok(added, "perlu satu kode non-template untuk Admin");
    await db.rolePermission.deleteMany({ where: { roleId: admin.id, permission: { code: removed } } });
    const addedPerm = await db.permission.findUniqueOrThrow({ where: { code: added } });
    await db.rolePermission.create({ data: { roleId: admin.id, permissionId: addedPerm.id } });
    // Owner kehilangan satu kode
    await db.rolePermission.deleteMany({ where: { roleId: owner.id, permission: { code: all[0] } } });

    const custom = await codesOf(admin.id);
    await ensureDefaultRoles(db, brand.id);
    assert.deepEqual(await codesOf(admin.id), custom);
    assert.deepEqual(await codesOf(owner.id), [...all].sort());

    await db.rolePermission.deleteMany({ where: { roleId: owner.id, permission: { code: all[1] } } });
    const { runSeed } = await import("../../prisma/seeders/main");
    await runSeed();
    assert.deepEqual(await codesOf(admin.id), custom);
    assert.deepEqual(await codesOf(owner.id), [...all].sort());
  });

  it("role yang baru dibuat mendapat permission template", async () => {
    const db = basePrisma();
    const brand = await db.brand.create({ data: { name: "Fresh", slug: "fresh-dr" } });
    const roles = await ensureDefaultRoles(db, brand.id);
    assert.ok((await codesOf(roles.Admin.id)).length > 0);
    assert.ok((await codesOf(roles.Staff.id)).length > 0);
    assert.equal((await codesOf(roles.Owner.id)).length, PERMISSIONS.length);
  });
});
