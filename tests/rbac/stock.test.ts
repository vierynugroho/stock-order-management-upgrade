// Aturan stok pada PUT /api/products/[id]: mengubah stok varian yang SUDAH ADA butuh product.stock-increase (naik) /
// product.stock-decrease (turun). Varian baru pada update dan produk baru bebas menentukan stok awal.
import "../helpers/testEnv";
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import * as productIdRoute from "../../app/api/products/[id]/route";
import * as productsRoute from "../../app/api/products/route";
import { basePrisma } from "../../server/config/prisma";
import type { PermissionCode } from "../../server/rbac/catalog";
import { migrateTestDb } from "../helpers/db";
import { call, loginAs, tokenFor } from "../helpers/http";

const ADMIN = { email: "admin1@albana.com", password: "admin-albana-clodi-123" };

let brandId: string;
let productId: string;
let variantId: string;
const tokens: Record<"brandAdmin" | "increaseOnly" | "noStock" | "legacyAdmin", string> = {
  brandAdmin: "",
  increaseOnly: "",
  noStock: "",
  legacyAdmin: "",
};

async function memberWithRole(name: string, roleId: string) {
  const user = await basePrisma().user.create({ data: { email: `${name}@stock.test`, fullname: name } });
  await basePrisma().userBrandRole.create({ data: { userId: user.id, brandId, roleId } });
  return tokenFor(user.id, brandId);
}

async function customRole(name: string, codes: PermissionCode[]) {
  return basePrisma().role.create({
    data: {
      brandId,
      name,
      rolePermissions: { create: codes.map((code) => ({ permission: { connect: { code } } })) },
    },
  });
}

const variantPayload = (stock: number, id: string | null = variantId) => ({
  ...(id ? { id } : {}),
  sku: id ? "STOCK-SKU" : `STOCK-NEW-${stock}`,
  stock,
  size: "M",
  color: "Hitam",
});

const putStock = (token: string, variants: Record<string, unknown>[]) =>
  call(productIdRoute.PUT, {
    method: "PUT",
    url: `/api/products/${productId}`,
    token,
    params: { id: productId },
    json: { productVariants: variants },
  });

const setStock = (stock: number) => basePrisma().productVariant.update({ where: { id: variantId }, data: { stock } });
const stockNow = async () => (await basePrisma().productVariant.findUniqueOrThrow({ where: { id: variantId } })).stock;

describe("izin stok pada update produk", () => {
  before(async () => {
    await migrateTestDb();
    const { runSeed } = await import("../../prisma/seeders/main");
    await runSeed();
    const db = basePrisma();
    brandId = (await db.brand.findUniqueOrThrow({ where: { slug: "albana-clodi" } })).id;
    const product = await db.product.create({
      data: {
        brandId,
        name: "Produk Stok",
        type: "BARANG_STOK_SENDIRI",
        productVariants: { create: [{ sku: "STOCK-SKU", stock: 100, size: "M", color: "Hitam" }] },
      },
      include: { productVariants: true },
    });
    productId = product.id;
    variantId = product.productVariants[0].id;

    const brandAdmin = await db.role.findUniqueOrThrow({ where: { brandId_name: { brandId, name: "Brand Admin" } } });
    tokens.brandAdmin = await memberWithRole("brand-admin", brandAdmin.id);
    tokens.increaseOnly = await memberWithRole(
      "increase-only",
      (await customRole("Stok Masuk", ["product.read", "product.update", "product.stock-increase"])).id,
    );
    // Seperti Brand User yang diberi product.update (tanpa izin stok).
    tokens.noStock = await memberWithRole(
      "no-stock",
      (await customRole("Editor Produk", ["product.read", "product.create", "product.update"])).id,
    );
    tokens.legacyAdmin = await loginAs(ADMIN.email, ADMIN.password);
  });

  after(async () => {
    await basePrisma().$disconnect();
  });

  it("Brand Admin: menaikkan dan menurunkan stok → 200", async () => {
    await setStock(100);
    const up = await putStock(tokens.brandAdmin, [variantPayload(120)]);
    assert.equal(up.status, 200, JSON.stringify(up.body));
    assert.equal(await stockNow(), 120);
    const down = await putStock(tokens.brandAdmin, [variantPayload(90)]);
    assert.equal(down.status, 200, JSON.stringify(down.body));
    assert.equal(await stockNow(), 90);
  });

  it("role hanya stock-increase: naik 200, turun 403 stock-decrease (stok tidak berubah)", async () => {
    await setStock(100);
    const up = await putStock(tokens.increaseOnly, [variantPayload(110)]);
    assert.equal(up.status, 200, JSON.stringify(up.body));
    assert.equal(await stockNow(), 110);
    const down = await putStock(tokens.increaseOnly, [variantPayload(80)]);
    assert.equal(down.status, 403);
    assert.equal(down.body.message, "Forbidden - tidak memiliki izin product.stock-decrease");
    assert.equal(await stockNow(), 110);
  });

  it("Admin kustom warisan: boleh menaikkan, tidak boleh mengurangi", async () => {
    await setStock(100);
    assert.equal((await putStock(tokens.legacyAdmin, [variantPayload(101)])).status, 200);
    const down = await putStock(tokens.legacyAdmin, [variantPayload(99)]);
    assert.equal(down.status, 403);
    assert.equal(down.body.message, "Forbidden - tidak memiliki izin product.stock-decrease");
  });

  it("role tanpa izin stok (product.update saja): ubah stok 403; stok sama → 200", async () => {
    await setStock(100);
    const up = await putStock(tokens.noStock, [variantPayload(101)]);
    assert.equal(up.status, 403);
    assert.equal(up.body.message, "Forbidden - tidak memiliki izin product.stock-increase");
    const down = await putStock(tokens.noStock, [variantPayload(99)]);
    assert.equal(down.status, 403);
    assert.equal(down.body.message, "Forbidden - tidak memiliki izin product.stock-decrease");
    assert.equal(await stockNow(), 100);
    const same = await putStock(tokens.noStock, [{ ...variantPayload(100), color: "Putih" }]);
    assert.equal(same.status, 200, JSON.stringify(same.body));
    assert.equal((await basePrisma().productVariant.findUniqueOrThrow({ where: { id: variantId } })).color, "Putih");
  });

  it("stok null / \"\" / bukan angka pada varian lama → 400 (JSON & form-data), stok tidak berubah", async () => {
    await setStock(100);
    for (const token of [tokens.increaseOnly, tokens.noStock, tokens.brandAdmin]) {
      for (const stock of [null, "", "   ", "abc"]) {
        const res = await putStock(token, [{ ...variantPayload(0), stock }]);
        assert.equal(res.status, 400, `${JSON.stringify(stock)}: ${JSON.stringify(res.body)}`);
      }
      for (const stock of ["", "abc"]) {
        const form = new FormData();
        form.append("productVariants[0].id", variantId);
        form.append("productVariants[0].sku", "STOCK-SKU");
        form.append("productVariants[0].stock", stock);
        form.append("productVariants[0].size", "M");
        form.append("productVariants[0].color", "Hitam");
        const res = await call(productIdRoute.PUT, {
          method: "PUT",
          url: `/api/products/${productId}`,
          token,
          params: { id: productId },
          form,
        });
        assert.equal(res.status, 400, `form ${JSON.stringify(stock)}: ${JSON.stringify(res.body)}`);
      }
    }
    assert.equal(await stockNow(), 100);
    // String angka dibandingkan setelah koersi yang sama dengan schema: "100" = tidak berubah, "90" = turun.
    assert.equal((await putStock(tokens.noStock, [{ ...variantPayload(0), stock: "100" }])).status, 200);
    const down = await putStock(tokens.increaseOnly, [{ ...variantPayload(0), stock: "90" }]);
    assert.equal(down.status, 403);
    assert.equal(await stockNow(), 100);
  });

  it("varian milik produk lain (brand sama) → 404, tidak berubah", async () => {
    const other = await basePrisma().product.create({
      data: {
        brandId,
        name: "Produk Lain",
        type: "BARANG_STOK_SENDIRI",
        productVariants: { create: [{ sku: "OTHER-SKU", stock: 5, size: "M", color: "Hitam" }] },
      },
      include: { productVariants: true },
    });
    const otherVariant = other.productVariants[0].id;
    for (const token of [tokens.brandAdmin, tokens.noStock]) {
      const res = await putStock(token, [{ ...variantPayload(5), id: otherVariant, sku: "DIBAJAK" }]);
      assert.equal(res.status, 404, JSON.stringify(res.body));
      assert.equal(res.body.message, "Data tidak ditemukan di brand aktif");
    }
    const row = await basePrisma().productVariant.findUniqueOrThrow({ where: { id: otherVariant } });
    assert.equal(row.sku, "OTHER-SKU");
    assert.equal(row.productId, other.id);
  });

  it("varian baru pada update: stok awal bebas tanpa izin stok, varian tertaut ke produk", async () => {
    await setStock(100);
    const res = await putStock(tokens.noStock, [variantPayload(100), variantPayload(50, null)]);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const created = await basePrisma().productVariant.findFirstOrThrow({ where: { sku: "STOCK-NEW-50" } });
    assert.equal(created.productId, productId);
    assert.equal(created.stock, 50);
  });

  it("produk baru (create): stok awal bebas dengan product.create saja", async () => {
    const res = await call(productsRoute.POST, {
      url: "/api/products",
      token: tokens.noStock,
      json: {
        product: { name: "Produk Baru Stok", description: "x", type: "BARANG_STOK_SENDIRI", isPublish: true, weight: 1 },
        productVariants: [{ sku: "STOCK-CREATE", stock: 77, size: "M", color: "Merah" }],
      },
    });
    assert.ok(res.status < 300, JSON.stringify(res.body));
    const v = await basePrisma().productVariant.findFirstOrThrow({ where: { sku: "STOCK-CREATE" } });
    assert.equal(v.stock, 77);
  });
});
