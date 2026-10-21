// Test scoping Prisma per brand: di dalam konteks, query otomatis dibatasi ke brand aktif;
// di luar konteks client berperilaku seperti Prisma biasa.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { migrateTestDb, TEST_DB_URL } from "../helpers/db";

process.env.DATABASE_POOL_URL = TEST_DB_URL;

type PrismaModule = typeof import("../../server/config/prisma");
type ContextHelper = typeof import("../helpers/context");

let db: PrismaModule;
let asBrand: ContextHelper["asBrand"];
let defaultBrandId: string;
let brandB: string;
let defaultCustomerId: string;
let defaultVariantId: string;
let brandBCustomerId: string;
let brandBVariantId: string;

// Catatan: callback asBrand sengaja mengembalikan PrismaPromise mentah (lazy) — runWithContext harus
// tetap menjalankannya di dalam konteks.
// Setiap test mandiri: data brand B dikosongkan lalu fixture-nya (customer, product + variant) dibuat ulang di
// beforeEach, sehingga urutan test / --test-only tidak mengubah hasil.
describe("prisma brand scoping", () => {
  before(async () => {
    await migrateTestDb();
    const { runSeed } = await import("../../prisma/seeders/main");
    await runSeed();
    db = await import("../../server/config/prisma");
    ({ asBrand } = await import("../helpers/context"));
    const base = db.basePrisma();
    defaultBrandId = (await base.brand.findUniqueOrThrow({ where: { slug: "albana-clodi" } })).id;
    brandB = (await base.brand.create({ data: { name: "Brand B", slug: "brand-b" } })).id;
    defaultCustomerId = (await base.customer.findFirstOrThrow({ where: { brandId: defaultBrandId } })).id;
    defaultVariantId = (
      await base.productVariant.findFirstOrThrow({ where: { product: { brandId: defaultBrandId } } })
    ).id;
  });

  beforeEach(async () => {
    const base = db.basePrisma();
    await base.expense.deleteMany({ where: { brandId: brandB } });
    await base.product.deleteMany({ where: { brandId: brandB } }); // variant & price ikut terhapus (cascade)
    await base.category.deleteMany({ where: { brandId: brandB } });
    await base.customer.deleteMany({ where: { brandId: brandB } });
    brandBCustomerId = (await base.customer.create({ data: { name: "fixture-b", brandId: brandB } })).id;
    const product = await base.product.create({
      data: { name: "fixture-b", brandId: brandB, productVariants: { create: [{ sku: "FIX-B-1" }] } },
      include: { productVariants: true },
    });
    brandBVariantId = product.productVariants[0].id;
  });

  after(async () => {
    await db?.basePrisma().$disconnect();
  });

  it("create di konteks B menghasilkan brandId B", async () => {
    const c = await asBrand(brandB, () => db.prismaClient().customer.create({ data: db.withBrand({ name: "x" }) }));
    assert.equal(c.brandId, brandB);
  });

  it("create tidak bisa menimpa brandId dengan brand lain", async () => {
    const c = await asBrand(brandB, () =>
      db.prismaClient().customer.create({ data: { name: "spoof", brandId: defaultBrandId } }),
    );
    assert.equal(c.brandId, brandB);
  });

  it("create dengan input relasi (checked, mis. category.connect) tetap memakai brand aktif", async () => {
    const p = await asBrand(brandB, async () => {
      const cat = await db.prismaClient().category.create({ data: db.withBrand({ name: "Kategori B" }) });
      return db.prismaClient().product.create({
        data: {
          name: "Checked",
          brand: { connect: { id: defaultBrandId } },
          category: { connect: { id: cat.id } },
          productVariants: { create: [{ sku: "CHK-1" }] },
        },
      });
    });
    assert.equal(p.brandId, brandB);
  });

  it("updateMany model turunan di konteks B tidak menyentuh varian brand default", async () => {
    const res = await asBrand(brandB, () =>
      db.prismaClient().productVariant.updateMany({ where: { id: defaultVariantId }, data: { sku: "HACKED" } }),
    );
    assert.equal(res.count, 0);
  });

  it("createMany memaksa brandId tiap elemen", async () => {
    await asBrand(brandB, () =>
      db.prismaClient().expense.createMany({
        data: [
          { itemName: "e1", brandId: defaultBrandId },
          { itemName: "e2", brandId: defaultBrandId },
        ],
      }),
    );
    const rows = await db.basePrisma().expense.findMany({ where: { itemName: { in: ["e1", "e2"] } } });
    assert.equal(rows.length, 2);
    assert.ok(rows.every((r) => r.brandId === brandB));
  });

  it("findMany di konteks B tidak memuat customer brand default", async () => {
    const rows = await asBrand(brandB, () => db.prismaClient().customer.findMany());
    assert.ok(rows.length > 0);
    assert.ok(rows.every((r) => r.brandId === brandB));
  });

  it("findUnique id customer brand default → null", async () => {
    const r = await asBrand(brandB, () =>
      db.prismaClient().customer.findUnique({ where: { id: defaultCustomerId } }),
    );
    assert.equal(r, null);
  });

  it("update customer brand default → P2025", async () => {
    await assert.rejects(
      asBrand(brandB, () =>
        db.prismaClient().customer.update({ where: { id: defaultCustomerId }, data: { name: "hacked" } }),
      ),
      (e: { code?: string }) => e.code === "P2025",
    );
    const still = await db.basePrisma().customer.findUniqueOrThrow({ where: { id: defaultCustomerId } });
    assert.notEqual(still.name, "hacked");
  });

  it("count = jumlah customer brand B saja", async () => {
    const n = await asBrand(brandB, () => db.prismaClient().customer.count());
    const expected = await db.basePrisma().customer.count({ where: { brandId: brandB } });
    assert.equal(n, expected);
    assert.ok(n < (await db.basePrisma().customer.count()));
  });

  it("productVariant.findUnique varian brand default → null", async () => {
    const r = await asBrand(brandB, () =>
      db.prismaClient().productVariant.findUnique({ where: { id: defaultVariantId } }),
    );
    assert.equal(r, null);
    const own = await asBrand(defaultBrandId, () =>
      db.prismaClient().productVariant.findUnique({ where: { id: defaultVariantId } }),
    );
    assert.equal(own?.id, defaultVariantId);
    const ownB = await asBrand(brandB, () =>
      db.prismaClient().productVariant.findUnique({ where: { id: brandBVariantId } }),
    );
    assert.equal(ownB?.id, brandBVariantId);
  });

  it("where.brandId brand lain melempar error; brand aktif atau bentuk filter lain tetap jalan", async () => {
    await assert.rejects(
      asBrand(brandB, () => db.prismaClient().customer.findMany({ where: { brandId: defaultBrandId } })),
      { message: "brandId pada where tidak sama dengan brand aktif" },
    );
    const same = await asBrand(brandB, () => db.prismaClient().customer.findMany({ where: { brandId: brandB } }));
    assert.deepEqual(
      same.map((r) => r.id),
      [brandBCustomerId],
    );
    const other = await asBrand(brandB, () =>
      db.prismaClient().customer.findMany({ where: { brandId: { in: [defaultBrandId, brandB] } } }),
    );
    assert.ok(other.length > 0 && other.every((r) => r.brandId === brandB));
  });

  it("filter relasi milik pemanggil pada model turunan tetap dipertahankan", async () => {
    const rows = await asBrand(defaultBrandId, () =>
      db.prismaClient().productVariant.findMany({ where: { product: { name: "tidak-ada-produk-ini" } } }),
    );
    assert.equal(rows.length, 0);
  });

  it("update/updateMany/upsert.update tidak bisa memindahkan baris B ke brand lain", async () => {
    const p = () => db.prismaClient();
    const brandOf = async (id: string) => (await db.basePrisma().customer.findUniqueOrThrow({ where: { id } })).brandId;
    const own = await asBrand(brandB, () => p().customer.create({ data: db.withBrand({ name: "own-b" }) }));
    await asBrand(brandB, () => p().customer.update({ where: { id: own.id }, data: { brandId: defaultBrandId } }));
    assert.equal(await brandOf(own.id), brandB);
    await asBrand(brandB, () =>
      p().customer.update({ where: { id: own.id }, data: { brand: { connect: { id: defaultBrandId } } } }),
    );
    assert.equal(await brandOf(own.id), brandB);
    const res = await asBrand(brandB, () =>
      p().customer.updateMany({ where: { id: own.id }, data: { brandId: defaultBrandId, name: "own-b-many" } }),
    );
    assert.equal(res.count, 1);
    assert.equal(await brandOf(own.id), brandB);
    await asBrand(brandB, () =>
      p().customer.upsert({
        where: { id: own.id },
        create: db.withBrand({ name: "unused" }),
        update: { brandId: defaultBrandId, name: "own-b-upserted" },
      }),
    );
    const after = await db.basePrisma().customer.findUniqueOrThrow({ where: { id: own.id } });
    assert.equal(after.brandId, brandB);
    assert.equal(after.name, "own-b-upserted");
  });

  it("deleteMany di konteks B tidak menghapus customer brand default", async () => {
    const before = await db.basePrisma().customer.count({ where: { brandId: defaultBrandId } });
    await asBrand(brandB, () => db.prismaClient().customer.deleteMany({}));
    assert.equal(await db.basePrisma().customer.count({ where: { brandId: defaultBrandId } }), before);
    assert.equal(await db.basePrisma().customer.count({ where: { brandId: brandB } }), 0);
  });

  it("upsert di konteks B membuat baris dengan brand B dan tidak menyentuh brand default", async () => {
    const r = await asBrand(brandB, () =>
      db.prismaClient().customer.upsert({
        where: { id: defaultCustomerId },
        create: db.withBrand({ name: "upserted" }),
        update: { name: "hacked-upsert" },
      }),
    );
    assert.equal(r.brandId, brandB);
    assert.notEqual(r.id, defaultCustomerId);
    const still = await db.basePrisma().customer.findUniqueOrThrow({ where: { id: defaultCustomerId } });
    assert.notEqual(still.name, "hacked-upsert");
  });

  it("$transaction(async tx) di dalam konteks ikut ter-scope", async () => {
    const res = await asBrand(brandB, () =>
      db.prismaClient().$transaction(async (tx) => {
        const created = await tx.customer.create({ data: db.withBrand({ name: "in-tx" }) });
        const found = await tx.customer.findUnique({ where: { id: defaultCustomerId } });
        const all = await tx.customer.findMany();
        return { created, found, all };
      }),
    );
    assert.equal(res.created.brandId, brandB);
    assert.equal(res.found, null);
    assert.ok(res.all.every((r) => r.brandId === brandB));
  });

  it("di luar konteks findMany mengembalikan semua brand", async () => {
    const rows = await db.prismaClient().customer.findMany();
    const brands = new Set(rows.map((r) => r.brandId));
    assert.ok(brands.has(defaultBrandId));
    assert.ok(brands.has(brandB));
  });

  it("withBrand di luar konteks melempar error", () => {
    assert.throws(() => db.withBrand({ name: "x" }));
  });
});
