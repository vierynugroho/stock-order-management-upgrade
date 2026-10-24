// Pagination & filter daftar products/customers/orders lewat route handler asli: urutan stabil
// (tie-breaker id), produk tanpa varian, batas limit, filter periode createdAt, sort produk,
// dan halaman di luar rentang.
import "../helpers/testEnv";
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import * as customersRoute from "../../app/api/customers/route";
import * as ordersRoute from "../../app/api/orders/route";
import * as productsRoute from "../../app/api/products/route";
import { basePrisma } from "../../server/config/prisma";
import { migrateTestDb } from "../helpers/db";
import { call, loginToBrand } from "../helpers/http";

const SUPERADMIN = { email: "superadmin@albana.com", password: "superadmin-albana-clodi-250425" };

let brandId: string;
let token: string;
let categoryId: string;

type Row = { product?: { id: string }; id?: string };
const idOf = (r: Row) => r.product?.id ?? r.id ?? "";

async function list(route: typeof productsRoute | typeof customersRoute | typeof ordersRoute, path: string, qs: string) {
  const res = await call(route.GET, { url: `/api/${path}?${qs}`, token });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const ro = res.body.responseObject;
  return { data: ro.data as Row[], meta: ro.meta as { currentPage: number; totalPages: number; totalItems: number } };
}

/** Kumpulkan id unik per halaman (baris produk digabung per product.id seperti frontend). */
async function collectPages(route: typeof productsRoute | typeof customersRoute, path: string, qs: string, limit: number) {
  const first = await list(route, path, `${qs}&page=1&limit=${limit}`);
  const pages: string[][] = [];
  for (let page = 1; page <= first.meta.totalPages; page++) {
    const { data } = page === 1 ? first : await list(route, path, `${qs}&page=${page}&limit=${limit}`);
    pages.push([...new Set(data.map(idOf))]);
  }
  return { pages, meta: first.meta };
}

describe("pagination & filter daftar", () => {
  before(async () => {
    await migrateTestDb();
    const { runSeed } = await import("../../prisma/seeders/main");
    await runSeed();
    const base = basePrisma();
    brandId = (await base.brand.findUniqueOrThrow({ where: { slug: "albana-clodi" } })).id;
    token = await loginToBrand(SUPERADMIN.email, SUPERADMIN.password, brandId);
    categoryId = (await base.category.create({ data: { brandId, name: "Kategori Paging" } })).id;
  });

  after(async () => {
    await basePrisma().$disconnect();
  });

  it("customers: createdAt identik → halaman tidak duplikat/terlewat (tie-breaker id)", async () => {
    const createdAt = new Date("2022-01-01T05:00:00Z");
    await basePrisma().customer.createMany({
      data: Array.from({ length: 23 }, (_, i) => ({ brandId, name: `Stabil Cust ${i}`, category: "CUSTOMER" as const, createdAt })),
    });
    const expected = await basePrisma().customer.findMany({ where: { brandId, name: { startsWith: "Stabil Cust" } } });
    const { pages, meta } = await collectPages(customersRoute, "customers", "search=Stabil%20Cust", 5);
    assert.equal(meta.totalItems, 23);
    const all = pages.flat();
    assert.equal(all.length, 23, "ada baris duplikat atau terlewat");
    assert.deepEqual(new Set(all), new Set(expected.map((c) => c.id)));
  });

  it("products: createdAt identik → halaman tidak duplikat/terlewat (tie-breaker id)", async () => {
    const createdAt = new Date("2022-01-01T05:00:00Z");
    await basePrisma().product.createMany({
      data: Array.from({ length: 17 }, (_, i) => ({ brandId, categoryId, name: `Stabil Prod ${i}`, createdAt })),
    });
    const { pages, meta } = await collectPages(productsRoute, "products", "search=Stabil%20Prod", 5);
    assert.equal(meta.totalItems, 17);
    const all = pages.flat();
    assert.equal(all.length, 17);
    assert.equal(new Set(all).size, 17);
  });

  it("products tanpa varian tetap mengisi halaman: baris per halaman = min(limit, sisa)", async () => {
    const base = basePrisma();
    for (let i = 0; i < 5; i++) {
      await base.product.create({
        data: {
          brandId,
          categoryId,
          name: `Campur Varian ${i}`,
          productVariants: { create: [{ sku: `CAMPUR-${i}-A`, stock: 1 }, { sku: `CAMPUR-${i}-B`, stock: 1 }] },
        },
      });
    }
    await base.product.createMany({
      data: Array.from({ length: 7 }, (_, i) => ({ brandId, categoryId, name: `Campur Kosong ${i}` })),
    });
    const { pages, meta } = await collectPages(productsRoute, "products", "search=Campur", 5);
    assert.equal(meta.totalItems, 12);
    assert.equal(meta.totalPages, 3);
    assert.deepEqual(pages.map((p) => p.length), [5, 5, 2]);
    assert.equal(new Set(pages.flat()).size, 12);

    const { data } = await list(productsRoute, "products", "search=Campur%20Kosong&page=1&limit=5");
    const row = data[0] as unknown as { product: Record<string, unknown>; variant: unknown[]; price: unknown };
    assert.deepEqual(row.variant, []);
    assert.equal(row.price, null);
    assert.ok(!("productVariants" in row.product));
  });

  it("limit > 100 di-clamp ke 100 (products, customers, orders)", async () => {
    const base = basePrisma();
    await base.customer.createMany({
      data: Array.from({ length: 105 }, (_, i) => ({ brandId, name: `Banyak Cust ${i}`, category: "CUSTOMER" as const })),
    });
    await base.product.createMany({
      data: Array.from({ length: 105 }, (_, i) => ({ brandId, categoryId, name: `Banyak Prod ${i}` })),
    });
    const customer = await base.customer.findFirstOrThrow({ where: { brandId } });
    await base.order.createMany({
      data: Array.from({ length: 105 }, () => ({ brandId, ordererCustomerId: customer.id, deliveryTargetCustomerId: customer.id })),
    });

    const c = await list(customersRoute, "customers", "search=Banyak%20Cust&page=1&limit=101");
    assert.equal(c.data.length, 100);
    assert.equal(c.meta.totalItems, 105);
    assert.equal(c.meta.totalPages, 2);

    const p = await list(productsRoute, "products", "search=Banyak%20Prod&page=1&limit=101");
    assert.equal(new Set(p.data.map(idOf)).size, 100);
    assert.equal(p.meta.totalPages, 2);

    const o = await list(ordersRoute, "orders", "page=1&limit=101");
    assert.equal(o.data.length, 100);
    assert.equal(o.meta.totalPages, Math.ceil(o.meta.totalItems / 100));
  });

  it("filter periode (startDate/endDate, month, year, week) diterapkan ke data dan count", async () => {
    const base = basePrisma();
    const d2020 = new Date("2020-03-15T05:00:00Z");
    const d2021 = new Date("2021-07-10T05:00:00Z");
    await base.customer.createMany({
      data: [
        { brandId, name: "Periode Cust 2020", category: "CUSTOMER", createdAt: d2020 },
        { brandId, name: "Periode Cust 2021", category: "CUSTOMER", createdAt: d2021 },
      ],
    });
    await base.product.createMany({
      data: [
        { brandId, categoryId, name: "Periode Prod 2020", createdAt: d2020 },
        { brandId, categoryId, name: "Periode Prod 2021", createdAt: d2021 },
      ],
    });

    const cases: [string, string][] = [
      ["year=2020", "2020"],
      ["month=7&year=2021", "2021"],
      ["startDate=2020-03-15&endDate=2020-03-15", "2020"],
      ["week=11&year=2020", "2020"],
    ];
    for (const [qs, year] of cases) {
      const c = await list(customersRoute, "customers", `search=Periode%20Cust&page=1&limit=10&${qs}`);
      assert.equal(c.meta.totalItems, 1, `customers ${qs}`);
      assert.equal((c.data[0] as unknown as { name: string }).name, `Periode Cust ${year}`);

      const p = await list(productsRoute, "products", `search=Periode%20Prod&page=1&limit=10&${qs}`);
      assert.equal(p.meta.totalItems, 1, `products ${qs}`);
      assert.equal((p.data[0] as unknown as { product: { name: string } }).product.name, `Periode Prod ${year}`);
    }
    const none = await list(customersRoute, "customers", "search=Periode%20Cust&page=1&limit=10&year=2019");
    assert.equal(none.meta.totalItems, 0);
    assert.deepEqual(none.data, []);
  });

  it("products: sort=name&order=asc|desc dihormati", async () => {
    await basePrisma().product.createMany({
      data: ["Urut C", "Urut A", "Urut B"].map((name) => ({ brandId, categoryId, name })),
    });
    const names = async (order: string) =>
      (await list(productsRoute, "products", `search=Urut&sort=name&order=${order}&page=1&limit=10`)).data.map(
        (r) => (r as unknown as { product: { name: string } }).product.name,
      );
    assert.deepEqual(await names("asc"), ["Urut A", "Urut B", "Urut C"]);
    assert.deepEqual(await names("desc"), ["Urut C", "Urut B", "Urut A"]);
  });

  it("halaman di luar totalPages → data kosong dengan meta benar", async () => {
    const p = await list(productsRoute, "products", "search=Campur&page=999&limit=5");
    assert.deepEqual(p.data, []);
    assert.deepEqual(p.meta, { currentPage: 999, totalPages: 3, totalItems: 12 });

    const c = await list(customersRoute, "customers", "search=Stabil%20Cust&page=999&limit=5");
    assert.deepEqual(c.data, []);
    assert.deepEqual(c.meta, { currentPage: 999, totalPages: 5, totalItems: 23 });
  });
});
