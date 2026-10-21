// Test auth brand-aware + guard permission di createHandler, lewat route handler asli (NextRequest).
import "../helpers/testEnv";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import * as catchAll from "../../app/api/[...path]/route";
import * as currentRoute from "../../app/api/auth/current/route";
import * as loginRoute from "../../app/api/auth/login/route";
import * as meRoute from "../../app/api/auth/me/route";
import * as switchBrandRoute from "../../app/api/auth/switch-brand/route";
import * as categoriesRoute from "../../app/api/categories/route";
import * as ordersRoute from "../../app/api/orders/route";
import * as reportOrdersRoute from "../../app/api/reports/orders/route";
import * as reportTransactionsRoute from "../../app/api/reports/transactions/route";
import { basePrisma } from "../../server/config/prisma";
import { currentContext } from "../../server/http/context";
import { createHandler } from "../../server/http/handler";
import { ServiceResponse } from "../../server/common/models/serviceResponse";
import { PERMISSIONS } from "../../server/rbac/catalog";
import { migrateTestDb } from "../helpers/db";
import { call, loginAs, tokenFor } from "../helpers/http";

const ADMIN = { email: "admin1@albana.com", password: "admin-albana-clodi-123" };
const SUPERADMIN = { email: "superadmin@albana.com", password: "superadmin-albana-clodi-250425" };

const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));

const decode = (token: string) => jwt.decode(token) as { id: string; activeBrandId?: string | null };

let defaultBrandId: string;
let brandB: string;
let adminId: string;
let adminToken: string;

describe("auth brand-aware + guard permission", () => {
  before(async () => {
    await migrateTestDb();
    const { runSeed } = await import("../../prisma/seeders/main");
    await runSeed();
    const base = basePrisma();
    defaultBrandId = (await base.brand.findUniqueOrThrow({ where: { slug: "albana-clodi" } })).id;
    brandB = (await base.brand.create({ data: { name: "Brand B", slug: "brand-b-auth" } })).id;
    adminId = (await base.user.findUniqueOrThrow({ where: { email: ADMIN.email } })).id;
    adminToken = await loginAs(ADMIN.email, ADMIN.password);
  });

  after(async () => {
    // Brand B fixture khusus file ini (tanpa role/keanggotaan); hapus agar tidak tertinggal untuk test lain.
    await basePrisma().brand.delete({ where: { id: brandB } });
    await basePrisma().$disconnect();
  });

  it("login admin: 200, satu brand, token membawa activeBrandId", async () => {
    const res = await call(loginRoute.POST, { url: "/api/auth/login", json: ADMIN });
    assert.equal(res.status, 200);
    const { token, brands } = res.body.responseObject;
    assert.equal(brands.length, 1);
    assert.deepEqual(brands[0], {
      id: defaultBrandId,
      name: brands[0].name,
      slug: "albana-clodi",
      role: { id: brands[0].role.id, name: "Admin" },
    });
    assert.equal(decode(token).activeBrandId, defaultBrandId);
  });

  it("login password salah → 401", async () => {
    const res = await call(loginRoute.POST, { url: "/api/auth/login", json: { ...ADMIN, password: "salah-sekali" } });
    assert.equal(res.status, 401);
  });

  it("current dengan token admin → role Admin, tanpa role.manage", async () => {
    const res = await call(currentRoute.GET, { url: "/api/auth/current", token: adminToken });
    assert.equal(res.status, 200);
    const me = res.body.responseObject;
    assert.equal(me.id, adminId);
    assert.equal(me.email, ADMIN.email);
    assert.equal(me.isPlatformAdmin, false);
    assert.equal(me.platformRole, null);
    assert.equal(me.role, "Admin");
    assert.ok(me.permissions.includes("order.read"));
    assert.ok(!me.permissions.includes("role.manage"));
    assert.ok(me.permissions.includes("category.read"));
    assert.ok(me.permissions.includes("report.orders.view"));
    assert.ok(!me.permissions.includes("report.transactions.view"));
    assert.deepEqual(me.activeBrand, { id: defaultBrandId, name: me.activeBrand.name, slug: "albana-clodi" });
    assert.equal(me.brands.length, 1);
  });

  it("current tanpa brand aktif → 200, role null, permissions kosong", async () => {
    const res = await call(currentRoute.GET, { url: "/api/auth/current", token: tokenFor(adminId, null) });
    assert.equal(res.status, 200);
    const me = res.body.responseObject;
    assert.equal(me.role, null);
    assert.deepEqual(me.permissions, []);
    assert.equal(me.activeBrand, null);
    assert.equal(me.brands.length, 1);
  });

  it("tanpa token → 401", async () => {
    const res = await call(currentRoute.GET, { url: "/api/auth/current" });
    assert.equal(res.status, 401);
  });

  it("POST /api/categories dengan token admin → 403 tidak memiliki izin category.create", async () => {
    const res = await call(categoriesRoute.POST, { url: "/api/categories", token: adminToken, json: { name: "x" } });
    assert.equal(res.status, 403);
    assert.equal(res.body.message, "Forbidden - tidak memiliki izin category.create");
  });

  it("Admin bawaan tetap bisa membaca kategori & laporan order (akses pra-migrasi), tidak laporan transaksi", async () => {
    const categories = await call(categoriesRoute.GET, { url: "/api/categories", token: adminToken });
    assert.equal(categories.status, 200, JSON.stringify(categories.body));
    const orders = await call(reportOrdersRoute.GET, { url: "/api/reports/orders", token: adminToken });
    assert.equal(orders.status, 200, JSON.stringify(orders.body));
    const transactions = await call(reportTransactionsRoute.GET, { url: "/api/reports/transactions", token: adminToken });
    assert.equal(transactions.status, 403);
    assert.equal(transactions.body.message, "Forbidden - tidak memiliki izin report.transactions.view");
  });

  it("GET /api/orders tanpa brand aktif → 403 Brand aktif belum dipilih", async () => {
    const res = await call(ordersRoute.GET, { url: "/api/orders", token: tokenFor(adminId, null) });
    assert.equal(res.status, 403);
    assert.equal(res.body.message, "Brand aktif belum dipilih");
  });

  it("token format lama { id } → 403 (bukan 500)", async () => {
    const legacy = jwt.sign({ id: adminId }, process.env.JWT_SECRET || "secret", { expiresIn: "1d" });
    const res = await call(ordersRoute.GET, { url: "/api/orders", token: legacy });
    assert.equal(res.status, 403);
    assert.equal(res.body.message, "Brand aktif belum dipilih");
  });

  it("token ke brand yang bukan keanggotaannya → 403 Brand aktif belum dipilih", async () => {
    const res = await call(ordersRoute.GET, { url: "/api/orders", token: tokenFor(adminId, brandB) });
    assert.equal(res.status, 403);
    assert.equal(res.body.message, "Brand aktif belum dipilih");
  });

  it("GET /api/orders dengan token admin → 200 (roles lama: cukup brand aktif + anggota)", async () => {
    const res = await call(ordersRoute.GET, { url: "/api/orders", token: adminToken });
    assert.equal(res.status, 200);
  });

  it("switch-brand admin ke brand B (bukan anggota) → 403", async () => {
    const res = await call(switchBrandRoute.POST, {
      url: "/api/auth/switch-brand",
      token: adminToken,
      json: { brandId: brandB },
    });
    assert.equal(res.status, 403);
    assert.equal(res.body.message, "Forbidden - bukan anggota brand ini");
  });

  it("switch-brand body tidak valid → 400", async () => {
    const res = await call(switchBrandRoute.POST, {
      url: "/api/auth/switch-brand",
      token: adminToken,
      json: { brandId: "bukan-uuid" },
    });
    assert.equal(res.status, 400);
  });

  it("switch-brand admin ke brand sendiri → 200 dengan token baru", async () => {
    const res = await call(switchBrandRoute.POST, {
      url: "/api/auth/switch-brand",
      token: tokenFor(adminId, null),
      json: { brandId: defaultBrandId },
    });
    assert.equal(res.status, 200);
    assert.equal(decode(res.body.responseObject.token).activeBrandId, defaultBrandId);
  });

  it("superadmin (platform admin) switch ke brand B → 200, semua permission", async () => {
    const saToken = await loginAs(SUPERADMIN.email, SUPERADMIN.password);
    const res = await call(switchBrandRoute.POST, {
      url: "/api/auth/switch-brand",
      token: saToken,
      json: { brandId: brandB },
    });
    assert.equal(res.status, 200);
    const token = res.body.responseObject.token;
    assert.equal(decode(token).activeBrandId, brandB);

    const cur = await call(currentRoute.GET, { url: "/api/auth/current", token });
    assert.equal(cur.status, 200);
    const me = cur.body.responseObject;
    assert.equal(me.isPlatformAdmin, true);
    assert.equal(me.platformRole, "Superadmin");
    assert.equal(me.permissions.length, PERMISSIONS.length);
    assert.equal(me.role, null); // bukan anggota brand B

    // Di brand default superadmin adalah anggota dengan role Brand Admin.
    const back = await call(switchBrandRoute.POST, {
      url: "/api/auth/switch-brand",
      token: saToken,
      json: { brandId: defaultBrandId },
    });
    assert.equal(back.status, 200);
    const home = await call(currentRoute.GET, { url: "/api/auth/current", token: back.body.responseObject.token });
    assert.equal(home.body.responseObject.platformRole, "Superadmin");
    assert.equal(home.body.responseObject.role, "Brand Admin");
    assert.equal(me.activeBrand.id, brandB);
    // platform admin melihat semua brand aktif
    assert.ok(me.brands.some((b: { id: string }) => b.id === brandB));
  });

  it("PATCH /api/auth/me tanpa brand aktif → 200 (izin dicek hanya bila ada brand)", async () => {
    const before = await basePrisma().user.findUniqueOrThrow({ where: { id: adminId } });
    try {
      const res = await call(meRoute.PATCH, {
        method: "PATCH",
        url: "/api/auth/me",
        token: tokenFor(adminId, null),
        json: { phoneNumber: "08123" },
      });
      assert.equal(res.status, 200);
    } finally {
      await basePrisma().user.update({ where: { id: adminId }, data: { phoneNumber: before.phoneNumber } });
    }
  });

  it("PATCH /api/auth/me dengan brand aktif dan role tanpa auth.update-profile → 403", async () => {
    const base = basePrisma();
    const perm = await base.permission.findUniqueOrThrow({ where: { code: "auth.update-profile" } });
    const role = await base.role.findUniqueOrThrow({ where: { brandId_name: { brandId: defaultBrandId, name: "Admin" } } });
    await base.rolePermission.delete({ where: { roleId_permissionId: { roleId: role.id, permissionId: perm.id } } });
    try {
      const res = await call(meRoute.PATCH, {
        method: "PATCH",
        url: "/api/auth/me",
        token: adminToken,
        json: { phoneNumber: "08123" },
      });
      assert.equal(res.status, 403);
      assert.equal(res.body.message, "Forbidden - tidak memiliki izin auth.update-profile");
    } finally {
      await base.rolePermission.create({ data: { roleId: role.id, permissionId: perm.id } });
    }
  });

  it("PATCH /api/auth/me mengabaikan field di luar profil (isPlatformAdmin)", async () => {
    const before = await basePrisma().user.findUniqueOrThrow({ where: { id: adminId } });
    try {
      const res = await call(meRoute.PATCH, {
        method: "PATCH",
        url: "/api/auth/me",
        token: adminToken,
        json: { fullname: "Admin Satu", isPlatformAdmin: true },
      });
      assert.equal(res.status, 200);
      const u = await basePrisma().user.findUniqueOrThrow({ where: { id: adminId } });
      assert.equal(u.isPlatformAdmin, false);
      assert.equal(u.fullname, "Admin Satu");
    } finally {
      await basePrisma().user.update({
        where: { id: adminId },
        data: { fullname: before.fullname, isPlatformAdmin: before.isPlatformAdmin },
      });
    }
  });

  it("guard, schema, dan handler berjalan di dalam konteks { userId, brandId }", async () => {
    const seen: unknown[] = [];
    const probe = createHandler(
      {
        permission: "order.read",
        guards: [
          async () => {
            seen.push(currentContext());
            return null;
          },
        ],
      },
      async ({ brandId, access }) => {
        seen.push(currentContext());
        return ServiceResponse.success("ok", { brandId, role: access?.role?.name });
      },
    );
    const res = await call(probe, { token: adminToken });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.responseObject, { brandId: defaultBrandId, role: "Admin" });
    assert.deepEqual(seen, [
      { userId: adminId, brandId: defaultBrandId },
      { userId: adminId, brandId: defaultBrandId },
    ]);
  });

  it("platformAdmin: admin biasa 403, superadmin 200", async () => {
    const probe = createHandler({ platformAdmin: true }, async () => ServiceResponse.success("ok", null));
    const res = await call(probe, { token: adminToken });
    assert.equal(res.status, 403);
    assert.equal(res.body.message, "Forbidden - hanya platform admin");
    const saToken = await loginAs(SUPERADMIN.email, SUPERADMIN.password);
    assert.equal((await call(probe, { token: saToken })).status, 200);
  });

  it("token dengan id bukan uuid → 401 (bukan 500)", async () => {
    const bad = jwt.sign({ id: "bukan-uuid" }, process.env.JWT_SECRET || "secret");
    const res = await call(ordersRoute.GET, { url: "/api/orders", token: bad });
    assert.equal(res.status, 401);
  });

  it("brand isActive = false: tidak ada di login, switch-brand 403, token ber-brand itu 403", async () => {
    const base = basePrisma();
    const email = "inactive-brand-fixture@albana.com";
    const password = "fixture-password-123";
    const inactive = await base.brand.create({ data: { name: "Brand Nonaktif", slug: "brand-nonaktif-auth", isActive: false } });
    const user = await base.user.create({ data: { email, fullname: "Fixture", password: await bcrypt.hash(password, 10) } });
    try {
      const defaultAdmin = await base.role.findUniqueOrThrow({
        where: { brandId_name: { brandId: defaultBrandId, name: "Admin" } },
      });
      const inactiveRole = await base.role.create({
        data: {
          brandId: inactive.id,
          name: "Admin",
          rolePermissions: { create: { permission: { connect: { code: "order.read" } } } },
        },
      });
      await base.userBrandRole.createMany({
        data: [
          { userId: user.id, brandId: defaultBrandId, roleId: defaultAdmin.id },
          { userId: user.id, brandId: inactive.id, roleId: inactiveRole.id },
        ],
      });

      const login = await call(loginRoute.POST, { url: "/api/auth/login", json: { email, password } });
      assert.equal(login.status, 200);
      const ids = login.body.responseObject.brands.map((b: { id: string }) => b.id);
      assert.deepEqual(ids, [defaultBrandId]);

      const sw = await call(switchBrandRoute.POST, {
        url: "/api/auth/switch-brand",
        token: login.body.responseObject.token,
        json: { brandId: inactive.id },
      });
      assert.equal(sw.status, 403);

      const res = await call(ordersRoute.GET, { url: "/api/orders", token: tokenFor(user.id, inactive.id) });
      assert.equal(res.status, 403);
      assert.equal(res.body.message, "Brand aktif belum dipilih");
    } finally {
      await base.user.delete({ where: { id: user.id } });
      await base.role.deleteMany({ where: { brandId: inactive.id } });
      await base.brand.delete({ where: { id: inactive.id } });
    }
  });

  it("keanggotaan dicabut setelah token terbit → request berikutnya 403", async () => {
    const base = basePrisma();
    const email = "revoked-fixture@albana.com";
    const password = "fixture-password-123";
    const role = await base.role.findUniqueOrThrow({ where: { brandId_name: { brandId: defaultBrandId, name: "Admin" } } });
    const user = await base.user.create({
      data: {
        email,
        fullname: "Fixture",
        password: await bcrypt.hash(password, 10),
        userBrandRoles: { create: { brandId: defaultBrandId, roleId: role.id } },
      },
    });
    try {
      const token = await loginAs(email, password);
      assert.equal((await call(ordersRoute.GET, { url: "/api/orders", token })).status, 200);

      await base.userBrandRole.deleteMany({ where: { userId: user.id } });

      const res = await call(ordersRoute.GET, { url: "/api/orders", token });
      assert.equal(res.status, 403);
      assert.equal(res.body.message, "Brand aktif belum dipilih");
    } finally {
      await base.user.delete({ where: { id: user.id } });
    }
  });

  it("POST /api/auth/register → 404 (endpoint dihapus)", async () => {
    assert.equal(existsSync(`${REPO_ROOT}app/api/auth/register/route.ts`), false);
    const res = await call(catchAll.POST, { url: "/api/auth/register", json: { email: "a@b.c" } });
    assert.equal(res.status, 404);
  });
});
