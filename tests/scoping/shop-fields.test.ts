// /api/shop: field teks opsional (email, phoneNumber, address, description, owner) bisa dikosongkan ("" / null →
// NULL); format email & nomor telepon tetap divalidasi untuk nilai tidak kosong; field tidak dikirim tidak berubah.
import "../helpers/testEnv";
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import * as shopRoute from "../../app/api/shop/route";
import { basePrisma } from "../../server/config/prisma";
import { migrateTestDb } from "../helpers/db";
import { call, tokenFor } from "../helpers/http";

let brandId: string;
let token: string;

const patchShop = (json: unknown) => call(shopRoute.PATCH, { method: "PATCH", url: "/api/shop", token, json });
const FILLED = {
  email: "toko@contoh.test",
  phoneNumber: "081234567890",
  address: "Jl. Contoh 1",
  description: "Toko contoh",
  owner: "Pemilik",
};
const fields = () =>
  basePrisma().brand.findUniqueOrThrow({
    where: { id: brandId },
    select: { name: true, email: true, phoneNumber: true, address: true, description: true, owner: true },
  });

describe("/api/shop field opsional bisa dikosongkan", () => {
  before(async () => {
    await migrateTestDb();
    const { runSeed } = await import("../../prisma/seeders/main");
    await runSeed();
    brandId = (await basePrisma().brand.findUniqueOrThrow({ where: { slug: "albana-clodi" } })).id;
    const superId = (await basePrisma().user.findUniqueOrThrow({ where: { email: "superadmin@albana.com" } })).id;
    token = tokenFor(superId, brandId);
  });
  beforeEach(async () => {
    await basePrisma().brand.update({ where: { id: brandId }, data: FILLED });
  });
  after(async () => {
    await basePrisma().$disconnect();
  });

  it('null → NULL untuk semua field opsional', async () => {
    const res = await patchShop({ email: null, phoneNumber: null, address: null, description: null, owner: null });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const row = await fields();
    assert.deepEqual(
      { email: row.email, phoneNumber: row.phoneNumber, address: row.address, description: row.description, owner: row.owner },
      { email: null, phoneNumber: null, address: null, description: null, owner: null }
    );
    assert.equal(res.body.responseObject.email, null);
  });

  it('"" → NULL (JSON dan form-data)', async () => {
    assert.equal((await patchShop({ email: "", phoneNumber: "", address: "", description: "", owner: "" })).status, 200);
    let row = await fields();
    assert.equal(row.email, null);
    assert.equal(row.phoneNumber, null);
    assert.equal(row.description, null);
    await basePrisma().brand.update({ where: { id: brandId }, data: FILLED });
    const form = new FormData();
    form.append("email", "");
    form.append("owner", "");
    const res = await call(shopRoute.PATCH, { method: "PATCH", url: "/api/shop", token, form });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    row = await fields();
    assert.equal(row.email, null);
    assert.equal(row.owner, null);
    assert.equal(row.address, FILLED.address);
  });

  it("nilai tidak kosong tetap divalidasi; field tidak dikirim tidak berubah", async () => {
    assert.equal((await patchShop({ email: "bukan-email" })).status, 400);
    assert.equal((await patchShop({ phoneNumber: "08-12" })).status, 400);
    assert.equal((await patchShop({ name: "" })).status, 400);
    assert.equal((await patchShop({ email: "baru@contoh.test" })).status, 200);
    const row = await fields();
    assert.equal(row.email, "baru@contoh.test");
    assert.equal(row.phoneNumber, FILLED.phoneNumber);
    assert.equal(row.owner, FILLED.owner);
  });
});
