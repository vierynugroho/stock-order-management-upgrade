// users.role (enum lama, dibaca Express) disinkronkan saat keanggotaan berubah: role bawaan Brand Admin → BRAND_ADMIN,
// Brand User → BRAND_USER, role kustom → nilai lama dibiarkan. SUPERADMIN (platform admin) tidak pernah diturunkan.
import "../helpers/testEnv";
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import * as membersRoute from "../../app/api/members/route";
import * as memberRoute from "../../app/api/members/[userId]/route";
import * as brandMembersRoute from "../../app/api/platform/brands/[id]/members/route";
import * as brandsRoute from "../../app/api/platform/brands/route";
import { basePrisma } from "../../server/config/prisma";
import { migrateTestDb } from "../helpers/db";
import { call, tokenFor } from "../helpers/http";

let brandId: string;
let superId: string;
let superToken: string; // platform admin di brand default
let roles: { brandAdmin: string; brandUser: string; custom: string };

const roleOf = async (email: string) => (await basePrisma().user.findUniqueOrThrow({ where: { email } })).role;
const addMember = (json: unknown) => call(membersRoute.POST, { url: "/api/members", token: superToken, json });
const changeRole = (userId: string, roleId: string) =>
  call(memberRoute.PUT, { method: "PUT", url: `/api/members/${userId}`, token: superToken, params: { userId }, json: { roleId } });

describe("sinkron users.role dengan role brand", () => {
  before(async () => {
    await migrateTestDb();
    const { runSeed } = await import("../../prisma/seeders/main");
    await runSeed();
    const db = basePrisma();
    brandId = (await db.brand.findUniqueOrThrow({ where: { slug: "albana-clodi" } })).id;
    superId = (await db.user.findUniqueOrThrow({ where: { email: "superadmin@albana.com" } })).id;
    superToken = tokenFor(superId, brandId);
    const id = async (name: string) => (await db.role.findUniqueOrThrow({ where: { brandId_name: { brandId, name } } })).id;
    roles = { brandAdmin: await id("Brand Admin"), brandUser: await id("Brand User"), custom: await id("Admin") };
  });
  after(async () => {
    await basePrisma().$disconnect();
  });

  it("anggota baru dengan Brand User → BRAND_USER; ganti ke Brand Admin → BRAND_ADMIN; ke role kustom → tetap", async () => {
    const res = await addMember({ email: "baru@enum.test", fullname: "Baru", password: "password-123", roleId: roles.brandUser });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(await roleOf("baru@enum.test"), "BRAND_USER");
    const userId = res.body.responseObject.userId as string;

    assert.equal((await changeRole(userId, roles.brandAdmin)).status, 200);
    assert.equal(await roleOf("baru@enum.test"), "BRAND_ADMIN");
    assert.equal((await changeRole(userId, roles.custom)).status, 200);
    assert.equal(await roleOf("baru@enum.test"), "BRAND_ADMIN");
  });

  it("user lama ditautkan dengan Brand Admin → BRAND_ADMIN; dengan role kustom → nilai lama", async () => {
    await basePrisma().user.createMany({
      data: [
        { email: "lama-a@enum.test", role: "ADMIN" },
        { email: "lama-b@enum.test", role: "ADMIN" },
      ],
    });
    assert.equal((await addMember({ email: "lama-a@enum.test", roleId: roles.brandAdmin })).status, 201);
    assert.equal(await roleOf("lama-a@enum.test"), "BRAND_ADMIN");
    assert.equal((await addMember({ email: "lama-b@enum.test", roleId: roles.custom })).status, 201);
    assert.equal(await roleOf("lama-b@enum.test"), "ADMIN");
  });

  it("platform: tambah Brand Admin (user baru) → BRAND_ADMIN; Superadmin tidak pernah diturunkan", async () => {
    const created = await call(brandsRoute.POST, {
      url: "/api/platform/brands",
      token: tokenFor(superId, null),
      json: { name: "Brand Enum", slug: "brand-enum" },
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const newBrand = created.body.responseObject.id as string;
    const add = (email: string, extra: Record<string, string> = {}) =>
      call(brandMembersRoute.POST, {
        url: `/api/platform/brands/${newBrand}/members`,
        token: tokenFor(superId, null),
        params: { id: newBrand },
        json: { email, ...extra },
      });
    assert.equal((await add("pemilik@enum.test", { fullname: "Pemilik", password: "password-123" })).status, 201);
    assert.equal(await roleOf("pemilik@enum.test"), "BRAND_ADMIN");

    // Platform admin lain (SUPERADMIN) ditautkan sebagai Brand Admin / diberi Brand User → tetap SUPERADMIN.
    await basePrisma().user.create({ data: { email: "pa2@enum.test", role: "SUPERADMIN", isPlatformAdmin: true } });
    assert.equal((await add("pa2@enum.test")).status, 201);
    assert.equal(await roleOf("pa2@enum.test"), "SUPERADMIN");
    const pa2 = await basePrisma().user.findUniqueOrThrow({ where: { email: "pa2@enum.test" } });
    assert.equal((await addMember({ email: "pa2@enum.test", roleId: roles.brandUser })).status, 201);
    assert.equal(await roleOf("pa2@enum.test"), "SUPERADMIN");
    assert.equal((await changeRole(pa2.id, roles.brandAdmin)).status, 200);
    assert.equal(await roleOf("pa2@enum.test"), "SUPERADMIN");
  });
});
