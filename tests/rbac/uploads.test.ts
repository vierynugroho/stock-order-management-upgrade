// Storage (driver local) + POST /api/uploads/logo: izin shop.manage (logo brand) atau platform admin di mode Global
// (logo aplikasi), hanya png/jpeg/webp/svg, maks 2 MB; file disajikan lewat GET /uploads/<key>.
import "../helpers/testEnv";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import * as uploadsFileRoute from "../../app/uploads/[...key]/route";
import * as uploadLogoRoute from "../../app/api/uploads/logo/route";
import { basePrisma } from "../../server/config/prisma";
import { deleteObject, putObject } from "../../server/lib/storage";
import { migrateTestDb } from "../helpers/db";
import { call, loginAs, tokenFor } from "../helpers/http";

const ADMIN = { email: "admin1@albana.com", password: "admin-albana-clodi-123" };
const MAX_BYTES = 2 * 1024 * 1024;

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 2)]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0, 0, 0, 0]), Buffer.from("WEBPVP8 "), Buffer.alloc(32, 3)]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>');

let dir: string;
let brandId: string;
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
    process.env.STORAGE_DRIVER = "s3";
    try {
      await assert.rejects(putObject({ key: "x.png", body: PNG, contentType: "image/png" }), /S3_BUCKET/);
    } finally {
      process.env.STORAGE_DRIVER = "local";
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
  });

  it("tipe salah / isi tidak cocok / SVG berisi script / tanpa file → 400", async () => {
    const cases: [Buffer, string, string?][] = [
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

  it("lebih dari 2 MB → 400; tepat 2 MB → 201", async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(MAX_BYTES - PNG.length + 1)]);
    const res = await upload(brandAdminToken, form(big, "image/png"));
    assert.equal(res.status, 400);
    assert.match(res.body.message, /2 MB/);
    const exact = Buffer.concat([PNG, Buffer.alloc(MAX_BYTES - PNG.length)]);
    assert.equal((await upload(brandAdminToken, form(exact, "image/png"))).status, 201);
  });

  it("logo brand (shop.manage): URL /uploads/brands/<brandId>/logo-<ts>.<ext>, file tertulis", async () => {
    for (const [body, type, ext] of [
      [PNG, "image/png", "png"],
      [JPEG, "image/jpeg", "jpg"],
      [WEBP, "image/webp", "webp"],
      [SVG, "image/svg+xml", "svg"],
    ] as const) {
      const res = await upload(brandAdminToken, form(body, type));
      assert.equal(res.status, 201, JSON.stringify(res.body));
      const { url } = res.body.responseObject;
      assert.match(url, new RegExp(`^/uploads/brands/${brandId}/logo-\\d+\\.${ext}$`));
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
    assert.match(inBrand.body.responseObject.url, new RegExp(`^/uploads/brands/${brandId}/logo-\\d+\\.png$`));
  });

  it("GET /uploads/<key> menyajikan file local dengan content-type & header aman; key tidak aman/tidak ada → 404", async () => {
    const res = await upload(tokenFor(superId, null), form(SVG, "image/svg+xml"));
    const key = (res.body.responseObject.url as string).replace(/^\/uploads\//, "").split("/");
    const { NextRequest } = await import("next/server");
    const get = (parts: string[]) =>
      uploadsFileRoute.GET(new NextRequest(new URL(`/uploads/${parts.join("/")}`, "http://localhost:3000")), {
        params: Promise.resolve({ key: parts }),
      });
    const file = await get(key);
    assert.equal(file.status, 200);
    assert.equal(file.headers.get("content-type"), "image/svg+xml");
    assert.equal(file.headers.get("x-content-type-options"), "nosniff");
    assert.match(file.headers.get("content-security-policy") ?? "", /default-src 'none'/);
    assert.deepEqual(Buffer.from(await file.arrayBuffer()), SVG);
    assert.equal((await get(["..", "..", "etc", "passwd"])).status, 404);
    assert.equal((await get(["app", "tidak-ada.png"])).status, 404);
  });
});
