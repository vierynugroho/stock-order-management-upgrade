// Pembersihan file storage (driver local, direktori sementara): logo brand / global yang diganti atau dikosongkan
// dihapus; gambar varian produk diunggah ke `brands/<folder>/products/<productId>/<variantId>-<ts>.<ext>` (field file
// `variantImages[<index varian>]`) dan dihapus saat diganti / dikosongkan / variannya dihapus / produknya dihapus.
import "../helpers/testEnv";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import * as appSettingsRoute from "../../app/api/app-settings/route";
import * as productIdRoute from "../../app/api/products/[id]/route";
import * as productsRoute from "../../app/api/products/route";
import * as shopRoute from "../../app/api/shop/route";
import { basePrisma } from "../../server/config/prisma";
import { deleteObjects, putObject } from "../../server/lib/storage";
import { brandFolder } from "../../server/modules/upload/service";
import { migrateTestDb } from "../helpers/db";
import { call, tokenFor } from "../helpers/http";

const MAX_BYTES = 2 * 1024 * 1024;
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 2)]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0, 0, 0, 0]), Buffer.from("WEBPVP8 "), Buffer.alloc(32, 3)]);
const FOREIGN = "https://ik.imagekit.io/vieryn/Albana/ALBANA%20PRODUCT.png?updatedAt=1756954124902";

let dir: string;
let brandId: string;
let otherBrandId: string;
let folder: string;
let otherFolder: string;
let categoryId: string;
let token: string;
let globalToken: string;
let seq = 0;

const localPath = (url: string) => join(dir, decodeURIComponent(url.replace(/^\/uploads\//, "")));
const exists = (url: string | null | undefined) => Boolean(url) && existsSync(localPath(url as string));
const put = (key: string, body = PNG) => putObject({ key, body, contentType: "image/png" });
const filesUnder = (sub: string): string[] => {
  const root = join(dir, sub);
  if (!existsSync(root)) return [];
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => join(d.parentPath, d.name));
};

const patchShop = (json: unknown) => call(shopRoute.PATCH, { method: "PATCH", url: "/api/shop", token, json });
const patchApp = (json: unknown) =>
  call(appSettingsRoute.PATCH, { method: "PATCH", url: "/api/app-settings", token: globalToken, json });
const brandLogo = async () => (await basePrisma().brand.findUniqueOrThrow({ where: { id: brandId } })).logo;

type VariantInput = { id?: string; sku?: string; stock?: number; imageUrl?: string };
type ImageInput = [index: number, body: Buffer, type: string, name?: string];

const productForm = (opts: {
  product?: Record<string, string>;
  variants: VariantInput[];
  images?: ImageInput[];
  deleted?: string[];
}) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(opts.product ?? {})) fd.append(`product.${k}`, v);
  opts.variants.forEach((v, i) => {
    if (v.id) fd.append(`productVariants[${i}].id`, v.id);
    fd.append(`productVariants[${i}].sku`, v.sku ?? `SKU-${++seq}`);
    fd.append(`productVariants[${i}].stock`, String(v.stock ?? 10));
    fd.append(`productVariants[${i}].size`, "M");
    fd.append(`productVariants[${i}].color`, "Hitam");
    if (v.imageUrl !== undefined) fd.append(`productVariants[${i}].imageUrl`, v.imageUrl);
  });
  (opts.deleted ?? []).forEach((id, i) => fd.append(`deletedVariantIds[${i}]`, id));
  for (const [index, body, type, name] of opts.images ?? []) {
    fd.append(`variantImages[${index}]`, new Blob([new Uint8Array(body)], { type }), name ?? "gambar.bin");
  }
  return fd;
};

const newProductFields = () => ({
  name: `Produk Gambar ${++seq}`,
  description: "Produk uji gambar",
  type: "BARANG_STOK_SENDIRI",
  isPublish: "true",
  weight: "100",
  categoryId,
});

const createProduct = (variants: VariantInput[], images: ImageInput[] = [], product = newProductFields()) =>
  call(productsRoute.POST, { url: "/api/products", token, form: productForm({ product, variants, images }) });

const updateProduct = (productId: string, variants: VariantInput[], images: ImageInput[] = [], deleted: string[] = []) =>
  call(productIdRoute.PUT, {
    method: "PUT",
    url: `/api/products/${productId}`,
    token,
    params: { id: productId },
    form: productForm({ variants, images, deleted }),
  });

const deleteProduct = (productId: string, json?: unknown) =>
  call(productIdRoute.DELETE, { method: "DELETE", url: `/api/products/${productId}`, token, params: { id: productId }, json });

const variantsOf = (productId: string) =>
  basePrisma().productVariant.findMany({ where: { productId }, orderBy: { sku: "asc" } });

/** Buat produk dengan gambar untuk setiap varian; kembalikan id produk + varian (urut sku). */
async function productWithImages(count = 2) {
  const skus = Array.from({ length: count }, (_, i) => `IMG-${++seq}-${i}`);
  const res = await createProduct(
    skus.map((sku) => ({ sku })),
    skus.map((_, i): ImageInput => [i, PNG, "image/png"]),
  );
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const productId = res.body.responseObject.id as string;
  const variants = await variantsOf(productId);
  for (const v of variants) assert.ok(exists(v.imageUrl), `file ${v.imageUrl}`);
  return { productId, variants };
}

describe("pembersihan file storage", () => {
  before(async () => {
    dir = mkdtempSync(join(tmpdir(), "albana-cleanup-"));
    // Prisma memuat ulang .env saat dibuat: pastikan tidak ada kredensial S3 sungguhan dan driver tetap local.
    for (const key of Object.keys(process.env)) if (key.startsWith("S3_")) delete process.env[key];
    process.env.STORAGE_DRIVER = "local";
    process.env.STORAGE_LOCAL_DIR = dir;
    await migrateTestDb();
    const { runSeed } = await import("../../prisma/seeders/main");
    await runSeed();
    const db = basePrisma();
    const brand = await db.brand.findUniqueOrThrow({ where: { slug: "albana-clodi" } });
    brandId = brand.id;
    folder = brandFolder(brand);
    const other = await db.brand.create({ data: { name: "Brand Lain", slug: "brand-lain-cleanup" } });
    otherBrandId = other.id;
    otherFolder = brandFolder(other);
    categoryId = (await db.category.create({ data: { brandId, name: "Kategori Gambar" } })).id;
    const superId = (await db.user.findUniqueOrThrow({ where: { email: "superadmin@albana.com" } })).id;
    token = tokenFor(superId, brandId);
    globalToken = tokenFor(superId, null);
  });
  after(async () => {
    for (const key of Object.keys(process.env)) if (key.startsWith("S3_")) delete process.env[key];
    rmSync(dir, { recursive: true, force: true });
    delete process.env.STORAGE_LOCAL_DIR;
    process.env.STORAGE_DRIVER = "local";
    await basePrisma().$disconnect();
  });

  describe("deleteObjects", () => {
    it("hapus paralel, abaikan null/duplikat/URL asing/di luar prefix, tidak pernah melempar", async () => {
      const a = await put("test/del-a.png");
      const b = await put("test/del-b.png");
      const keep = await put("lain/keep.png");
      await deleteObjects([a, a, null, undefined, "", FOREIGN, "/uploads/../x.png", b, keep], { prefix: "test/" });
      assert.equal(exists(a), false);
      assert.equal(exists(b), false);
      assert.equal(exists(keep), true);
      // Error driver (s3 tanpa konfigurasi) dicatat, tidak dilempar.
      process.env.STORAGE_DRIVER = "s3";
      const log = console.error;
      console.error = () => undefined;
      try {
        await deleteObjects(["/uploads/test/apa.png"]);
      } finally {
        console.error = log;
        process.env.STORAGE_DRIVER = "local";
      }
    });
  });

  describe("logo brand (PATCH /api/shop)", () => {
    it("ganti logo → file lama hilang, file baru ada; kirim ulang URL sama → tetap", async () => {
      const first = await put(`${folder}/logo-100.png`);
      const second = await put(`${folder}/logo-200.png`);
      assert.equal((await patchShop({ logo: first })).status, 200);
      assert.equal((await patchShop({ logo: first })).status, 200);
      assert.ok(exists(first));
      assert.equal((await patchShop({ logo: second })).status, 200);
      assert.equal(await brandLogo(), second);
      assert.equal(exists(first), false);
      assert.ok(exists(second));
      // Field lain tanpa logo → logo & file tidak berubah.
      assert.equal((await patchShop({ owner: "Pemilik" })).status, 200);
      assert.ok(exists(second));
    });

    it("kosongkan logo (\"\" / null) → file hilang", async () => {
      const a = await put(`${folder}/logo-300.png`);
      await patchShop({ logo: a });
      assert.equal((await patchShop({ logo: "" })).status, 200);
      assert.equal(await brandLogo(), null);
      assert.equal(exists(a), false);
      const b = await put(`${folder}/logo-301.png`);
      await patchShop({ logo: b });
      assert.equal((await patchShop({ logo: null })).status, 200);
      assert.equal(exists(b), false);
    });

    it("logo URL asing (ImageKit) → tidak error, tidak ada yang dihapus", async () => {
      const keep = await put(`${folder}/logo-400.png`);
      assert.equal((await patchShop({ logo: FOREIGN })).status, 200);
      const res = await patchShop({ logo: keep });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.ok(exists(keep));
      await patchShop({ logo: "" });
    });

    it("logo yang menunjuk file brand lain / logo global → tidak pernah dihapus", async () => {
      const foreignBrand = await put(`${otherFolder}/logo-500.png`);
      const appLogo = await put("app/logo-500.png");
      await patchShop({ logo: foreignBrand });
      await patchShop({ logo: appLogo });
      await patchShop({ logo: "" });
      assert.ok(exists(foreignBrand));
      assert.ok(exists(appLogo));
    });

    it("file yang masih dipakai brand lain / pengaturan global → tidak dihapus", async () => {
      const shared = await put(`${folder}/logo-600.png`);
      await patchShop({ logo: shared });
      await basePrisma().brand.update({ where: { id: otherBrandId }, data: { logo: shared } });
      await patchShop({ logo: "" });
      assert.ok(exists(shared));
      await basePrisma().brand.update({ where: { id: otherBrandId }, data: { logo: null } });
    });
  });

  describe("logo global (PATCH /api/app-settings)", () => {
    it("ganti → file lama hilang; kosongkan → hilang; URL asing / file brand → tidak dihapus", async () => {
      const first = await put("app/logo-700.png");
      const second = await put("app/logo-701.png");
      assert.equal((await patchApp({ logo: first })).status, 200);
      assert.equal((await patchApp({ logo: second })).status, 200);
      assert.equal(exists(first), false);
      assert.ok(exists(second));
      assert.equal((await patchApp({ appName: "Albana" })).status, 200);
      assert.ok(exists(second));
      assert.equal((await patchApp({ logo: "" })).status, 200);
      assert.equal(exists(second), false);

      assert.equal((await patchApp({ logo: FOREIGN })).status, 200);
      const brandFile = await put(`${folder}/logo-702.png`);
      assert.equal((await patchApp({ logo: brandFile })).status, 200);
      assert.equal((await patchApp({ logo: null })).status, 200);
      assert.ok(exists(brandFile));
    });
  });

  describe("gambar varian produk", () => {
    it("create dengan gambar → file ada di brands/<folder>/products/<productId>/<variantId>-<ts>.<ext>", async () => {
      const res = await createProduct(
        [{ sku: "CRT-A" }, { sku: "CRT-B" }, { sku: "CRT-C" }],
        [
          [0, PNG, "image/png", "a.png"],
          [2, WEBP, "image/webp", "c.webp"],
        ],
      );
      assert.equal(res.status, 201, JSON.stringify(res.body));
      const productId = res.body.responseObject.id as string;
      const [a, b, c] = await variantsOf(productId);
      assert.match(a.imageUrl ?? "", new RegExp(`^/uploads/${folder}/products/${productId}/${a.id}-\\d+\\.png$`));
      assert.match(c.imageUrl ?? "", new RegExp(`^/uploads/${folder}/products/${productId}/${c.id}-\\d+\\.webp$`));
      assert.equal(b.imageUrl, null);
      assert.ok(exists(a.imageUrl));
      assert.ok(exists(c.imageUrl));
    });

    it("update varian dengan gambar baru → file lama hilang; tanpa file / URL lama dikirim → tidak berubah", async () => {
      const { productId, variants } = await productWithImages(2);
      const [a, b] = variants;
      const res = await updateProduct(
        productId,
        [
          { id: a.id, sku: a.sku as string },
          { id: b.id, sku: b.sku as string, imageUrl: b.imageUrl as string },
        ],
        [[0, JPEG, "image/jpeg"]],
      );
      assert.equal(res.status, 200, JSON.stringify(res.body));
      const [a2, b2] = await variantsOf(productId);
      assert.match(a2.imageUrl ?? "", new RegExp(`^/uploads/${folder}/products/${productId}/${a.id}-\\d+\\.jpg$`));
      assert.ok(exists(a2.imageUrl));
      assert.equal(exists(a.imageUrl), false);
      assert.equal(b2.imageUrl, b.imageUrl);
      assert.ok(exists(b.imageUrl));
    });

    it("imageUrl \"\" → gambar varian dikosongkan dan filenya hilang", async () => {
      const { productId, variants } = await productWithImages(1);
      const [a] = variants;
      const res = await updateProduct(productId, [{ id: a.id, sku: a.sku as string, imageUrl: "" }]);
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.equal((await variantsOf(productId))[0].imageUrl, null);
      assert.equal(exists(a.imageUrl), false);
    });

    it("varian baru pada update bisa bergambar; varian di deletedVariantIds dihapus beserta gambarnya", async () => {
      const { productId, variants } = await productWithImages(2);
      const [a, b] = variants;
      const added = await updateProduct(
        productId,
        [{ id: a.id, sku: a.sku as string }, { sku: "ZZ-BARU" }],
        [[1, PNG, "image/png"]],
      );
      assert.equal(added.status, 200, JSON.stringify(added.body));
      const fresh = (await variantsOf(productId)).find((v) => v.sku === "ZZ-BARU");
      assert.ok(fresh);
      assert.match(fresh.imageUrl ?? "", new RegExp(`^/uploads/${folder}/products/${productId}/${fresh.id}-\\d+\\.png$`));
      assert.ok(exists(fresh.imageUrl));

      const res = await updateProduct(productId, [{ id: a.id, sku: a.sku as string }], [], [b.id, fresh.id]);
      assert.equal(res.status, 200, JSON.stringify(res.body));
      const left = await variantsOf(productId);
      assert.deepEqual(left.map((v) => v.id), [a.id]);
      assert.equal(exists(b.imageUrl), false);
      assert.equal(exists(fresh.imageUrl), false);
      assert.ok(exists(a.imageUrl));
    });

    it("deletedVariantIds: varian produk lain → 404; dipakai pesanan → 400; tanpa izin turun stok → 403", async () => {
      const one = await productWithImages(1);
      const two = await productWithImages(1);
      const foreign = await updateProduct(one.productId, [], [], [two.variants[0].id]);
      assert.equal(foreign.status, 404, JSON.stringify(foreign.body));
      assert.ok(exists(two.variants[0].imageUrl));

      const order = await basePrisma().order.create({ data: { brandId } });
      await basePrisma().orderProduct.create({
        data: { orderId: order.id, productId: two.productId, productVariantId: two.variants[0].id, productQty: 1 },
      });
      const used = await updateProduct(two.productId, [], [], [two.variants[0].id]);
      assert.equal(used.status, 400, JSON.stringify(used.body));
      assert.equal((await variantsOf(two.productId)).length, 1);
      assert.ok(exists(two.variants[0].imageUrl));

      const role = await basePrisma().role.create({
        data: {
          brandId,
          name: "Tanpa Turun Stok",
          rolePermissions: { create: [{ permission: { connect: { code: "product.update" } } }] },
        },
      });
      const user = await basePrisma().user.create({
        data: { email: "no-decrease@cleanup.test", userBrandRoles: { create: { brandId, roleId: role.id } } },
      });
      const res = await call(productIdRoute.PUT, {
        method: "PUT",
        url: `/api/products/${one.productId}`,
        token: tokenFor(user.id, brandId),
        params: { id: one.productId },
        form: productForm({ variants: [], deleted: [one.variants[0].id] }),
      });
      assert.equal(res.status, 403, JSON.stringify(res.body));
      assert.ok(exists(one.variants[0].imageUrl));
    });

    it("delete produk → semua file gambar variannya hilang", async () => {
      const { productId, variants } = await productWithImages(2);
      const res = await deleteProduct(productId);
      assert.equal(res.status, 200, JSON.stringify(res.body));
      for (const v of variants) assert.equal(exists(v.imageUrl), false);
    });

    it("hapus massal (productIds) → semua file gambar produk-produk itu hilang", async () => {
      const p1 = await productWithImages(1);
      const p2 = await productWithImages(2);
      const res = await deleteProduct(p1.productId, { productIds: [p1.productId, p2.productId] });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      for (const v of [...p1.variants, ...p2.variants]) assert.equal(exists(v.imageUrl), false);
    });

    it("transaksi create gagal → file yang sudah terupload dibersihkan", async () => {
      const before = filesUnder(`${folder}/products`).length;
      // Stok di luar rentang INT4 lolos schema (coerce number) tetapi gagal di database, di dalam transaksi.
      const res = await createProduct(
        [{ sku: "GAGAL-A", stock: 3_000_000_000 }],
        [[0, PNG, "image/png"]],
      );
      assert.equal(res.status, 500, JSON.stringify(res.body));
      assert.equal(filesUnder(`${folder}/products`).length, before);
    });

    it("transaksi update gagal → gambar baru dibersihkan, gambar lama tetap", async () => {
      const { productId, variants } = await productWithImages(1);
      const before = filesUnder(`${folder}/products/${productId}`).length;
      const res = await updateProduct(
        productId,
        [{ id: variants[0].id, sku: variants[0].sku as string, stock: 3_000_000_000 }],
        [[0, JPEG, "image/jpeg"]],
      );
      assert.equal(res.status, 500, JSON.stringify(res.body));
      assert.equal((await variantsOf(productId))[0].imageUrl, variants[0].imageUrl);
      assert.ok(exists(variants[0].imageUrl));
      assert.equal(filesUnder(`${folder}/products/${productId}`).length, before);
    });

    it("lebih dari 20 gambar per request → 400; tepat 20 → 201", async () => {
      const many = (n: number) => Array.from({ length: n }, (_, i): VariantInput => ({ sku: `MANY-${++seq}-${i}` }));
      const imgs = (n: number) => Array.from({ length: n }, (_, i): ImageInput => [i, PNG, "image/png"]);
      const before = filesUnder(`${folder}/products`).length;
      assert.equal((await createProduct(many(21), imgs(21))).status, 400);
      assert.equal(filesUnder(`${folder}/products`).length, before);
      const ok = await createProduct(many(20), imgs(20));
      assert.equal(ok.status, 201, JSON.stringify(ok.body));
      assert.equal(filesUnder(`${folder}/products`).length, before + 20);
    });

    it("file bukan gambar / isi tidak cocok / > 2 MB / index tanpa varian → 400, tidak ada file tersisa", async () => {
      const before = filesUnder(`${folder}/products`).length;
      const big = Buffer.concat([PNG, Buffer.alloc(MAX_BYTES - PNG.length + 1)]);
      const cases: ImageInput[][] = [
        [[0, Buffer.from("halo"), "text/plain"]],
        [[0, Buffer.from("bukan png"), "image/png"]],
        [[0, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), "image/svg+xml"]],
        [[0, PNG, "image/png"], [1, big, "image/png"]],
        [[5, PNG, "image/png"]],
      ];
      for (const images of cases) {
        const res = await createProduct([{ sku: `INV-${++seq}` }, { sku: `INV-${++seq}` }], images);
        assert.equal(res.status, 400, JSON.stringify(res.body));
      }
      const { productId, variants } = await productWithImages(1);
      const after1 = filesUnder(`${folder}/products`).length;
      const res = await updateProduct(productId, [{ id: variants[0].id, sku: variants[0].sku as string }], [
        [0, Buffer.from("halo"), "text/plain"],
      ]);
      assert.equal(res.status, 400, JSON.stringify(res.body));
      assert.equal((await variantsOf(productId))[0].imageUrl, variants[0].imageUrl);
      assert.equal(filesUnder(`${folder}/products`).length, after1);
      assert.equal(after1, before + 1);
    });
  });
});
