// Test isolasi lintas brand lewat route handler asli: guard permission di setiap route, id di body yang
// menunjuk data brand lain, raw SQL laporan, dan /api/shop yang membaca baris Brand aktif.
import "../helpers/testEnv";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { after, before, describe, it } from "node:test";
import { NextRequest } from "next/server";
import * as XLSX from "xlsx";
import * as categoryIdRoute from "../../app/api/categories/[id]/route";
import * as customerIdRoute from "../../app/api/customers/[id]/route";
import * as customersRoute from "../../app/api/customers/route";
import * as deliveryPlaceIdRoute from "../../app/api/delivery-places/[id]/route";
import * as deliveryPlacesRoute from "../../app/api/delivery-places/route";
import * as orderIdRoute from "../../app/api/orders/[id]/route";
import * as ordersExportRoute from "../../app/api/orders/export/excel/route";
import * as ordersRoute from "../../app/api/orders/route";
import * as paymentMethodIdRoute from "../../app/api/payment-methods/[id]/route";
import * as paymentMethodsRoute from "../../app/api/payment-methods/route";
import * as productIdRoute from "../../app/api/products/[id]/route";
import * as productsRoute from "../../app/api/products/route";
import * as reportTransactionsRoute from "../../app/api/reports/transactions/route";
import * as salesChannelIdRoute from "../../app/api/sales-channels/[id]/route";
import * as salesChannelsRoute from "../../app/api/sales-channels/route";
import * as shopRoute from "../../app/api/shop/route";
import { basePrisma } from "../../server/config/prisma";
import { runWithContext } from "../../server/http/context";
import { reportService, sumOrdersFinalPrice } from "../../server/modules/report/service";
import { migrateTestDb } from "../helpers/db";
import { call, loginToBrand, tokenFor } from "../helpers/http";

const SUPERADMIN = { email: "superadmin@albana.com", password: "superadmin-albana-clodi-250425" };
const NOT_IN_BRAND = "Data tidak ditemukan di brand aktif";

let defaultBrandId: string;
let defaultBrandName: string;
let brandB: string;
let ownerA: string; // token Brand Admin brand default (Superadmin)
let ownerB: string; // token Brand Admin brand B

// Fixture brand default (A) dan brand B
const A = { customerId: "", paymentMethodId: "", categoryId: "", productId: "", variantId: "", orderId: "" };
const B = {
  customerId: "",
  paymentMethodId: "",
  salesChannelId: "",
  deliveryPlaceId: "",
  categoryId: "",
  productId: "",
  variantId: "",
  orderId: "",
};
const B_CUSTOMER_NAME = "Customer Rahasia Brand B";
const B_ORDER_CODE = "B-SECRET-ORDER";
const A_ORDER_CODE = "A-VISIBLE-ORDER";

type OrderFixture = {
  brandId: string;
  customerId: string;
  paymentMethodId: string;
  productId: string;
  variantId: string;
  code: string;
  finalPrice: number;
};

async function createOrder(f: OrderFixture) {
  const orderId = randomUUID();
  await basePrisma().order.create({
    data: {
      id: orderId,
      brandId: f.brandId,
      ordererCustomerId: f.customerId,
      deliveryTargetCustomerId: f.customerId,
      OrderDetail: {
        create: {
          code: f.code,
          finalPrice: f.finalPrice,
          originalFinalPrice: f.finalPrice,
          paymentStatus: "SETTLEMENT",
          paymentMethodId: f.paymentMethodId,
          OrderProducts: {
            create: [{ orderId, productId: f.productId, productVariantId: f.variantId, productQty: 1 }],
          },
        },
      },
    },
  });
  return orderId;
}

async function createProduct(brandId: string, categoryId: string, name: string) {
  const product = await basePrisma().product.create({
    data: {
      brandId,
      categoryId,
      name,
      type: "BARANG_STOK_SENDIRI",
      productVariants: {
        create: [{ sku: `${name}-SKU`, stock: 100, productPrices: { create: [{ normal: 20000, buy: 1000 }] } }],
      },
    },
    include: { productVariants: true },
  });
  return { productId: product.id, variantId: product.productVariants[0].id };
}

/** Panggil handler excel dan kembalikan seluruh isi sheet sebagai teks. */
async function exportText(token: string) {
  const req = new NextRequest(new URL("/api/orders/export/excel", "http://localhost:3000"), {
    method: "GET",
    headers: new Headers({ authorization: `Bearer ${token}` }),
  });
  const res = await ordersExportRoute.GET(req, { params: Promise.resolve({}) });
  assert.equal(res.status, 200, await res.clone().text());
  const wb = XLSX.read(Buffer.from(await res.arrayBuffer()), { type: "buffer" });
  return wb.SheetNames.map((n) => XLSX.utils.sheet_to_csv(wb.Sheets[n])).join("\n");
}

describe("isolasi lintas brand", () => {
  before(async () => {
    await migrateTestDb();
    const { runSeed } = await import("../../prisma/seeders/main");
    await runSeed();
    const base = basePrisma();

    const defaultBrand = await base.brand.findUniqueOrThrow({ where: { slug: "albana-clodi" } });
    defaultBrandId = defaultBrand.id;
    defaultBrandName = defaultBrand.name;
    // Superadmin mulai di mode Global; masuk ke brand default (di sana ia anggota Brand Admin).
    ownerA = await loginToBrand(SUPERADMIN.email, SUPERADMIN.password, defaultBrandId);

    // Brand B + Brand Admin B (semua permission)
    brandB = (await base.brand.create({ data: { name: "Brand B Cross", slug: "brand-b-cross", owner: "Owner B" } })).id;
    const allPerms = await base.permission.findMany({ select: { id: true } });
    const roleB = await base.role.create({
      data: {
        brandId: brandB,
        name: "Brand Admin",
        isDefault: true,
        rolePermissions: { create: allPerms.map((p) => ({ permissionId: p.id })) },
      },
    });
    const userB = await base.user.create({ data: { email: "owner-b@test.local", fullname: "Owner B" } });
    await base.userBrandRole.create({ data: { userId: userB.id, brandId: brandB, roleId: roleB.id } });
    ownerB = tokenFor(userB.id, brandB);

    // Data brand B
    B.customerId = (await base.customer.create({ data: { brandId: brandB, name: B_CUSTOMER_NAME, category: "CUSTOMER" } })).id;
    B.paymentMethodId = (await base.paymentMethod.create({ data: { brandId: brandB, name: "Bank B" } })).id;
    B.salesChannelId = (await base.salesChannel.create({ data: { brandId: brandB, name: "Channel B" } })).id;
    B.deliveryPlaceId = (await base.deliveryPlace.create({ data: { brandId: brandB, name: "Gudang B" } })).id;
    B.categoryId = (await base.category.create({ data: { brandId: brandB, name: "Kategori B" } })).id;
    Object.assign(B, await createProduct(brandB, B.categoryId, "Produk-B"));
    B.orderId = await createOrder({ brandId: brandB, ...B, code: B_ORDER_CODE, finalPrice: 500000 });

    // Data brand A
    A.customerId = (await base.customer.create({ data: { brandId: defaultBrandId, name: "Customer A", category: "CUSTOMER" } })).id;
    A.paymentMethodId = (await base.paymentMethod.create({ data: { brandId: defaultBrandId, name: "Bank A" } })).id;
    A.categoryId = (await base.category.create({ data: { brandId: defaultBrandId, name: "Kategori A Cross" } })).id;
    Object.assign(A, await createProduct(defaultBrandId, A.categoryId, "Produk-A-Cross"));
    A.orderId = await createOrder({ brandId: defaultBrandId, ...A, code: A_ORDER_CODE, finalPrice: 30000 });
  });

  after(async () => {
    await basePrisma().$disconnect();
  });

  // ---------------------------------------------------------------- guard per route
  it("setiap route memakai guard sesuai tabel pemetaan; tidak ada roles lagi", () => {
    const resources: Record<string, string> = {
      categories: "category",
      customers: "customer",
      "delivery-places": "delivery-place",
      expenses: "expense",
      orders: "order",
      "payment-methods": "payment-method",
      products: "product",
      "sales-channels": "sales-channel",
    };
    // file → method → kode permission (guard any-of: kode digabung "|") | "auth" (auth: true) | "none"
    const expected: Record<string, Record<string, string>> = {
      "[...path]/route.ts": { GET: "none", POST: "none", PUT: "none", PATCH: "none", DELETE: "none" },
      "auth/login/route.ts": { POST: "none" },
      "auth/current/route.ts": { GET: "auth" },
      "auth/switch-brand/route.ts": { POST: "auth" },
      "auth/me/route.ts": { PATCH: "auth" },
      "health-check/route.ts": { GET: "none" },
      "regions/provinces/route.ts": { GET: "auth" },
      "regions/cities/[id]/route.ts": { GET: "auth" },
      "regions/districts/[id]/route.ts": { GET: "auth" },
      "regions/villages/[id]/route.ts": { GET: "auth" },
      "orders/[id]/cancel/route.ts": { PATCH: "order.cancel" },
      "receipts/[orderId]/route.ts": { GET: "receipt.view" },
      "shop/route.ts": { GET: "shop.manage", POST: "shop.manage", PATCH: "shop.manage" },
      "shipping-cost/calculate/route.ts": { GET: "shipping-cost.calculate" },
      "permissions/route.ts": { GET: "role.manage" },
      // Daftar role juga untuk pengelola anggota (pilihan role); tulis tetap role.manage.
      "roles/route.ts": { GET: "role.manage|user.invite", POST: "role.manage" },
      "roles/[id]/route.ts": { GET: "role.manage", PUT: "role.manage", DELETE: "role.manage" },
      "members/route.ts": { GET: "user.invite", POST: "user.invite" },
      "members/[userId]/route.ts": { PUT: "user.invite", DELETE: "user.invite" },
      "platform/brands/route.ts": { GET: "platform", POST: "platform" },
      "platform/brands/[id]/members/route.ts": { POST: "platform" },
      "platform/brands/[id]/roles/route.ts": { GET: "platform" },
      // Pengaturan global: publik untuk halaman login, ubah hanya platform admin (tanpa brand).
      "app-settings/public/route.ts": { GET: "none" },
      "app-settings/route.ts": { GET: "platform", PATCH: "platform" },
      // Upload logo: shop.manage (brand aktif) atau platform admin di mode Global — dicek di handler.
      "uploads/logo/route.ts": { POST: "auth" },
    };
    for (const x of ["expenses", "orders", "payments-transactions", "products-sold", "products", "transactions"]) {
      expected[`reports/${x}/route.ts`] = { GET: `report.${x}.view` };
    }
    for (const [dir, res] of Object.entries(resources)) {
      expected[`${dir}/route.ts`] = { GET: `${res}.read`, POST: `${res}.create` };
      expected[`${dir}/[id]/route.ts`] = { GET: `${res}.read`, PUT: `${res}.update`, DELETE: `${res}.delete` };
      if (!["categories", "delivery-places", "payment-methods", "sales-channels"].includes(dir)) {
        expected[`${dir}/export/excel/route.ts`] = { "*": `${res}.export` };
        expected[`${dir}/import/excel/route.ts`] = { "*": `${res}.import` };
      }
    }

    const root = join(process.cwd(), "app/api");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (name === "route.ts") files.push(relative(root, p));
      }
    };
    walk(root);
    assert.deepEqual(files.sort(), Object.keys(expected).sort(), "daftar route berubah: perbarui tabel guard");

    for (const file of files) {
      const src = readFileSync(join(root, file), "utf8");
      assert.ok(!/\broles\s*:/.test(src), `${file} masih memakai roles`);
      const chunks = src.split(/export const (GET|POST|PUT|PATCH|DELETE) = /).slice(1);
      const found: Record<string, string> = {};
      for (let i = 0; i < chunks.length; i += 2) {
        const body = chunks[i + 1].split(/\nexport const /)[0];
        const single = body.match(/permission:\s*"([^"]+)"/)?.[1];
        const anyOf = body.match(/permission:\s*\[([^\]]*)\]/)?.[1];
        const perm = single ?? (anyOf !== undefined ? [...anyOf.matchAll(/"([^"]+)"/g)].map((m) => m[1]).join("|") : undefined);
        found[chunks[i]] = perm ?? (/platformAdmin:\s*true/.test(body) ? "platform" : /auth:\s*true/.test(body) ? "auth" : "none");
      }
      const exp = expected[file];
      for (const [method, guard] of Object.entries(found)) {
        assert.equal(guard, exp[method] ?? exp["*"], `${file} ${method}`);
      }
      if (!exp["*"]) assert.deepEqual(Object.keys(found).sort(), Object.keys(exp).sort(), `${file} methods`);
    }
    assert.ok(!existsSync(join(process.cwd(), "server/http/roles.ts")), "server/http/roles.ts harus dihapus");
  });

  it("role kustom tanpa order.read → GET /api/orders 403", async () => {
    const base = basePrisma();
    const perm = await base.permission.findUniqueOrThrow({ where: { code: "customer.read" } });
    const role = await base.role.create({
      data: { brandId: defaultBrandId, name: "Tanpa Order", rolePermissions: { create: [{ permissionId: perm.id }] } },
    });
    const user = await base.user.create({ data: { email: "no-order@test.local" } });
    await base.userBrandRole.create({ data: { userId: user.id, brandId: defaultBrandId, roleId: role.id } });
    const token = tokenFor(user.id, defaultBrandId);

    const res = await call(ordersRoute.GET, { url: "/api/orders", token });
    assert.equal(res.status, 403);
    assert.equal(res.body.message, "Forbidden - tidak memiliki izin order.read");
    // permission yang dimiliki tetap jalan
    assert.equal((await call(customersRoute.GET, { url: "/api/customers", token })).status, 200);
  });

  // ---------------------------------------------------------------- baca/ubah lewat id di URL
  it("GET /api/customers tidak memuat customer brand B", async () => {
    const res = await call(customersRoute.GET, { url: "/api/customers", token: ownerA });
    assert.equal(res.status, 200);
    const text = JSON.stringify(res.body);
    assert.ok(!text.includes(B.customerId));
    assert.ok(!text.includes(B_CUSTOMER_NAME));
    assert.ok(text.includes(A.customerId));
  });

  it("GET /api/customers/<id B> → tidak ditemukan", async () => {
    const res = await call(customerIdRoute.GET, { url: `/api/customers/${B.customerId}`, token: ownerA, params: { id: B.customerId } });
    assert.ok(res.status === 404 || res.body.success === false, JSON.stringify(res.body));
    assert.ok(!JSON.stringify(res.body).includes(B_CUSTOMER_NAME));
  });

  it("PUT /api/customers/<id B> tidak mengubah baris B", async () => {
    const res = await call(customerIdRoute.PUT, {
      method: "PUT",
      url: `/api/customers/${B.customerId}`,
      token: ownerA,
      params: { id: B.customerId },
      json: { name: "Dibajak" },
    });
    assert.equal(res.body.success, false);
    const row = await basePrisma().customer.findUniqueOrThrow({ where: { id: B.customerId } });
    assert.equal(row.name, B_CUSTOMER_NAME);
  });

  // ---------------------------------------------------------------- pagination list (meta brand aktif + filter)
  it("GET /api/customers?page&limit → meta.totalItems mengikuti brand aktif dan filter pencarian", async () => {
    const base = basePrisma();
    const all = await call(customersRoute.GET, { url: "/api/customers?page=1&limit=5", token: ownerA });
    assert.equal(all.status, 200, JSON.stringify(all.body));
    const totalA = await base.customer.count({ where: { brandId: defaultBrandId } });
    assert.equal(all.body.responseObject.meta.totalItems, totalA);
    assert.ok(all.body.responseObject.data.length <= 5);

    const res = await call(customersRoute.GET, { url: "/api/customers?page=1&limit=5&search=Customer%20A", token: ownerA });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const expected = await base.customer.count({
      where: { brandId: defaultBrandId, name: { contains: "Customer A", mode: "insensitive" } },
    });
    assert.ok(expected > 0);
    assert.equal(res.body.responseObject.meta.totalItems, expected);
    assert.equal(res.body.responseObject.meta.totalPages, Math.ceil(expected / 5));
  });

  it("GET /api/products?page&limit → meta.totalItems mengikuti brand aktif dan filter pencarian", async () => {
    const base = basePrisma();
    const res = await call(productsRoute.GET, { url: "/api/products?page=1&limit=5&search=Produk-A-Cross", token: ownerA });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const expected = await base.product.count({
      where: { brandId: defaultBrandId, name: { contains: "Produk-A-Cross", mode: "insensitive" } },
    });
    assert.equal(expected, 1);
    assert.equal(res.body.responseObject.meta.totalItems, expected);
    assert.equal(res.body.responseObject.meta.totalPages, 1);

    const all = await call(productsRoute.GET, { url: "/api/products?page=1&limit=100&search=", token: ownerA });
    assert.equal(all.status, 200, JSON.stringify(all.body));
    assert.equal(all.body.responseObject.meta.totalItems, await base.product.count({ where: { brandId: defaultBrandId } }));
    assert.ok(!JSON.stringify(all.body).includes(B.productId));
  });

  // ---------------------------------------------------------------- pengaturan per brand (CRUD lintas brand)
  const settingsModules = [
    {
      label: "sales-channels",
      list: () => salesChannelsRoute,
      item: () => salesChannelIdRoute,
      bId: () => B.salesChannelId,
      bName: "Channel B",
      row: (id: string) => basePrisma().salesChannel.findUnique({ where: { id } }),
      findByName: (name: string) => basePrisma().salesChannel.findMany({ where: { name } }),
      create: (name: string) => ({ name, isActive: true }),
    },
    {
      label: "payment-methods",
      list: () => paymentMethodsRoute,
      item: () => paymentMethodIdRoute,
      bId: () => B.paymentMethodId,
      bName: "Bank B",
      row: (id: string) => basePrisma().paymentMethod.findUnique({ where: { id } }),
      findByName: (name: string) => basePrisma().paymentMethod.findMany({ where: { name } }),
      create: (name: string) => ({ name, bankName: "BCA", bankBranch: "Pusat", accountNumber: "123" }),
    },
    {
      label: "delivery-places",
      list: () => deliveryPlacesRoute,
      item: () => deliveryPlaceIdRoute,
      bId: () => B.deliveryPlaceId,
      bName: "Gudang B",
      row: (id: string) => basePrisma().deliveryPlace.findUnique({ where: { id } }),
      findByName: (name: string) => basePrisma().deliveryPlace.findMany({ where: { name } }),
      create: (name: string) => ({ name, address: "Jl. Test", phoneNumber: "0800" }),
    },
  ];

  for (const m of settingsModules) {
    describe(`/api/${m.label} terisolasi per brand`, () => {
      it("GET list tidak memuat item brand B", async () => {
        const res = await call(m.list().GET, { url: `/api/${m.label}`, token: ownerA });
        assert.equal(res.status, 200, JSON.stringify(res.body));
        const text = JSON.stringify(res.body);
        assert.ok(!text.includes(m.bId()), "id B bocor");
        assert.ok(!text.includes(m.bName), "nama B bocor");
        // kontrol: brand B sendiri melihatnya
        const resB = await call(m.list().GET, { url: `/api/${m.label}`, token: ownerB });
        assert.ok(JSON.stringify(resB.body).includes(m.bId()));
      });

      it("GET /[id] item brand B → tidak ditemukan", async () => {
        const res = await call(m.item().GET, { url: `/api/${m.label}/${m.bId()}`, token: ownerA, params: { id: m.bId() } });
        assert.ok(res.status === 404 || res.body.success === false, JSON.stringify(res.body));
        assert.ok(!JSON.stringify(res.body).includes(m.bName));
      });

      it("PUT item brand B → baris B tidak berubah", async () => {
        const res = await call(m.item().PUT, {
          method: "PUT",
          url: `/api/${m.label}/${m.bId()}`,
          token: ownerA,
          params: { id: m.bId() },
          json: { name: "Dibajak" },
        });
        assert.equal(res.body.success, false, JSON.stringify(res.body));
        const row = await m.row(m.bId());
        assert.equal(row?.name, m.bName);
        assert.equal(row?.brandId, brandB);
      });

      it("DELETE item brand B → baris B masih ada", async () => {
        const res = await call(m.item().DELETE, {
          method: "DELETE",
          url: `/api/${m.label}/${m.bId()}`,
          token: ownerA,
          params: { id: m.bId() },
        });
        assert.equal(res.body.success, false, JSON.stringify(res.body));
        assert.ok(await m.row(m.bId()), "baris B terhapus");
      });

      it("POST baru → brand_id = brand aktif, tidak bisa dipaksa ke brand B lewat body", async () => {
        const name = `Baru ${m.label} ${randomUUID().slice(0, 8)}`;
        const res = await call(m.list().POST, {
          url: `/api/${m.label}`,
          token: ownerA,
          json: { ...m.create(name), brandId: brandB, brand: { connect: { id: brandB } } },
        });
        assert.equal(res.body.success, true, JSON.stringify(res.body));
        const rows = await m.findByName(name);
        assert.equal(rows.length, 1);
        assert.equal(rows[0].brandId, defaultBrandId);

        // kontrol: PUT/DELETE pada item milik brand aktif tetap berjalan (guard tidak salah tolak)
        const id = rows[0].id;
        const put = await call(m.item().PUT, {
          method: "PUT",
          url: `/api/${m.label}/${id}`,
          token: ownerA,
          params: { id },
          json: { name: `${name} v2`, brandId: brandB },
        });
        assert.equal(put.body.success, true, JSON.stringify(put.body));
        const updated = await m.row(id);
        assert.equal(updated?.name, `${name} v2`);
        assert.equal(updated?.brandId, defaultBrandId);
        const del = await call(m.item().DELETE, { method: "DELETE", url: `/api/${m.label}/${id}`, token: ownerA, params: { id } });
        assert.equal(del.body.success, true, JSON.stringify(del.body));
        assert.equal(await m.row(id), null);
      });
    });
  }

  // ---------------------------------------------------------------- id di body
  it("POST /api/orders dengan ordererCustomerId brand B → 404", async () => {
    const before = await basePrisma().order.count();
    const res = await call(ordersRoute.POST, {
      url: "/api/orders",
      token: ownerA,
      json: {
        order: { ordererCustomerId: B.customerId, deliveryTargetCustomerId: A.customerId },
        orderDetail: {
          detail: {},
          paymentMethod: { id: A.paymentMethodId, status: "SETTLEMENT" },
          orderProducts: [{ productId: A.productId, productVariantId: A.variantId, productQty: 1 }],
        },
      },
    });
    assert.equal(res.status, 404);
    assert.equal(res.body.message, NOT_IN_BRAND);
    assert.equal(await basePrisma().order.count(), before);
  });

  it("POST /api/orders dengan id brand B lain (payment, varian, produk, channel, tempat) → 404", async () => {
    const valid = {
      order: { ordererCustomerId: A.customerId, deliveryTargetCustomerId: A.customerId },
      orderDetail: {
        detail: {},
        paymentMethod: { id: A.paymentMethodId, status: "SETTLEMENT" },
        orderProducts: [{ productId: A.productId, productVariantId: A.variantId, productQty: 1 }],
      },
    };
    const variants = [
      { ...valid, orderDetail: { ...valid.orderDetail, paymentMethod: { id: B.paymentMethodId } } },
      { ...valid, orderDetail: { ...valid.orderDetail, orderProducts: [{ productId: A.productId, productVariantId: B.variantId, productQty: 1 }] } },
      { ...valid, orderDetail: { ...valid.orderDetail, orderProducts: [{ productId: B.productId, productQty: 1 }] } },
      { ...valid, order: { ...valid.order, salesChannelId: B.salesChannelId } },
      { ...valid, order: { ...valid.order, deliveryPlaceId: B.deliveryPlaceId } },
      {
        ...valid,
        orderDetail: {
          ...valid.orderDetail,
          detail: { otherFees: { installments: { paymentMethodId: B.paymentMethodId, amount: 1000 } } },
        },
      },
    ];
    for (const json of variants) {
      const res = await call(ordersRoute.POST, { url: "/api/orders", token: ownerA, json });
      assert.equal(res.status, 404, JSON.stringify(json));
      assert.equal(res.body.message, NOT_IN_BRAND);
    }
    const variantB = await basePrisma().productVariant.findUniqueOrThrow({ where: { id: B.variantId } });
    assert.equal(variantB.stock, 100);
  });

  it("POST /api/orders dengan semua id milik brand aktif → berhasil (guard tidak salah tolak)", async () => {
    const res = await call(ordersRoute.POST, {
      url: "/api/orders",
      token: ownerA,
      json: {
        order: { ordererCustomerId: A.customerId, deliveryTargetCustomerId: A.customerId },
        orderDetail: {
          detail: {},
          paymentMethod: { id: A.paymentMethodId, status: "SETTLEMENT" },
          orderProducts: [{ productId: A.productId, productVariantId: A.variantId, productQty: 1 }],
        },
      },
    });
    assert.equal(res.body.success, true, JSON.stringify(res.body));
    const variantA = await basePrisma().productVariant.findUniqueOrThrow({ where: { id: A.variantId } });
    assert.equal(variantA.stock, 99);
  });

  it("PUT /api/orders/<id A> dengan salesChannelId / customer brand B → 404, order A tidak berubah", async () => {
    for (const order of [{ salesChannelId: B.salesChannelId }, { deliveryTargetCustomerId: B.customerId }]) {
      const res = await call(orderIdRoute.PUT, {
        method: "PUT",
        url: `/api/orders/${A.orderId}`,
        token: ownerA,
        params: { id: A.orderId },
        json: { order, orderDetail: { detail: {}, paymentMethod: {} } },
      });
      assert.equal(res.status, 404);
      assert.equal(res.body.message, NOT_IN_BRAND);
    }
    const row = await basePrisma().order.findUniqueOrThrow({ where: { id: A.orderId } });
    assert.equal(row.salesChannelId, null);
    assert.equal(row.deliveryTargetCustomerId, A.customerId);
  });

  it("PUT /api/products/<id A> dengan categoryId / varian brand B → 404", async () => {
    for (const json of [{ categoryId: B.categoryId }, { productVariants: [{ id: B.variantId, sku: "x", stock: 1, size: "x", color: "x" }] }]) {
      const res = await call(productIdRoute.PUT, {
        method: "PUT",
        url: `/api/products/${A.productId}`,
        token: ownerA,
        params: { id: A.productId },
        json,
      });
      assert.equal(res.status, 404, JSON.stringify(res.body));
      assert.equal(res.body.message, NOT_IN_BRAND);
    }
    const product = await basePrisma().product.findUniqueOrThrow({ where: { id: A.productId } });
    assert.equal(product.categoryId, A.categoryId);
    const variantB = await basePrisma().productVariant.findUniqueOrThrow({ where: { id: B.variantId } });
    assert.equal(variantB.sku, "Produk-B-SKU");
  });

  it("POST /api/products dengan categoryId brand B → 404", async () => {
    const res = await call(productsRoute.POST, {
      url: "/api/products",
      token: ownerA,
      json: {
        product: { name: "Produk Baru", description: "x", type: "BARANG_STOK_SENDIRI", isPublish: true, weight: 1, categoryId: B.categoryId },
        productVariants: [{ sku: "NEW-SKU-CROSS", stock: 1, size: "M", color: "Merah" }],
      },
    });
    assert.equal(res.status, 404);
    assert.equal(res.body.message, NOT_IN_BRAND);
  });

  it("relasi bersarang di body (connect) tidak bisa menyentuh data brand B", async () => {
    // customer A "mengambil" order B
    const resCustomer = await call(customerIdRoute.PUT, {
      method: "PUT",
      url: `/api/customers/${A.customerId}`,
      token: ownerA,
      params: { id: A.customerId },
      json: { name: "Customer A", ordersAsOrderer: { connect: [{ id: B.orderId }] } },
    });
    assert.equal(resCustomer.status, 200, JSON.stringify(resCustomer.body)); // field skalar tetap tersimpan
    const orderB = await basePrisma().order.findUniqueOrThrow({ where: { id: B.orderId } });
    assert.equal(orderB.ordererCustomerId, B.customerId);

    // kategori A "mengambil" produk B
    const resCategory = await call(categoryIdRoute.PUT, {
      method: "PUT",
      url: `/api/categories/${A.categoryId}`,
      token: ownerA,
      params: { id: A.categoryId },
      json: { name: "Kategori A Cross 2", products: { connect: [{ id: B.productId }] } },
    });
    assert.equal(resCategory.body.success, true, JSON.stringify(resCategory.body));
    assert.equal((await basePrisma().category.findUniqueOrThrow({ where: { id: A.categoryId } })).name, "Kategori A Cross 2");
    const productB = await basePrisma().product.findUniqueOrThrow({ where: { id: B.productId } });
    assert.equal(productB.categoryId, B.categoryId);
  });

  it("PUT customer/category dengan `id` lain di body → sukses, id baris tidak berubah", async () => {
    const otherId = randomUUID();
    const resCustomer = await call(customerIdRoute.PUT, {
      method: "PUT",
      url: `/api/customers/${A.customerId}`,
      token: ownerA,
      params: { id: A.customerId },
      json: { name: "Customer A", id: otherId },
    });
    assert.equal(resCustomer.status, 200, JSON.stringify(resCustomer.body));
    assert.ok(await basePrisma().customer.findUnique({ where: { id: A.customerId } }));
    assert.equal(await basePrisma().customer.findUnique({ where: { id: otherId } }), null);

    const resCategory = await call(categoryIdRoute.PUT, {
      method: "PUT",
      url: `/api/categories/${A.categoryId}`,
      token: ownerA,
      params: { id: A.categoryId },
      json: { name: "Kategori A Cross 3", id: otherId },
    });
    assert.equal(resCategory.body.success, true, JSON.stringify(resCategory.body));
    assert.ok(await basePrisma().category.findUnique({ where: { id: A.categoryId } }));
    assert.equal(await basePrisma().category.findUnique({ where: { id: otherId } }), null);
  });

  // ---------------------------------------------------------------- export & laporan
  it("GET /api/orders/export/excel tidak memuat order brand B", async () => {
    const text = await exportText(ownerA);
    assert.ok(text.includes(A_ORDER_CODE), "export brand A harus memuat order A");
    assert.ok(!text.includes(B_ORDER_CODE));
    assert.ok(!text.includes(B.orderId));
    assert.ok(!text.includes(B_CUSTOMER_NAME));
    assert.ok((await exportText(ownerB)).includes(B_ORDER_CODE));
  });

  it("GET /api/reports/transactions hanya menghitung order brand aktif", async () => {
    const get = async (token: string) => {
      const res = await call(reportTransactionsRoute.GET, { url: "/api/reports/transactions", token });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      return res.body.responseObject.keuntungan as number;
    };
    const a1 = await get(ownerA);
    const b1 = await get(ownerB);
    assert.equal(b1, 500000 - 1000);

    // order baru di brand B tidak mengubah laporan brand A
    await createOrder({ brandId: brandB, ...B, code: "B-SECOND", finalPrice: 7000000 });
    assert.equal(await get(ownerA), a1);
    assert.equal(await get(ownerB), b1 + 7000000 - 1000);
  });

  it("raw SQL total order (summaryOrders) hanya menjumlah order brand yang diminta", async () => {
    const expected = async (brandId: string) =>
      (await basePrisma().orderDetail.aggregate({ _sum: { finalPrice: true }, where: { Order: { brandId } } }))._sum
        .finalPrice ?? 0;
    const raw = (brandId: string) =>
      runWithContext({ userId: "x", brandId }, async () => Number((await sumOrdersFinalPrice(brandId))[0].total_amount ?? 0));

    const a1 = await raw(defaultBrandId);
    assert.equal(a1, await expected(defaultBrandId));
    assert.ok(a1 > 0, "brand default punya order fixture");

    // order baru di brand B tidak memengaruhi hasil brand default
    await createOrder({ brandId: brandB, ...B, code: "B-RAW-SUM", finalPrice: 1234567 });
    assert.equal(await raw(defaultBrandId), a1);
    assert.equal(await raw(brandB), await expected(brandB));
  });

  it("laporan dengan raw SQL menolak berjalan tanpa brand aktif", async () => {
    await assert.rejects(() => reportService.summaryTransaction({}));
    await assert.rejects(() => runWithContext({ userId: "x", brandId: null }, () => reportService.summaryOrders({})));
  });

  // ---------------------------------------------------------------- shop = brand aktif
  it("GET /api/shop mengembalikan brand default, bukan B", async () => {
    const res = await call(shopRoute.GET, { url: "/api/shop", token: ownerA });
    assert.equal(res.status, 200);
    const shop = res.body.responseObject;
    assert.equal(shop.id, defaultBrandId);
    assert.equal(shop.name, defaultBrandName);
    for (const k of ["name", "description", "email", "phoneNumber", "address", "owner", "logo", "banner", "createdAt", "updatedAt"]) {
      assert.ok(k in shop, `field ${k}`);
    }
    const resB = await call(shopRoute.GET, { url: "/api/shop", token: ownerB });
    assert.equal(resB.body.responseObject.name, "Brand B Cross");
  });

  it("PATCH /api/shop mengubah brand aktif saja; field brand lain di body diabaikan", async () => {
    const res = await call(shopRoute.PATCH, {
      method: "PATCH",
      url: "/api/shop",
      token: ownerB,
      json: { name: "Brand B Baru", owner: "Pemilik B", slug: "dibajak", isActive: false },
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.responseObject.name, "Brand B Baru");
    const rowB = await basePrisma().brand.findUniqueOrThrow({ where: { id: brandB } });
    assert.equal(rowB.name, "Brand B Baru");
    assert.equal(rowB.owner, "Pemilik B");
    assert.equal(rowB.slug, "brand-b-cross");
    assert.equal(rowB.isActive, true);
    const rowA = await basePrisma().brand.findUniqueOrThrow({ where: { id: defaultBrandId } });
    assert.equal(rowA.name, defaultBrandName);

    // POST berperilaku sama dengan update
    const post = await call(shopRoute.POST, { url: "/api/shop", token: ownerB, json: { name: "Brand B Cross" } });
    assert.equal(post.status, 200, JSON.stringify(post.body));
    assert.equal((await basePrisma().brand.findUniqueOrThrow({ where: { id: brandB } })).name, "Brand B Cross");
  });
});
