// Test API anggota brand: tambah (user baru / user lama), ganti role, keluarkan; batas pemberian hak (permission
// pelaku, role Brand Admin hanya oleh Brand Admin/Superadmin), larangan aksi ke diri sendiri, minimal satu Brand Admin, dan
// perubahan akses yang langsung berlaku pada request berikutnya dengan token yang sama.
import "../helpers/testEnv";
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import bcrypt from "bcrypt";
import * as currentRoute from "../../app/api/auth/current/route";
import * as customersRoute from "../../app/api/customers/route";
import * as memberIdRoute from "../../app/api/members/[userId]/route";
import * as membersRoute from "../../app/api/members/route";
import * as ordersRoute from "../../app/api/orders/route";
import * as rolesRoute from "../../app/api/roles/route";
import { isUniqueViolation } from "../../server/common/utils/prismaErrors";
import { basePrisma } from "../../server/config/prisma";
import { migrateTestDb } from "../helpers/db";
import { call, loginAs, loginToBrand, tokenFor } from "../helpers/http";

const SUPERADMIN = { email: "superadmin@albana.com", password: "superadmin-albana-clodi-250425" };
const ADMIN = { email: "admin1@albana.com", password: "admin-albana-clodi-123" };
const KASIR = { email: "kasir1@test.local", password: "kasir-rahasia-1", fullname: "Kasir Satu" };
const NOT_IN_BRAND = "Data tidak ditemukan di brand aktif";

let brandId: string;
let brandB: string;
let ownerId: string;
let ownerToken: string;
let adminToken: string;
let platformToken: string; // platform admin yang bukan anggota brand
let recruiterToken: string; // role kustom berisi user.invite (bukan Brand Admin)
let deputyToken: string; // role kustom berisi SEMUA permission (bukan Brand Admin)
let roleIds: Record<string, string>;
let kasirRoleId: string;
let kasirUserId: string;
let kasirToken: string;
let outsiderId: string; // anggota brand B saja

const put = (userId: string, token: string, json: unknown) =>
  call(memberIdRoute.PUT, { url: `/api/members/${userId}`, method: "PUT", token, params: { userId }, json });
const del = (userId: string, token: string) =>
  call(memberIdRoute.DELETE, { url: `/api/members/${userId}`, method: "DELETE", token, params: { userId } });
const membership = (userId: string) =>
  basePrisma().userBrandRole.findUnique({ where: { userId_brandId: { userId, brandId } }, select: { roleId: true } });

describe("API anggota brand", () => {
  before(async () => {
    await migrateTestDb();
    const { runSeed } = await import("../../prisma/seeders/main");
    await runSeed();
    const base = basePrisma();
    brandId = (await base.brand.findUniqueOrThrow({ where: { slug: "albana-clodi" } })).id;
    const roles = await base.role.findMany({ where: { brandId }, select: { id: true, name: true } });
    roleIds = Object.fromEntries(roles.map((r) => [r.name, r.id]));
    ownerId = (await base.user.findUniqueOrThrow({ where: { email: SUPERADMIN.email } })).id;
    // Superadmin mulai di mode Global; masuk ke brand default (di sana ia anggota Brand Admin).
    ownerToken = await loginToBrand(SUPERADMIN.email, SUPERADMIN.password, brandId);
    adminToken = await loginAs(ADMIN.email, ADMIN.password);

    const pa = await base.user.create({ data: { email: "platform2@test.local", fullname: "PA", isPlatformAdmin: true } });
    platformToken = tokenFor(pa.id, brandId);

    const allPerms = await base.permission.findMany({ select: { id: true, code: true } });
    const pick = (codes: string[]) => allPerms.filter((p) => codes.includes(p.code)).map((p) => ({ permissionId: p.id }));

    const recruiterRole = await base.role.create({
      data: {
        brandId,
        name: "Perekrut",
        rolePermissions: { create: pick(["user.invite", "order.read", "order.create", "customer.read"]) },
      },
    });
    const recruiter = await base.user.create({ data: { email: "perekrut@test.local", fullname: "Perekrut" } });
    await base.userBrandRole.create({ data: { userId: recruiter.id, brandId, roleId: recruiterRole.id } });
    recruiterToken = tokenFor(recruiter.id, brandId);

    const deputyRole = await base.role.create({
      data: { brandId, name: "Wakil", rolePermissions: { create: allPerms.map((p) => ({ permissionId: p.id })) } },
    });
    const deputy = await base.user.create({ data: { email: "wakil@test.local", fullname: "Wakil" } });
    await base.userBrandRole.create({ data: { userId: deputy.id, brandId, roleId: deputyRole.id } });
    deputyToken = tokenFor(deputy.id, brandId);

    brandB = (await base.brand.create({ data: { name: "Brand B Members", slug: "brand-b-members" } })).id;
    const roleB = await base.role.create({ data: { brandId: brandB, name: "Staff B" } });
    outsiderId = (await base.user.create({ data: { email: "orang-b@test.local", fullname: "Orang B" } })).id;
    await base.userBrandRole.create({ data: { userId: outsiderId, brandId: brandB, roleId: roleB.id } });

    const kasir = await call(rolesRoute.POST, {
      url: "/api/roles",
      token: ownerToken,
      json: { name: "Kasir", permissionCodes: ["order.read", "order.create"] },
    });
    assert.equal(kasir.status, 201);
    kasirRoleId = kasir.body.responseObject.id;
  });

  after(async () => {
    await basePrisma().$disconnect();
  });

  // ---------------------------------------------------------------- list & guard
  it("Admin (tanpa user.invite) ke GET /api/members → 403", async () => {
    const res = await call(membersRoute.GET, { url: "/api/members", token: adminToken });
    assert.equal(res.status, 403);
    assert.equal(res.body.message, "Forbidden - tidak memiliki izin user.invite");
  });

  it("GET /api/members: anggota brand aktif saja, bentuk { userId, fullname, email, phoneNumber, role }", async () => {
    const res = await call(membersRoute.GET, { url: "/api/members", token: ownerToken });
    assert.equal(res.status, 200);
    const list = res.body.responseObject as { userId: string; email: string; role: { id: string; name: string } }[];
    const owner = list.find((m) => m.userId === ownerId);
    assert.ok(owner);
    assert.deepEqual(Object.keys(owner).sort(), ["email", "fullname", "phoneNumber", "role", "userId"]);
    assert.deepEqual(owner.role, { id: roleIds["Brand Admin"], name: "Brand Admin" });
    assert.ok(!list.some((m) => m.userId === outsiderId), "anggota brand lain tidak ikut");
    assert.equal(list.filter((m) => m.role.name === "Admin").length, 10);
    assert.ok(!JSON.stringify(list).includes("password"));
  });

  // ---------------------------------------------------------------- add
  it("email baru tanpa fullname/password → 400; password < 8 → 400", async () => {
    const noPass = await call(membersRoute.POST, {
      url: "/api/members",
      token: ownerToken,
      json: { email: "baru@test.local", fullname: "Baru", roleId: kasirRoleId },
    });
    assert.equal(noPass.status, 400);
    const noName = await call(membersRoute.POST, {
      url: "/api/members",
      token: ownerToken,
      json: { email: "baru@test.local", password: "panjang-sekali", roleId: kasirRoleId },
    });
    assert.equal(noName.status, 400);
    const short = await call(membersRoute.POST, {
      url: "/api/members",
      token: ownerToken,
      json: { email: "baru@test.local", fullname: "Baru", password: "1234567", roleId: kasirRoleId },
    });
    assert.equal(short.status, 400);
    assert.equal(short.body.message, "Password minimal 8 karakter");
    assert.equal(await basePrisma().user.count({ where: { email: "baru@test.local" } }), 0);
  });

  it("email sudah terdaftar: password diabaikan apa pun nilainya (pendek / bukan string) → 201", async () => {
    const base = basePrisma();
    for (const [email, password] of [
      ["lama-pendek@test.local", "123"],
      ["lama-angka@test.local", 12345],
    ] as const) {
      const user = await base.user.create({
        data: { email, fullname: "Lama", password: await bcrypt.hash("password-lama", 10) },
      });
      const res = await call(membersRoute.POST, {
        url: "/api/members",
        token: ownerToken,
        json: { email, password, roleId: roleIds["Brand User"] },
      });
      assert.equal(res.status, 201, JSON.stringify(res.body));
      assert.equal(res.body.responseObject.userId, user.id);
      const after = await base.user.findUniqueOrThrow({ where: { id: user.id } });
      assert.ok(await bcrypt.compare("password-lama", after.password ?? ""));
    }
  });

  it("role brand lain / tidak ada → 404", async () => {
    const roleB = await basePrisma().role.findFirstOrThrow({ where: { brandId: brandB } });
    const res = await call(membersRoute.POST, {
      url: "/api/members",
      token: ownerToken,
      json: { email: "baru@test.local", fullname: "Baru", password: "panjang-sekali", roleId: roleB.id },
    });
    assert.equal(res.status, 404);
    assert.equal(res.body.message, NOT_IN_BRAND);
  });

  it("Brand Admin menambah kasir1 (baru) dengan role Kasir → 201; login berhasil, permissions = kode Kasir", async () => {
    const res = await call(membersRoute.POST, {
      url: "/api/members",
      token: ownerToken,
      json: { ...KASIR, phoneNumber: "08123", roleId: kasirRoleId, isPlatformAdmin: true, brandId: brandB },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const member = res.body.responseObject;
    assert.equal(member.email, KASIR.email);
    assert.equal(member.fullname, KASIR.fullname);
    assert.equal(member.phoneNumber, "08123");
    assert.deepEqual(member.role, { id: kasirRoleId, name: "Kasir" });
    kasirUserId = member.userId;

    const user = await basePrisma().user.findUniqueOrThrow({ where: { id: kasirUserId } });
    assert.equal(user.isPlatformAdmin, false);
    assert.ok(user.password?.startsWith("$2b$10$"), "bcrypt cost 10");
    assert.equal(user.role, null);
    assert.equal((await membership(kasirUserId))?.roleId, kasirRoleId);
    assert.equal(await basePrisma().userBrandRole.count({ where: { userId: kasirUserId, brandId: brandB } }), 0);

    kasirToken = await loginAs(KASIR.email, KASIR.password);
    const me = await call(currentRoute.GET, { url: "/api/auth/current", token: kasirToken });
    assert.equal(me.status, 200);
    assert.deepEqual([...me.body.responseObject.permissions].sort(), ["order.create", "order.read"]);
  });

  it("menambah admin2@albana.com (sudah anggota) → 409", async () => {
    const res = await call(membersRoute.POST, {
      url: "/api/members",
      token: ownerToken,
      json: { email: "admin2@albana.com", roleId: kasirRoleId },
    });
    assert.equal(res.status, 409);
  });

  it("email user lama (anggota brand lain) → ditautkan; password & profil tidak berubah", async () => {
    const base = basePrisma();
    const userB = await base.user.create({
      data: {
        email: "lama@test.local",
        fullname: "Nama Lama",
        password: await bcrypt.hash("password-lama", 10),
      },
    });
    const res = await call(membersRoute.POST, {
      url: "/api/members",
      token: ownerToken,
      json: { email: "lama@test.local", fullname: "Nama Baru", password: "password-baru", roleId: roleIds["Brand User"] },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.responseObject.userId, userB.id);
    assert.equal(res.body.responseObject.fullname, "Nama Lama");
    const after = await base.user.findUniqueOrThrow({ where: { id: userB.id } });
    assert.equal(after.fullname, "Nama Lama");
    assert.ok(await bcrypt.compare("password-lama", after.password ?? ""));
    assert.equal((await membership(userB.id))?.roleId, roleIds["Brand User"]);
  });

  it("Perekrut (user.invite, bukan Brand Admin) memberi role berisi permission yang tidak ia miliki → 403", async () => {
    const res = await call(membersRoute.POST, {
      url: "/api/members",
      token: recruiterToken,
      json: { email: "calon@test.local", fullname: "Calon", password: "panjang-sekali", roleId: roleIds.Admin },
    });
    assert.equal(res.status, 403);
    assert.match(res.body.message, /^Forbidden - /);
    assert.equal(await basePrisma().user.count({ where: { email: "calon@test.local" } }), 0);
  });

  it("Perekrut memberi role Kasir (subset miliknya) → 201", async () => {
    const res = await call(membersRoute.POST, {
      url: "/api/members",
      token: recruiterToken,
      json: { email: "calon@test.local", fullname: "Calon", password: "panjang-sekali", roleId: kasirRoleId },
    });
    assert.equal(res.status, 201);
  });

  it("Perekrut memberi role Brand Admin ke kasir1 → 403", async () => {
    const res = await put(kasirUserId, recruiterToken, { roleId: roleIds["Brand Admin"] });
    assert.equal(res.status, 403);
    assert.match(res.body.message, /^Forbidden - /);
    assert.equal((await membership(kasirUserId))?.roleId, kasirRoleId);
  });

  it("Wakil (semua permission, bukan Brand Admin) memberi role Brand Admin → 403; mencabut Brand Admin → 403", async () => {
    const grant = await put(kasirUserId, deputyToken, { roleId: roleIds["Brand Admin"] });
    assert.equal(grant.status, 403);
    assert.equal(
      grant.body.message,
      "Forbidden - hanya Brand Admin atau Superadmin yang dapat memberikan/mencabut role Brand Admin",
    );
    const add = await call(membersRoute.POST, {
      url: "/api/members",
      token: deputyToken,
      json: { email: "owner-baru@test.local", fullname: "Brand Admin Baru", password: "panjang-sekali", roleId: roleIds["Brand Admin"] },
    });
    assert.equal(add.status, 403);
    const revoke = await put(ownerId, deputyToken, { roleId: roleIds.Admin });
    assert.equal(revoke.status, 403);
    const remove = await del(ownerId, deputyToken);
    assert.equal(remove.status, 403);
    assert.equal((await membership(ownerId))?.roleId, roleIds["Brand Admin"]);
  });

  // ---------------------------------------------------------------- self & last Brand Admin
  it("Brand Admin mengeluarkan dirinya → 403; mengganti role dirinya → 403", async () => {
    const res = await del(ownerId, ownerToken);
    assert.equal(res.status, 403);
    assert.match(res.body.message, /^Forbidden - /);
    const change = await put(ownerId, ownerToken, { roleId: roleIds.Admin });
    assert.equal(change.status, 403);
    assert.equal((await membership(ownerId))?.roleId, roleIds["Brand Admin"]);
  });

  it("Brand Admin terakhir diturunkan ke Admin / dikeluarkan oleh Superadmin → 400", async () => {
    const demote = await put(ownerId, platformToken, { roleId: roleIds.Admin });
    assert.equal(demote.status, 400);
    assert.equal(demote.body.message, "Brand minimal harus memiliki satu Brand Admin");
    const remove = await del(ownerId, platformToken);
    assert.equal(remove.status, 400);
    assert.equal((await membership(ownerId))?.roleId, roleIds["Brand Admin"]);
  });

  it("dua Brand Admin: Brand Admin lain boleh diturunkan (Brand Admin baru oleh Brand Admin, dicabut oleh Superadmin)", async () => {
    const promote = await put(kasirUserId, ownerToken, { roleId: roleIds["Brand Admin"] });
    assert.equal(promote.status, 200, JSON.stringify(promote.body));
    assert.deepEqual(promote.body.responseObject.role, { id: roleIds["Brand Admin"], name: "Brand Admin" });
    const back = await put(kasirUserId, platformToken, { roleId: kasirRoleId });
    assert.equal(back.status, 200);
    assert.equal((await membership(kasirUserId))?.roleId, kasirRoleId);
  });

  it("anggota brand lain → 404 di PUT/DELETE", async () => {
    const res = await put(outsiderId, ownerToken, { roleId: roleIds["Brand User"] });
    assert.equal(res.status, 404);
    assert.equal(res.body.message, NOT_IN_BRAND);
    const rm = await del(outsiderId, ownerToken);
    assert.equal(rm.status, 404);
    assert.equal(await basePrisma().userBrandRole.count({ where: { userId: outsiderId } }), 1);
  });

  // ---------------------------------------------------------------- akses langsung berlaku
  it("kasir1 GET /api/customers → 403; ganti role ke Brand User → 200 dengan token yang sama", async () => {
    const denied = await call(customersRoute.GET, { url: "/api/customers", token: kasirToken });
    assert.equal(denied.status, 403);
    const res = await put(kasirUserId, ownerToken, { roleId: roleIds["Brand User"], userId: ownerId, brandId: brandB });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.responseObject.role, { id: roleIds["Brand User"], name: "Brand User" });
    const allowed = await call(customersRoute.GET, { url: "/api/customers", token: kasirToken });
    assert.equal(allowed.status, 200);
    assert.equal((await membership(ownerId))?.roleId, roleIds["Brand Admin"]);
  });

  it("DELETE kasir1 → request berikutnya kasir1 ke GET /api/orders 403 tanpa login ulang; user tetap ada", async () => {
    const before = await call(ordersRoute.GET, { url: "/api/orders", token: kasirToken });
    assert.equal(before.status, 200);
    const res = await del(kasirUserId, ownerToken);
    assert.equal(res.status, 200);
    assert.equal(await membership(kasirUserId), null);
    assert.ok(await basePrisma().user.findUnique({ where: { id: kasirUserId } }));
    const afterRes = await call(ordersRoute.GET, { url: "/api/orders", token: kasirToken });
    assert.equal(afterRes.status, 403);
  });

  it("validasi: roleId bukan UUID / email tidak valid → 400; userId bukan UUID → 400", async () => {
    const bad = await call(membersRoute.POST, {
      url: "/api/members",
      token: ownerToken,
      json: { email: "bukan-email", roleId: kasirRoleId },
    });
    assert.equal(bad.status, 400);
    const badRole = await call(membersRoute.POST, {
      url: "/api/members",
      token: ownerToken,
      json: { email: "x@test.local", fullname: "X", password: "panjang-sekali", roleId: "abc" },
    });
    assert.equal(badRole.status, 400);
    const badUser = await put("abc", ownerToken, { roleId: kasirRoleId });
    assert.equal(badUser.status, 400);
  });

  // ---------------------------------------------------------------- konkurensi
  it("P2002 dibedakan: users.email vs user_brand_roles (meta.target)", async () => {
    const base = basePrisma();
    const emailErr = await base.user.create({ data: { email: ADMIN.email } }).catch((e: unknown) => e);
    assert.equal(isUniqueViolation(emailErr, "email"), true);
    const admin = await base.user.findUniqueOrThrow({ where: { email: ADMIN.email } });
    const linkErr = await base.userBrandRole
      .create({ data: { userId: admin.id, brandId, roleId: roleIds["Brand User"] } })
      .catch((e: unknown) => e);
    assert.equal(isUniqueViolation(linkErr), true);
    assert.equal(isUniqueViolation(linkErr, "email"), false);
  });

  it("dua penurunan Brand Admin paralel (dua Brand Admin) → tepat satu sukses, satu 400; brand tetap punya Brand Admin", async () => {
    const base = basePrisma();
    const second = await base.user.create({
      data: {
        email: "owner-kedua@test.local",
        fullname: "Brand Admin Kedua",
        userBrandRoles: { create: { brandId, roleId: roleIds["Brand Admin"] } },
      },
    });
    try {
      const results = await Promise.all([
        put(ownerId, platformToken, { roleId: roleIds.Admin }),
        put(second.id, platformToken, { roleId: roleIds.Admin }),
      ]);
      const statuses = results.map((r) => r.status).sort();
      assert.deepEqual(statuses, [200, 400], JSON.stringify(results.map((r) => r.body)));
      assert.equal(results.find((r) => r.status === 400)?.body.message, "Brand minimal harus memiliki satu Brand Admin");
      assert.equal(await base.userBrandRole.count({ where: { brandId, roleId: roleIds["Brand Admin"] } }), 1);
    } finally {
      // Pulihkan: superadmin kembali Brand Admin, fixture dihapus.
      await base.userBrandRole.update({
        where: { userId_brandId: { userId: ownerId, brandId } },
        data: { roleId: roleIds["Brand Admin"] },
      });
      await base.user.delete({ where: { id: second.id } });
    }
  });

  it("dua POST member paralel dengan email baru yang sama → satu 201, satu 409, tanpa 500", async () => {
    const json = { email: "paralel@test.local", fullname: "Paralel", password: "panjang-sekali", roleId: roleIds["Brand User"] };
    const results = await Promise.all([
      call(membersRoute.POST, { url: "/api/members", token: ownerToken, json }),
      call(membersRoute.POST, { url: "/api/members", token: ownerToken, json }),
    ]);
    const statuses = results.map((r) => r.status).sort();
    assert.deepEqual(statuses, [201, 409], JSON.stringify(results.map((r) => r.body)));
    const conflict = results.find((r) => r.status === 409)?.body.message;
    assert.ok(
      ["Email sudah terdaftar, coba lagi", "User sudah menjadi anggota brand ini"].includes(conflict),
      conflict,
    );
    assert.equal(await basePrisma().user.count({ where: { email: "paralel@test.local" } }), 1);
  });
});
