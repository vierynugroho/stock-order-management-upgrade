// Sumber kebenaran role = user_brand_roles.role_id per brand + users.is_platform_admin. Aplikasi Next TIDAK menulis
// users.role (enum lama milik Express) saat keanggotaan berubah.
import "../helpers/testEnv";
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import * as membersRoute from "../../app/api/members/route";
import * as memberRoute from "../../app/api/members/[userId]/route";
import { basePrisma } from "../../server/config/prisma";
import { migrateTestDb } from "../helpers/db";
import { call, tokenFor } from "../helpers/http";

let token: string;
let roles: { brandAdmin: string; brandUser: string };
const roleOf = async (email: string) => (await basePrisma().user.findUniqueOrThrow({ where: { email } })).role;

describe("users.role tidak ditulis oleh pengelolaan anggota", () => {
  before(async () => {
    await migrateTestDb();
    const { runSeed } = await import("../../prisma/seeders/main");
    await runSeed();
    const db = basePrisma();
    const brandId = (await db.brand.findUniqueOrThrow({ where: { slug: "albana-clodi" } })).id;
    const superId = (await db.user.findUniqueOrThrow({ where: { email: "superadmin@albana.com" } })).id;
    token = tokenFor(superId, brandId);
    const id = async (name: string) => (await db.role.findUniqueOrThrow({ where: { brandId_name: { brandId, name } } })).id;
    roles = { brandAdmin: await id("Brand Admin"), brandUser: await id("Brand User") };
  });
  after(async () => {
    await basePrisma().$disconnect();
  });

  it("tambah anggota (baru & lama) dan ganti role tidak mengubah users.role", async () => {
    const created = await call(membersRoute.POST, {
      url: "/api/members",
      token,
      json: { email: "baru@legacy.test", fullname: "Baru", password: "password-123", roleId: roles.brandUser },
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(await roleOf("baru@legacy.test"), null);
    const userId = created.body.responseObject.userId as string;
    const changed = await call(memberRoute.PUT, {
      method: "PUT",
      url: `/api/members/${userId}`,
      token,
      params: { userId },
      json: { roleId: roles.brandAdmin },
    });
    assert.equal(changed.status, 200);
    assert.equal(await roleOf("baru@legacy.test"), null);

    await basePrisma().user.create({ data: { email: "lama@legacy.test", role: "ADMIN" } });
    assert.equal((await call(membersRoute.POST, { url: "/api/members", token, json: { email: "lama@legacy.test", roleId: roles.brandAdmin } })).status, 201);
    assert.equal(await roleOf("lama@legacy.test"), "ADMIN");
  });
});
