// Storage (driver local) + POST /api/uploads/logo: izin shop.manage (logo brand) atau platform admin di mode Global
// (logo aplikasi), hanya png/jpeg/webp (SVG ditolak), maks 2 MB (body > batas / tanpa Content-Length → 413); file
// disajikan lewat GET /uploads/<key> dengan header aman.
import "../helpers/testEnv";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import * as uploadsFileRoute from "../../app/uploads/[...key]/route";
import * as uploadLogoRoute from "../../app/api/uploads/logo/route";
import { basePrisma } from "../../server/config/prisma";
import { deleteObject, publicUrlFor, putObject } from "../../server/lib/storage";
import { brandFolder } from "../../server/modules/upload/service";
import { migrateTestDb } from "../helpers/db";
import { NextRequest } from "next/server";
import { call, loginAs, tokenFor } from "../helpers/http";

const ADMIN = { email: "admin1@albana.com", password: "admin-albana-clodi-123" };
const MAX_BYTES = 2 * 1024 * 1024;

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 2)]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0, 0, 0, 0]), Buffer.from("WEBPVP8 "), Buffer.alloc(32, 3)]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>');
const SVG_BYPASS = [
  Buffer.from('<svg xmlns:x="http://www.w3.org/2000/svg"><x:script>alert(1)</x:script></svg>'),
  Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><a href="jav&#x61;script:alert(1)"><text>x</text></a></svg>'),
];

let dir: string;
let brandId: string;
let brandFolderKey: string;
let superId: string;
let brandAdminToken: string;
let legacyAdminToken: string;

const form = (body: Buffer, type: string, name = "logo.bin", field = "file") => {
  const fd = new FormData();
  fd.append(field, new Blob([new Uint8Array(body)], { type }), name);
  return fd;
};
const upload = (token: string | undefined, fd: FormData) => call(uploadLogoRoute.POST, { url: "/api/uploads/logo", token, form: fd });
const localPath = (url: string) => join(dir, url.replace(/^\/uploads\//, ""));

describe("storage local & upload logo", () => {
  before(async () => {
    dir = mkdtempSync(join(tmpdir(), "albana-uploads-"));
    process.env.STORAGE_DRIVER = "local";
    process.env.STORAGE_LOCAL_DIR = dir;
    await migrateTestDb();
    const { runSeed } = await import("../../prisma/seeders/main");
    await runSeed();
    const db = basePrisma();
    brandId = (await db.brand.findUniqueOrThrow({ where: { slug: "albana-clodi" } })).id;
    superId = (await db.user.findUniqueOrThrow({ where: { email: "superadmin@albana.com" } })).id;
    const role = await db.role.findUniqueOrThrow({ where: { brandId_name: { brandId, name: "Brand Admin" } } });
    const user = await db.user.create({
      data: { email: "brand-admin@upload.test", userBrandRoles: { create: { brandId, roleId: role.id } } },
    });
    brandAdminToken = tokenFor(user.id, brandId);
    legacyAdminToken = await loginAs(ADMIN.email, ADMIN.password);
  });
  after(async () => {
    rmSync(dir, { recursive: true, force: true });
    delete process.env.STORAGE_LOCAL_DIR;
    delete process.env.STORAGE_DRIVER;
    await basePrisma().$disconnect();
  });

  it("putObject local menulis file dan mengembalikan /uploads/<key>; deleteObject menghapusnya", async () => {
    const url = await putObject({ key: "test/a-1.png", body: PNG, contentType: "image/png" });
    assert.equal(url, "/uploads/test/a-1.png");
    assert.deepEqual(readFileSync(join(dir, "test/a-1.png")), PNG);
    await deleteObject(url);
    assert.equal(existsSync(join(dir, "test/a-1.png")), false);
    await deleteObject(url); // tidak ada → diam
    await deleteObject("https://cdn.lain.test/x.png"); // bukan milik driver → diabaikan
  });

  it("putObject menolak key tidak aman", async () => {
    for (const key of ["../luar.png", "/abs.png", "a/../../b.png", "a//b.png", "a\\b.png", "", "a b.png"]) {
      await assert.rejects(putObject({ key, body: PNG, contentType: "image/png" }), /key/i, key);
    }
  });

  it("driver s3 tanpa konfigurasi → error jelas", async () => {
    // Prisma Client memuat ulang .env saat dibuat, jadi kredensial S3 asli bisa muncul lagi: buang di sini agar test
    // ini tidak pernah menulis ke bucket sungguhan.
    const saved = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.startsWith("S3_")));
    for (const key of Object.keys(saved)) delete process.env[key];
    process.env.STORAGE_DRIVER = "s3";
    try {
      await assert.rejects(putObject({ key: "x.png", body: PNG, contentType: "image/png" }), /S3_BUCKET/);
    } finally {
      process.env.STORAGE_DRIVER = "local";
      Object.assign(process.env, saved);
    }
  });

  it("default direktori local di luar public/ (storage/uploads)", async () => {
    delete process.env.STORAGE_LOCAL_DIR;
    try {
      const url = await putObject({ key: "test/default-dir.png", body: PNG, contentType: "image/png" });
      assert.equal(url, "/uploads/test/default-dir.png");
      assert.ok(existsSync(join(process.cwd(), "storage", "uploads", "test", "default-dir.png")));
      assert.equal(existsSync(join(process.cwd(), "public", "uploads", "test", "default-dir.png")), false);
      await deleteObject(url);
      assert.equal(existsSync(join(process.cwd(), "storage", "uploads", "test", "default-dir.png")), false);
    } finally {
      process.env.STORAGE_LOCAL_DIR = dir;
    }
  });

  it("tanpa token 401; tanpa shop.manage 403; tanpa brand & bukan platform admin 403", async () => {
    assert.equal((await upload(undefined, form(PNG, "image/png"))).status, 401);
    const denied = await upload(legacyAdminToken, form(PNG, "image/png"));
    assert.equal(denied.status, 403);
    assert.equal(denied.body.message, "Forbidden - tidak memiliki izin shop.manage");
    const adminId = (await basePrisma().user.findUniqueOrThrow({ where: { email: ADMIN.email } })).id;
    const noBrand = await upload(tokenFor(adminId, null), form(PNG, "image/png"));
    assert.equal(noBrand.status, 403);
    assert.equal(noBrand.body.message, "Brand aktif belum dipilih");
    // Platform admin dengan token brand basi (brand nonaktif) tidak jatuh ke prefix global app/.
    const stale = await basePrisma().brand.create({ data: { name: "Basi", slug: "brand-basi-upload", isActive: false } });
    const res = await upload(tokenFor(superId, stale.id), form(PNG, "image/png"));
    assert.equal(res.status, 403);
    assert.equal(res.body.message, "Brand aktif belum dipilih");
  });

  it("tipe salah / isi tidak cocok / SVG (termasuk payload bypass) / tanpa file → 400", async () => {
    const cases: [Buffer, string, string?][] = [
      [SVG, "image/svg+xml"],
      ...SVG_BYPASS.map((b): [Buffer, string] => [b, "image/svg+xml"]),
      [Buffer.from("halo"), "text/plain"],
      [Buffer.from("GIF89a...."), "image/gif"],
      [Buffer.from("bukan png"), "image/png"],
      [PNG, "image/jpeg"],
      [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), "image/svg+xml"],
      [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'), "image/svg+xml"],
      [Buffer.from("<html><body>x</body></html>"), "image/svg+xml"],
    ];
    for (const [body, type] of cases) {
      const res = await upload(brandAdminToken, form(body, type));
      assert.equal(res.status, 400, `${type}: ${JSON.stringify(res.body)}`);
    }
    assert.equal((await upload(brandAdminToken, form(PNG, "image/png", "logo.png", "gambar"))).status, 400);
  });

  it("body > batas → 413; tanpa Content-Length → 413; body melebihi Content-Length yang diklaim → 413", async () => {
    const huge = Buffer.concat([PNG, Buffer.alloc(MAX_BYTES + 100 * 1024)]);
    const res = await upload(brandAdminToken, form(huge, "image/png"));
    assert.equal(res.status, 413);
    const raw = (headers: Record<string, string>, body: BodyInit) =>
      uploadLogoRoute.POST(
        new NextRequest(new URL("/api/uploads/logo", "http://localhost:3000"), {
          method: "POST",
          headers: { authorization: `Bearer ${brandAdminToken}`, ...headers },
          body,
          duplex: "half",
        } as unknown as ConstructorParameters<typeof NextRequest>[1]),
        { params: Promise.resolve({}) },
      );
    const encoded = new Response(form(PNG, "image/png"));
    const type = encoded.headers.get("content-type") as string;
    const bytes = new Uint8Array(await encoded.arrayBuffer());
    const stream = () => new ReadableStream({ start: (c) => { c.enqueue(bytes); c.close(); } });
    assert.equal((await raw({ "content-type": type }, stream())).status, 413);
    const bigBytes = new Uint8Array(await new Response(form(huge, "image/png")).arrayBuffer());
    const lying = new ReadableStream({ start: (c) => { c.enqueue(bigBytes); c.close(); } });
    const lied = await raw({ "content-type": type, "content-length": "1000" }, lying);
    assert.equal(lied.status, 413);
  });

  it("lebih dari 2 MB → 400; tepat 2 MB → 201", async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(MAX_BYTES - PNG.length + 1)]);
    const res = await upload(brandAdminToken, form(big, "image/png"));
    assert.equal(res.status, 400);
    assert.match(res.body.message, /2 MB/);
    const exact = Buffer.concat([PNG, Buffer.alloc(MAX_BYTES - PNG.length)]);
    assert.equal((await upload(brandAdminToken, form(exact, "image/png"))).status, 201);
  });

  it("logo brand (shop.manage): URL /uploads/brands/<slug>-<id6>/logo-<ts>.<ext>, file tertulis", async () => {
    if (!brandFolderKey) {
      const brand = await basePrisma().brand.findUniqueOrThrow({ where: { id: brandId }, select: { id: true, slug: true } });
      brandFolderKey = brandFolder(brand);
    }
    for (const [body, type, ext] of [
      [PNG, "image/png", "png"],
      [JPEG, "image/jpeg", "jpg"],
      [WEBP, "image/webp", "webp"],
    ] as const) {
      const res = await upload(brandAdminToken, form(body, type));
      assert.equal(res.status, 201, JSON.stringify(res.body));
      const { url } = res.body.responseObject;
      assert.match(url, new RegExp(`^/uploads/${brandFolderKey}/logo-\\d+\\.${ext}$`));
      assert.deepEqual(readFileSync(localPath(url)), body);
    }
  });

  it("platform admin: mode Global → logo aplikasi app/logo-<ts>; di brand → logo brand", async () => {
    const global = await upload(tokenFor(superId, null), form(PNG, "image/png"));
    assert.equal(global.status, 201, JSON.stringify(global.body));
    assert.match(global.body.responseObject.url, /^\/uploads\/app\/logo-\d+\.png$/);
    assert.ok(existsSync(localPath(global.body.responseObject.url)));
    const inBrand = await upload(tokenFor(superId, brandId), form(PNG, "image/png"));
    assert.equal(inBrand.status, 201);
    const brand = await basePrisma().brand.findUniqueOrThrow({ where: { id: brandId }, select: { id: true, slug: true } });
    assert.match(inBrand.body.responseObject.url, new RegExp(`^/uploads/${brandFolder(brand)}/logo-\\d+\\.png$`));
  });

  it("GET /uploads/<key> menyajikan file local dengan content-type & header aman; key tidak aman/tidak ada/svg → 404", async () => {
    const res = await upload(tokenFor(superId, null), form(PNG, "image/png"));
    const key = (res.body.responseObject.url as string).replace(/^\/uploads\//, "").split("/");
    const get = (parts: string[]) =>
      uploadsFileRoute.GET(new NextRequest(new URL(`/uploads/${parts.join("/")}`, "http://localhost:3000")), {
        params: Promise.resolve({ key: parts }),
      });
    const file = await get(key);
    assert.equal(file.status, 200);
    assert.equal(file.headers.get("content-type"), "image/png");
    assert.equal(file.headers.get("x-content-type-options"), "nosniff");
    assert.match(file.headers.get("content-security-policy") ?? "", /default-src 'none'/);
    assert.deepEqual(Buffer.from(await file.arrayBuffer()), PNG);
    await putObject({ key: "app/lama.svg", body: SVG, contentType: "image/svg+xml" });
    assert.equal((await get(["app", "lama.svg"])).status, 404);
    assert.equal((await get(["..", "..", "etc", "passwd"])).status, 404);
    assert.equal((await get(["app", "tidak-ada.png"])).status, 404);
    // Hanya folder logo (brands/, app/) yang disajikan, walau file-nya ada.
    await putObject({ key: "lain/rahasia.png", body: PNG, contentType: "image/png" });
    assert.equal((await get(["lain", "rahasia.png"])).status, 404);
  });

  it("brandFolder: brands/<slug>-<6 karakter id>, slug disaring agar aman", () => {
    assert.equal(brandFolder({ id: "19142ef8-aaaa-bbbb-cccc-dddddddddddd", slug: "albana-clodi" }), "brands/albana-clodi-19142e");
    assert.equal(brandFolder({ id: "abcdef12-0000-0000-0000-000000000000", slug: "Toko ../Contoh" }), "brands/toko-contoh-abcdef");
    assert.equal(brandFolder({ id: "abcdef12-0000-0000-0000-000000000000", slug: "---" }), "brands/brand-abcdef");
  });

  it("publicUrlFor: S3_PUBLIC_URL kosong → /uploads/<key> (disajikan aplikasi); diisi → base URL publik", () => {
    assert.equal(publicUrlFor(null, "brands/x-123456/logo-1.png"), "/uploads/brands/x-123456/logo-1.png");
    assert.equal(publicUrlFor("https://assets.contoh.com", "app/logo-1.png"), "https://assets.contoh.com/app/logo-1.png");
  });
});
