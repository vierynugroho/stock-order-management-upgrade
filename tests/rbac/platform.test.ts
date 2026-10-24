// Test API platform brand: hanya platform admin; buat brand + 3 role bawaan (satu transaksi), slug unik,
// tambah Brand Admin (user baru / lama) yang langsung bisa bekerja di brand barunya.
import "../helpers/testEnv";
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import * as categoriesRoute from "../../app/api/categories/route";
import * as brandsRoute from "../../app/api/platform/brands/route";
import * as brandMembersRoute from "../../app/api/platform/brands/[id]/members/route";
import * as brandRolesRoute from "../../app/api/platform/brands/[id]/roles/route";
import { basePrisma } from "../../server/config/prisma";
import { PERMISSIONS } from "../../server/rbac/catalog";
import { migrateTestDb, withClient } from "../helpers/db";
import { call, loginAs } from "../helpers/http";

const SUPERADMIN = { email: "superadmin@albana.com", password: "superadmin-albana-clodi-250425" };
const ADMIN = { email: "admin1@albana.com", password: "admin-albana-clodi-123" };
const FORBIDDEN = "Forbidden - hanya platform admin";

let adminToken: string;
let superToken: string;
let brandCId: string;

const createBrand = (token: string, json: unknown) =>
  call(brandsRoute.POST, { url: "/api/platform/brands", method: "POST", token, json });
const addBrandAdmin = (id: string, token: string, json: unknown) =>
  call(brandMembersRoute.POST, { url: `/api/platform/brands/${id}/members`, method: "POST", token, params: { id }, json });
const brandRoles = (id: string, token?: string) =>
  call(brandRolesRoute.GET, { url: `/api/platform/brands/${id}/roles`, token, params: { id } });

describe("API platform brand", () => {
  before(async () => {
    await migrateTestDb();
    const { runSeed } = await import("../../prisma/seeders/main");
    await runSeed();
    adminToken = await loginAs(ADMIN.email, ADMIN.password);
    superToken = await loginAs(SUPERADMIN.email, SUPERADMIN.password);
  });
  after(async () => {
    await basePrisma().$disconnect();
  });

  it("bukan platform admin → 403 di semua endpoint", async () => {
    const list = await call(brandsRoute.GET, { url: "/api/platform/brands", token: adminToken });
    assert.equal(list.status, 403);
    assert.equal(list.body.message, FORBIDDEN);
    const create = await createBrand(adminToken, { name: "X", slug: "x" });
    assert.equal(create.status, 403);
    assert.equal(create.body.message, FORBIDDEN);
    const owner = await addBrandAdmin("00000000-0000-4000-8000-000000000000", adminToken, { email: "a@b.co" });
    assert.equal(owner.status, 403);
    assert.equal(owner.body.message, FORBIDDEN);
    const roles = await brandRoles("00000000-0000-4000-8000-000000000000", adminToken);
    assert.equal(roles.status, 403);
    assert.equal(roles.body.message, FORBIDDEN);
    assert.equal((await call(brandsRoute.GET, { url: "/api/platform/brands" })).status, 401);
    assert.equal((await brandRoles("00000000-0000-4000-8000-000000000000")).status, 401);
  });

  it("superadmin membuat brand-c → 201 dengan role bawaan Brand Admin/Brand User saja", async () => {
    const res = await createBrand(superToken, { name: "Brand C", slug: "brand-c", email: "c@brand.test", phoneNumber: "0812", address: "Jl. C" });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    brandCId = res.body.responseObject.id;
    const roles = await basePrisma().role.findMany({ where: { brandId: brandCId }, select: { name: true, isDefault: true } });
    assert.deepEqual(roles.map((r) => r.name).sort(), ["Brand Admin", "Brand User"]);
    assert.deepEqual(
      (res.body.responseObject.roles as { name: string }[]).map((r) => r.name).sort(),
      ["Brand Admin", "Brand User"],
    );
    assert.ok(roles.every((r) => r.isDefault));
  });

  it("validasi: slug tidak valid / nama kosong → 400; slug duplikat → 409", async () => {
    for (const slug of ["Brand C", "brand_c", "BRAND", ""]) {
      assert.equal((await createBrand(superToken, { name: "Z", slug })).status, 400, slug);
    }
    assert.equal((await createBrand(superToken, { slug: "ok-slug" })).status, 400);
    assert.equal((await createBrand(superToken, { name: "Dup", slug: "brand-c" })).status, 409);
    assert.equal(await basePrisma().brand.count({ where: { slug: "brand-c" } }), 1);
  });

  it("GET daftar brand memuat memberCount", async () => {
    const res = await call(brandsRoute.GET, { url: "/api/platform/brands", token: superToken });
    assert.equal(res.status, 200);
    const list = res.body.responseObject as { slug: string; memberCount: number; isActive: boolean }[];
    assert.equal(list.find((b) => b.slug === "brand-c")?.memberCount, 0);
    const expected = await basePrisma().userBrandRole.count({ where: { brand: { slug: "albana-clodi" } } });
    assert.ok(expected > 0);
    assert.equal(list.find((b) => b.slug === "albana-clodi")?.memberCount, expected);
  });

  it("brand-c: tambah Brand Admin baru → login berisi brand-c sebagai Brand Admin dan bisa POST /api/categories", async () => {
    const email = "owner-c@test.local";
    const password = "rahasia-owner-c";
    const res = await addBrandAdmin(brandCId, superToken, { email, fullname: "Brand Admin C", password, roleId: "diabaikan" });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.responseObject.role.name, "Brand Admin");

    const login = await call((await import("../../app/api/auth/login/route")).POST, {
      url: "/api/auth/login",
      json: { email, password },
    });
    assert.equal(login.status, 200);
    const brands = login.body.responseObject.brands as { slug: string; role: { name: string } }[];
    const bc = brands.find((b) => b.slug === "brand-c");
    assert.ok(bc, JSON.stringify(brands));
    assert.equal(bc.role.name, "Brand Admin");

    const token = login.body.responseObject.token as string;
    const cat = await call(categoriesRoute.POST, { url: "/api/categories", token, json: { name: "Kategori C" } });
    assert.equal(cat.status, 201, JSON.stringify(cat.body));
    const row = await basePrisma().category.findFirstOrThrow({ where: { name: "Kategori C" } });
    assert.equal(row.brandId, brandCId);
  });

  it("user lama hanya ditautkan (password tak berubah); sudah anggota → 409; user baru tanpa fullname/password → 400", async () => {
    const before = await basePrisma().user.findUniqueOrThrow({ where: { email: ADMIN.email } });
    const res = await addBrandAdmin(brandCId, superToken, { email: ADMIN.email, fullname: "Ganti", password: "password-baru-1" });
    assert.equal(res.status, 201);
    const after = await basePrisma().user.findUniqueOrThrow({ where: { email: ADMIN.email } });
    assert.equal(after.password, before.password);
    assert.equal(after.fullname, before.fullname);
    assert.equal((await addBrandAdmin(brandCId, superToken, { email: ADMIN.email })).status, 409);
    assert.equal((await addBrandAdmin(brandCId, superToken, { email: "baru@test.local" })).status, 400);
    assert.equal((await addBrandAdmin(brandCId, superToken, { email: "pendek@test.local", fullname: "P", password: "short" })).status, 400);
  });

  it("brand tidak ada → 404 'Data tidak ditemukan'; id bukan uuid → 400; field berbahaya diabaikan", async () => {
    const miss = await addBrandAdmin("00000000-0000-4000-8000-000000000000", superToken, { email: "x@test.local", fullname: "X", password: "password-1" });
    assert.equal(miss.status, 404);
    assert.equal(miss.body.message, "Data tidak ditemukan");
    assert.equal((await addBrandAdmin("bukan-uuid", superToken, { email: "x@test.local" })).status, 400);

    const res = await addBrandAdmin(brandCId, superToken, {
      email: "evil@test.local", fullname: "Evil", password: "password-1", isPlatformAdmin: true,
    });
    assert.equal(res.status, 201);
    assert.equal((await basePrisma().user.findUniqueOrThrow({ where: { email: "evil@test.local" } })).isPlatformAdmin, false);
  });

  it("tambah Brand Admin ke brand isActive = false → 201 (Superadmin menyiapkan brand sebelum diaktifkan)", async () => {
    const created = await createBrand(superToken, { name: "Brand Nonaktif", slug: "brand-nonaktif" });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const id = created.body.responseObject.id as string;
    await basePrisma().brand.update({ where: { id }, data: { isActive: false } });

    const res = await addBrandAdmin(id, superToken, { email: "owner-nonaktif@test.local", fullname: "Brand Admin N", password: "password-1" });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.responseObject.role.name, "Brand Admin");
    assert.equal(await basePrisma().userBrandRole.count({ where: { brandId: id } }), 1);
  });

  it("GET role per brand: 404/400, urutan Brand Admin → bawaan lain → kustom (alfabet), anggota tanpa field sensitif", async () => {
    const miss = await brandRoles("00000000-0000-4000-8000-000000000000", superToken);
    assert.equal(miss.status, 404);
    assert.equal(miss.body.message, "Data tidak ditemukan");
    assert.equal((await brandRoles("bukan-uuid", superToken)).status, 400);

    // Role kustom di brand-c (dibuat urutan terbalik agar urutan alfabet benar-benar diuji) + satu anggota.
    const db = basePrisma();
    const productRead = await db.permission.findUniqueOrThrow({ where: { code: "product.read" } });
    const orderRead = await db.permission.findUniqueOrThrow({ where: { code: "order.read" } });
    const zeta = await db.role.create({
      data: { brandId: brandCId, name: "Zeta", rolePermissions: { create: [{ permissionId: productRead.id }, { permissionId: orderRead.id }] } },
    });
    await db.role.create({ data: { brandId: brandCId, name: "beta" } });
    await db.role.create({ data: { brandId: brandCId, name: "Alfa" } });
    const kasir = await db.user.create({ data: { email: "kasir-c@test.local", fullname: "Kasir C", password: "hash-rahasia" } });
    await db.userBrandRole.create({ data: { userId: kasir.id, brandId: brandCId, roleId: zeta.id } });

    const res = await brandRoles(brandCId, superToken);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const body = res.body.responseObject;
    assert.deepEqual(body.brand, { id: brandCId, name: "Brand C", slug: "brand-c" });
    type Row = {
      id: string; name: string; isDefault: boolean; isBrandAdmin: boolean; permissionCount: number; memberCount: number;
      members: { userId: string; fullname: string | null; email: string | null }[];
    };
    const roles = body.roles as Row[];
    assert.deepEqual(roles.map((r) => r.name), ["Brand Admin", "Brand User", "Alfa", "beta", "Zeta"]);
    assert.deepEqual(roles.map((r) => r.isDefault), [true, true, false, false, false]);
    assert.deepEqual(roles.map((r) => r.isBrandAdmin), [true, false, false, false, false]);

    const [admin, user, alfa, , z] = roles;
    assert.equal(admin.permissionCount, PERMISSIONS.length);
    assert.ok(user.permissionCount > 0 && user.permissionCount < PERMISSIONS.length);
    assert.equal(alfa.permissionCount, 0);
    assert.equal(alfa.memberCount, 0);
    assert.deepEqual(alfa.members, []);
    assert.equal(z.permissionCount, 2);
    assert.equal(z.memberCount, 1);
    assert.deepEqual(z.members, [{ userId: kasir.id, fullname: "Kasir C", email: "kasir-c@test.local" }]);

    const adminRows = await db.userBrandRole.count({ where: { brandId: brandCId, role: { name: "Brand Admin" } } });
    assert.ok(adminRows >= 2);
    assert.equal(admin.memberCount, adminRows);
    assert.equal(admin.members.length, adminRows);
    assert.ok(admin.members.some((m) => m.email === "owner-c@test.local"));
    for (const r of roles) {
      assert.deepEqual(Object.keys(r).sort(), ["id", "isBrandAdmin", "isDefault", "memberCount", "members", "name", "permissionCount"]);
      for (const m of r.members) assert.deepEqual(Object.keys(m).sort(), ["email", "fullname", "userId"]);
    }
    assert.ok(!/password/i.test(JSON.stringify(res.body)));
    assert.ok(!JSON.stringify(res.body).includes("hash-rahasia"));
  });

  it("P2002 selain slug saat membuat brand → 500, bukan 'slug sudah dipakai'", async () => {
    // Index unik sementara pada brands.name memaksa pelanggaran unik di kolom selain slug.
    await withClient((c) => c.query(`CREATE UNIQUE INDEX tmp_brands_name_key ON brands (name)`));
    try {
      const res = await createBrand(superToken, { name: "Brand C", slug: "brand-c-lain" });
      assert.equal(res.status, 500, JSON.stringify(res.body));
      assert.notEqual(res.body.message, "Slug brand sudah digunakan");
    } finally {
      await withClient((c) => c.query(`DROP INDEX tmp_brands_name_key`));
    }
    assert.equal(await basePrisma().brand.count({ where: { slug: "brand-c-lain" } }), 0);
  });

  it("kegagalan saat membuat role → transaksi rollback, tidak ada brand yatim", async () => {
    // Trigger sementara di DB uji memaksa insert role "Brand User" (role kedua) gagal di tengah transaksi.
    await withClient(async (c) => {
      await c.query(`CREATE FUNCTION fail_staff() RETURNS trigger AS $$ BEGIN IF NEW.name = 'Brand User' THEN RAISE EXCEPTION 'boom'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
      await c.query(`CREATE TRIGGER fail_staff_trg BEFORE INSERT ON roles FOR EACH ROW EXECUTE FUNCTION fail_staff()`);
    });
    try {
      assert.equal((await createBrand(superToken, { name: "Gagal", slug: "brand-gagal" })).status, 500);
    } finally {
      await withClient(async (c) => {
        await c.query(`DROP TRIGGER fail_staff_trg ON roles`);
        await c.query(`DROP FUNCTION fail_staff()`);
      });
    }
    assert.equal(await basePrisma().brand.count({ where: { slug: "brand-gagal" } }), 0);
    assert.equal(await basePrisma().role.count({ where: { brand: { slug: "brand-gagal" } } }), 0);
  });
});
