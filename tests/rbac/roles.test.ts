// Test API katalog permission & role per brand: validasi kode, nama unik, role Brand Admin/bawaan terkunci, role yang
// dipakai tidak bisa dihapus, batas pemberian hak (role kustom hanya berisi permission milik pelaku), isolasi brand.
import "../helpers/testEnv";
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import * as permissionsRoute from "../../app/api/permissions/route";
import * as roleIdRoute from "../../app/api/roles/[id]/route";
import * as rolesRoute from "../../app/api/roles/route";
import { basePrisma } from "../../server/config/prisma";
import { PERMISSIONS } from "../../server/rbac/catalog";
import { migrateTestDb } from "../helpers/db";
import { call, loginAs, loginToBrand, tokenFor } from "../helpers/http";

const SUPERADMIN = { email: "superadmin@albana.com", password: "superadmin-albana-clodi-250425" };
const ADMIN = { email: "admin1@albana.com", password: "admin-albana-clodi-123" };
const NOT_IN_BRAND = "Data tidak ditemukan di brand aktif";

let brandId: string;
let brandB: string;
let ownerToken: string;
let adminToken: string;
let pengelolaToken: string;
let roleIds: Record<string, string>;
let roleBId: string;
let kasirId: string;

const roleCodes = async (roleId: string) =>
  (
    await basePrisma().rolePermission.findMany({ where: { roleId }, select: { permission: { select: { code: true } } } })
  )
    .map((rp) => rp.permission.code)
    .sort();

describe("API role & permission", () => {
  before(async () => {
    await migrateTestDb();
    const { runSeed } = await import("../../prisma/seeders/main");
    await runSeed();
    const base = basePrisma();
    brandId = (await base.brand.findUniqueOrThrow({ where: { slug: "albana-clodi" } })).id;
    const roles = await base.role.findMany({ where: { brandId }, select: { id: true, name: true } });
    roleIds = Object.fromEntries(roles.map((r) => [r.name, r.id]));
    // Superadmin mulai di mode Global; masuk ke brand default (di sana ia anggota Brand Admin).
    ownerToken = await loginToBrand(SUPERADMIN.email, SUPERADMIN.password, brandId);
    adminToken = await loginAs(ADMIN.email, ADMIN.password);

    // Brand B dengan satu role (untuk uji isolasi)
    brandB = (await base.brand.create({ data: { name: "Brand B Roles", slug: "brand-b-roles" } })).id;
    roleBId = (await base.role.create({ data: { brandId: brandB, name: "Rahasia B" } })).id;

    // Role kustom Pengelola: role.manage + order.read, tanpa order.delete
    const perms = await base.permission.findMany({ where: { code: { in: ["role.manage", "order.read"] } } });
    const pengelola = await base.role.create({
      data: { brandId, name: "Pengelola", rolePermissions: { create: perms.map((p) => ({ permissionId: p.id })) } },
    });
    const user = await base.user.create({ data: { email: "pengelola@test.local", fullname: "Pengelola" } });
    await base.userBrandRole.create({ data: { userId: user.id, brandId, roleId: pengelola.id } });
    pengelolaToken = tokenFor(user.id, brandId);
  });

  after(async () => {
    await basePrisma().$disconnect();
  });

  // ---------------------------------------------------------------- permissions
  it("GET /api/permissions: dikelompokkan per resource, total kode = PERMISSIONS.length", async () => {
    const res = await call(permissionsRoute.GET, { url: "/api/permissions", token: ownerToken });
    assert.equal(res.status, 200);
    const groups = res.body.responseObject as { resource: string; permissions: { code: string; action: string; description: string }[] }[];
    const codes = groups.flatMap((g) => g.permissions.map((p) => p.code));
    assert.equal(codes.length, PERMISSIONS.length);
    assert.deepEqual(new Set(codes), new Set(PERMISSIONS.map((p) => p.code)));
    assert.equal(new Set(groups.map((g) => g.resource)).size, groups.length, "resource unik per grup");
    const order = groups.find((g) => g.resource === "order");
    assert.ok(order);
    assert.deepEqual(order.permissions.find((p) => p.code === "order.read"), {
      code: "order.read",
      action: "read",
      description: "Melihat order",
    });
    for (const g of groups) for (const p of g.permissions) assert.ok(p.code.startsWith(`${g.resource}.`), p.code);
  });

  it("GET /api/permissions tanpa role.manage (Admin) → 403", async () => {
    const res = await call(permissionsRoute.GET, { url: "/api/permissions", token: adminToken });
    assert.equal(res.status, 403);
    assert.equal(res.body.message, "Forbidden - tidak memiliki izin role.manage");
  });

  // ---------------------------------------------------------------- list & create
  it("GET /api/roles: role bawaan dengan isBrandAdmin, memberCount, permissionCodes", async () => {
    const res = await call(rolesRoute.GET, { url: "/api/roles", token: ownerToken });
    assert.equal(res.status, 200);
    const list = res.body.responseObject as {
      id: string;
      name: string;
      isDefault: boolean;
      isBrandAdmin: boolean;
      memberCount: number;
      permissionCodes: string[];
    }[];
    const byName = new Map(list.map((r) => [r.name, r]));
    assert.ok(!list.some((r) => r.id === roleBId), "role brand lain tidak ikut");
    const brandAdmin = byName.get("Brand Admin");
    assert.ok(brandAdmin);
    assert.equal(brandAdmin.isBrandAdmin, true);
    assert.equal(brandAdmin.isDefault, true);
    assert.equal(brandAdmin.memberCount, 1);
    assert.equal(brandAdmin.permissionCodes.length, PERMISSIONS.length);
    const brandUser = byName.get("Brand User");
    assert.ok(brandUser);
    assert.equal(brandUser.isBrandAdmin, false);
    assert.equal(brandUser.isDefault, true);
    // Admin = role kustom warisan (bukan bawaan) untuk user ADMIN lama.
    const admin = byName.get("Admin");
    assert.ok(admin);
    assert.equal(admin.isBrandAdmin, false);
    assert.equal(admin.isDefault, false);
    assert.equal(admin.memberCount, 10);
    assert.ok(!admin.permissionCodes.includes("role.manage"));
    assert.equal(byName.get("Pengelola")?.isDefault, false);
  });

  it("Brand Admin membuat role Kasir [order.read, order.create] → 201; brandId di body diabaikan", async () => {
    const res = await call(rolesRoute.POST, {
      url: "/api/roles",
      token: ownerToken,
      json: { name: "Kasir", permissionCodes: ["order.read", "order.create"], brandId: brandB, isDefault: true },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const role = res.body.responseObject;
    assert.equal(role.name, "Kasir");
    assert.equal(role.isDefault, false);
    assert.equal(role.isBrandAdmin, false);
    assert.equal(role.memberCount, 0);
    assert.deepEqual([...role.permissionCodes].sort(), ["order.create", "order.read"]);
    kasirId = role.id;
    const row = await basePrisma().role.findUniqueOrThrow({ where: { id: kasirId } });
    assert.equal(row.brandId, brandId);
    assert.equal(row.isDefault, false);
    assert.deepEqual(await roleCodes(kasirId), ["order.create", "order.read"]);
  });

  it("nama role duplikat di brand (juga beda huruf besar/kecil) → 409", async () => {
    for (const name of ["Kasir", "kasir", "Brand Admin", "brand user"]) {
      const res = await call(rolesRoute.POST, {
        url: "/api/roles",
        token: ownerToken,
        json: { name, permissionCodes: ["order.read"] },
      });
      assert.equal(res.status, 409, name);
    }
  });

  it("nama yang sama di brand lain tidak bentrok", async () => {
    const res = await call(rolesRoute.POST, {
      url: "/api/roles",
      token: ownerToken,
      json: { name: "Rahasia B", permissionCodes: [] },
    });
    assert.equal(res.status, 201);
  });

  it("kode permission tidak dikenal → 400", async () => {
    const res = await call(rolesRoute.POST, {
      url: "/api/roles",
      token: ownerToken,
      json: { name: "Aneh", permissionCodes: ["order.read", "x.y"] },
    });
    assert.equal(res.status, 400);
    assert.match(res.body.message, /x\.y/);
    assert.equal(await basePrisma().role.count({ where: { brandId, name: "Aneh" } }), 0);
  });

  it("validasi body: nama kosong / > 50 karakter / permissionCodes bukan array → 400", async () => {
    for (const json of [
      { name: "", permissionCodes: [] },
      { name: "   ", permissionCodes: [] },
      { name: "x".repeat(51), permissionCodes: [] },
      { name: "Ok", permissionCodes: "order.read" },
      { name: "Ok" },
    ]) {
      const res = await call(rolesRoute.POST, { url: "/api/roles", token: ownerToken, json });
      assert.equal(res.status, 400, JSON.stringify(json));
    }
  });

  it("Pengelola (role.manage tanpa order.delete) membuat role berisi order.delete → 403", async () => {
    const res = await call(rolesRoute.POST, {
      url: "/api/roles",
      token: pengelolaToken,
      json: { name: "Penghapus", permissionCodes: ["order.read", "order.delete"] },
    });
    assert.equal(res.status, 403);
    assert.match(res.body.message, /^Forbidden - /);
    assert.match(res.body.message, /order\.delete/);
    assert.equal(await basePrisma().role.count({ where: { brandId, name: "Penghapus" } }), 0);
  });

  it("Pengelola membuat role berisi permission miliknya sendiri → 201", async () => {
    const res = await call(rolesRoute.POST, {
      url: "/api/roles",
      token: pengelolaToken,
      json: { name: "Pembaca Order", permissionCodes: ["order.read"] },
    });
    assert.equal(res.status, 201);
  });

  it("Pengelola menambah order.delete ke role lewat PUT → 403", async () => {
    const res = await call(roleIdRoute.PUT, {
      url: `/api/roles/${kasirId}`,
      method: "PUT",
      token: pengelolaToken,
      params: { id: kasirId },
      json: { name: "Kasir", permissionCodes: ["order.read", "order.delete"] },
    });
    assert.equal(res.status, 403);
    assert.match(res.body.message, /^Forbidden - /);
    assert.deepEqual(await roleCodes(kasirId), ["order.create", "order.read"]);
  });

  // ---------------------------------------------------------------- detail & update
  it("GET /api/roles/[id] Kasir → 200", async () => {
    const res = await call(roleIdRoute.GET, { url: `/api/roles/${kasirId}`, token: ownerToken, params: { id: kasirId } });
    assert.equal(res.status, 200);
    assert.equal(res.body.responseObject.name, "Kasir");
    assert.deepEqual([...res.body.responseObject.permissionCodes].sort(), ["order.create", "order.read"]);
  });

  it("role brand lain → 404 di GET/PUT/DELETE", async () => {
    const params = { id: roleBId };
    const get = await call(roleIdRoute.GET, { url: `/api/roles/${roleBId}`, token: ownerToken, params });
    assert.equal(get.status, 404);
    assert.equal(get.body.message, NOT_IN_BRAND);
    const put = await call(roleIdRoute.PUT, {
      url: `/api/roles/${roleBId}`,
      method: "PUT",
      token: ownerToken,
      params,
      json: { name: "Diambil", permissionCodes: ["order.read"] },
    });
    assert.equal(put.status, 404);
    const del = await call(roleIdRoute.DELETE, { url: `/api/roles/${roleBId}`, method: "DELETE", token: ownerToken, params });
    assert.equal(del.status, 404);
    const row = await basePrisma().role.findUniqueOrThrow({ where: { id: roleBId } });
    assert.equal(row.name, "Rahasia B");
  });

  it("PUT Kasir: ganti nama & permission → 200", async () => {
    const res = await call(roleIdRoute.PUT, {
      url: `/api/roles/${kasirId}`,
      method: "PUT",
      token: ownerToken,
      params: { id: kasirId },
      json: { name: "Kasir Toko", permissionCodes: ["order.read", "order.create", "customer.read"] },
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.responseObject.name, "Kasir Toko");
    assert.deepEqual(await roleCodes(kasirId), ["customer.read", "order.create", "order.read"]);
    // kembalikan
    const back = await call(roleIdRoute.PUT, {
      url: `/api/roles/${kasirId}`,
      method: "PUT",
      token: ownerToken,
      params: { id: kasirId },
      json: { name: "Kasir", permissionCodes: ["order.read", "order.create"] },
    });
    assert.equal(back.status, 200);
  });

  it("PUT dengan nama milik role lain → 409; kode tidak dikenal → 400", async () => {
    const dup = await call(roleIdRoute.PUT, {
      url: `/api/roles/${kasirId}`,
      method: "PUT",
      token: ownerToken,
      params: { id: kasirId },
      json: { name: "pengelola", permissionCodes: ["order.read"] },
    });
    assert.equal(dup.status, 409);
    const unknown = await call(roleIdRoute.PUT, {
      url: `/api/roles/${kasirId}`,
      method: "PUT",
      token: ownerToken,
      params: { id: kasirId },
      json: { name: "Kasir", permissionCodes: ["x.y"] },
    });
    assert.equal(unknown.status, 400);
  });

  it("PUT role Brand Admin → 403, permission Brand Admin tetap lengkap", async () => {
    const res = await call(roleIdRoute.PUT, {
      url: `/api/roles/${roleIds["Brand Admin"]}`,
      method: "PUT",
      token: ownerToken,
      params: { id: roleIds["Brand Admin"] },
      json: { name: "Brand Admin", permissionCodes: ["order.read"] },
    });
    assert.equal(res.status, 403);
    assert.equal(res.body.message, "Forbidden - role Brand Admin tidak bisa diubah");
    assert.equal((await roleCodes(roleIds["Brand Admin"])).length, PERMISSIONS.length);
  });

  it("PUT role bawaan (Brand User): permission boleh diubah, nama tidak → 400", async () => {
    const before = await roleCodes(roleIds["Brand User"]);
    const rename = await call(roleIdRoute.PUT, {
      url: `/api/roles/${roleIds["Brand User"]}`,
      method: "PUT",
      token: ownerToken,
      params: { id: roleIds["Brand User"] },
      json: { name: "Karyawan", permissionCodes: before },
    });
    assert.equal(rename.status, 400);
    const same = await call(roleIdRoute.PUT, {
      url: `/api/roles/${roleIds["Brand User"]}`,
      method: "PUT",
      token: ownerToken,
      params: { id: roleIds["Brand User"] },
      json: { name: "Brand User", permissionCodes: before },
    });
    assert.equal(same.status, 200);
  });

  // ---------------------------------------------------------------- delete
  it("DELETE Brand User (role bawaan) → 400", async () => {
    const res = await call(roleIdRoute.DELETE, {
      url: `/api/roles/${roleIds["Brand User"]}`,
      method: "DELETE",
      token: ownerToken,
      params: { id: roleIds["Brand User"] },
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.message, "Role bawaan tidak bisa dihapus");
    assert.ok(await basePrisma().role.findUnique({ where: { id: roleIds["Brand User"] } }));
  });

  it("DELETE Admin (kustom warisan, masih dipakai 10 anggota) → 400", async () => {
    const res = await call(roleIdRoute.DELETE, {
      url: `/api/roles/${roleIds.Admin}`,
      method: "DELETE",
      token: ownerToken,
      params: { id: roleIds.Admin },
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.message, "Role masih dipakai anggota dan tidak bisa dihapus");
    assert.ok(await basePrisma().role.findUnique({ where: { id: roleIds.Admin } }));
  });

  it("DELETE Brand Admin → 400 (role bawaan)", async () => {
    const res = await call(roleIdRoute.DELETE, {
      url: `/api/roles/${roleIds["Brand Admin"]}`,
      method: "DELETE",
      token: ownerToken,
      params: { id: roleIds["Brand Admin"] },
    });
    assert.equal(res.status, 400);
  });

  it("DELETE Kasir saat dipakai anggota → 400; setelah tidak dipakai → 200", async () => {
    const base = basePrisma();
    const user = await base.user.create({ data: { email: "kasir-roles@test.local", fullname: "Kasir" } });
    const link = await base.userBrandRole.create({ data: { userId: user.id, brandId, roleId: kasirId } });
    const inUse = await call(roleIdRoute.DELETE, {
      url: `/api/roles/${kasirId}`,
      method: "DELETE",
      token: ownerToken,
      params: { id: kasirId },
    });
    assert.equal(inUse.status, 400);
    assert.ok(await base.role.findUnique({ where: { id: kasirId } }));

    await base.userBrandRole.delete({ where: { id: link.id } });
    const ok = await call(roleIdRoute.DELETE, {
      url: `/api/roles/${kasirId}`,
      method: "DELETE",
      token: ownerToken,
      params: { id: kasirId },
    });
    assert.equal(ok.status, 200);
    assert.equal(await base.role.findUnique({ where: { id: kasirId } }), null);
    assert.equal(await base.rolePermission.count({ where: { roleId: kasirId } }), 0);
  });

  it("id bukan UUID → 400", async () => {
    const res = await call(roleIdRoute.GET, { url: "/api/roles/abc", token: ownerToken, params: { id: "abc" } });
    assert.equal(res.status, 400);
  });

  it("Admin (tanpa role.manage) ke GET/POST /api/roles → 403", async () => {
    const get = await call(rolesRoute.GET, { url: "/api/roles", token: adminToken });
    assert.equal(get.status, 403);
    const post = await call(rolesRoute.POST, {
      url: "/api/roles",
      token: adminToken,
      json: { name: "Coba", permissionCodes: [] },
    });
    assert.equal(post.status, 403);
  });

  it("GET /api/roles cukup role.manage ATAU user.invite; tulis tetap role.manage", async () => {
    const base = basePrisma();
    const withRole = async (name: string, codes: string[]) => {
      const perms = await base.permission.findMany({ where: { code: { in: codes } } });
      const role = await base.role.create({
        data: { brandId, name, rolePermissions: { create: perms.map((p) => ({ permissionId: p.id })) } },
      });
      const user = await base.user.create({ data: { email: `${name.toLowerCase().replace(/ /g, "-")}@test.local`, fullname: name } });
      await base.userBrandRole.create({ data: { userId: user.id, brandId, roleId: role.id } });
      return tokenFor(user.id, brandId);
    };

    // Pengelola anggota (user.invite saja): boleh membaca daftar role, tidak boleh membuat/mengubah.
    const inviter = await withRole("Hanya Invite", ["user.invite"]);
    const list = await call(rolesRoute.GET, { url: "/api/roles", token: inviter });
    assert.equal(list.status, 200);
    assert.ok((list.body.responseObject as { name: string }[]).some((r) => r.name === "Brand Admin"));
    const post = await call(rolesRoute.POST, {
      url: "/api/roles",
      token: inviter,
      json: { name: "Coba Hanya Invite", permissionCodes: [] },
    });
    assert.equal(post.status, 403);
    assert.equal(post.body.message, "Forbidden - tidak memiliki izin role.manage");
    const detail = await call(roleIdRoute.GET, {
      url: `/api/roles/${roleIds["Brand User"]}`,
      token: inviter,
      params: { id: roleIds["Brand User"] },
    });
    assert.equal(detail.status, 403);
    const catalog = await call(permissionsRoute.GET, { url: "/api/permissions", token: inviter });
    assert.equal(catalog.status, 403);

    // Tanpa keduanya: 403 dengan pesan any-of.
    const neither = await withRole("Hanya Order", ["order.read"]);
    const denied = await call(rolesRoute.GET, { url: "/api/roles", token: neither });
    assert.equal(denied.status, 403);
    assert.equal(denied.body.message, "Forbidden - tidak memiliki izin role.manage atau user.invite");
  });
});
