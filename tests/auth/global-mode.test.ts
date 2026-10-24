// Mode Global Superadmin + branding: login platform admin tanpa brand, switch-brand ke Global, `current.mode` &
// `current.branding` (fallback per field ke app_settings), endpoint app-settings (publik & platform admin), dan field
// warna/logo di /api/shop.
import "../helpers/testEnv";
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import jwt from "jsonwebtoken";
import * as appSettingsPublicRoute from "../../app/api/app-settings/public/route";
import * as appSettingsRoute from "../../app/api/app-settings/route";
import * as currentRoute from "../../app/api/auth/current/route";
import * as loginRoute from "../../app/api/auth/login/route";
import * as switchBrandRoute from "../../app/api/auth/switch-brand/route";
import * as shopRoute from "../../app/api/shop/route";
import { basePrisma } from "../../server/config/prisma";
import { DEFAULT_APP_SETTINGS } from "../../server/modules/app-settings/defaults";
import { migrateTestDb } from "../helpers/db";
import { call, loginAs, tokenFor } from "../helpers/http";

const SUPERADMIN = { email: "superadmin@albana.com", password: "superadmin-albana-clodi-250425" };
const ADMIN = { email: "admin1@albana.com", password: "admin-albana-clodi-123" };
const decode = (token: string) => jwt.decode(token) as { id: string; activeBrandId?: string | null };

const DEFAULT_BRANDING = {
  appName: DEFAULT_APP_SETTINGS.appName,
  logo: null,
  primaryLight: DEFAULT_APP_SETTINGS.primaryLight,
  secondaryLight: DEFAULT_APP_SETTINGS.secondaryLight,
  primaryDark: DEFAULT_APP_SETTINGS.primaryDark,
  secondaryDark: DEFAULT_APP_SETTINGS.secondaryDark,
};

let brandId: string;
let superId: string;
let adminToken: string;

const current = async (token: string) => {
  const res = await call(currentRoute.GET, { url: "/api/auth/current", token });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.responseObject;
};
const switchBrand = (token: string, json: unknown) => call(switchBrandRoute.POST, { url: "/api/auth/switch-brand", token, json });
const patchSettings = (token: string, json: unknown) =>
  call(appSettingsRoute.PATCH, { method: "PATCH", url: "/api/app-settings", token, json });
const patchShop = (token: string, json: unknown) => call(shopRoute.PATCH, { method: "PATCH", url: "/api/shop", token, json });
const resetSettings = () =>
  basePrisma().appSetting.update({
    where: { id: 1 },
    data: { ...DEFAULT_BRANDING },
  });
const resetBrand = () =>
  basePrisma().brand.update({
    where: { id: brandId },
    data: { logo: null, primaryLight: null, secondaryLight: null, primaryDark: null, secondaryDark: null },
  });

describe("mode Global superadmin & branding", () => {
  before(async () => {
    await migrateTestDb();
    const { runSeed } = await import("../../prisma/seeders/main");
    await runSeed();
    brandId = (await basePrisma().brand.findUniqueOrThrow({ where: { slug: "albana-clodi" } })).id;
    superId = (await basePrisma().user.findUniqueOrThrow({ where: { email: SUPERADMIN.email } })).id;
    adminToken = await loginAs(ADMIN.email, ADMIN.password);
  });
  beforeEach(async () => {
    await resetSettings();
    await resetBrand();
  });
  after(async () => {
    await basePrisma().$disconnect();
  });

  it("login platform admin → token tanpa brand walau hanya ada 1 brand; user biasa tetap otomatis", async () => {
    const res = await call(loginRoute.POST, { url: "/api/auth/login", json: SUPERADMIN });
    assert.equal(res.status, 200);
    assert.equal(res.body.responseObject.brands.length, 1);
    assert.equal(decode(res.body.responseObject.token).activeBrandId, null);
    assert.equal(decode(adminToken).activeBrandId, brandId);
  });

  it("current di mode global: mode global, tanpa brand/permission, branding = app_settings", async () => {
    const me = await current(await loginAs(SUPERADMIN.email, SUPERADMIN.password));
    assert.equal(me.mode, "global");
    assert.equal(me.activeBrand, null);
    assert.equal(me.role, null);
    assert.deepEqual(me.permissions, []);
    assert.equal(me.isPlatformAdmin, true);
    assert.deepEqual(me.branding, DEFAULT_BRANDING);
  });

  it("current di mode brand: branding brand per field, sisanya fallback ke app_settings", async () => {
    await basePrisma().appSetting.update({ where: { id: 1 }, data: { appName: "Gudang Pusat", logo: "/uploads/app/logo-1.png" } });
    await basePrisma().brand.update({ where: { id: brandId }, data: { primaryLight: "#112233", secondaryDark: "#445566" } });
    const me = await current(adminToken);
    assert.equal(me.mode, "brand");
    assert.deepEqual(me.branding, {
      ...DEFAULT_BRANDING,
      appName: "Gudang Pusat",
      logo: "/uploads/app/logo-1.png",
      primaryLight: "#112233",
      secondaryDark: "#445566",
    });
    await basePrisma().brand.update({ where: { id: brandId }, data: { logo: "https://cdn.test/brand.png" } });
    assert.equal((await current(adminToken)).branding.logo, "https://cdn.test/brand.png");
  });

  it("switch-brand { brandId: null }: platform admin → token global; user biasa → 403; body tidak valid → 400", async () => {
    const inBrand = await switchBrand(tokenFor(superId, null), { brandId });
    assert.equal(inBrand.status, 200);
    const token = inBrand.body.responseObject.token as string;
    assert.equal(decode(token).activeBrandId, brandId);
    assert.equal((await current(token)).mode, "brand");

    const toGlobal = await switchBrand(token, { brandId: null });
    assert.equal(toGlobal.status, 200, JSON.stringify(toGlobal.body));
    const globalToken = toGlobal.body.responseObject.token as string;
    assert.equal(decode(globalToken).activeBrandId, null);
    assert.equal((await current(globalToken)).mode, "global");

    const denied = await switchBrand(adminToken, { brandId: null });
    assert.equal(denied.status, 403);
    assert.equal(denied.body.message, "Forbidden - hanya platform admin");
    assert.equal((await switchBrand(adminToken, {})).status, 400);
    assert.equal((await switchBrand(adminToken, { brandId: "bukan-uuid" })).status, 400);
  });

  it("token mode Global platform admin di route ber-brand → 403 Brand aktif belum dipilih", async () => {
    const res = await call(shopRoute.GET, { url: "/api/shop", token: tokenFor(superId, null) });
    assert.equal(res.status, 403);
    assert.equal(res.body.message, "Brand aktif belum dipilih");
  });

  it("GET /api/app-settings/public tanpa token → nama, logo, warna", async () => {
    const res = await call(appSettingsPublicRoute.GET, { url: "/api/app-settings/public" });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.responseObject, DEFAULT_BRANDING);
  });

  it("GET/PATCH /api/app-settings: hanya platform admin (mode global cukup)", async () => {
    assert.equal((await call(appSettingsRoute.GET, { url: "/api/app-settings" })).status, 401);
    const denied = await call(appSettingsRoute.GET, { url: "/api/app-settings", token: adminToken });
    assert.equal(denied.status, 403);
    assert.equal(denied.body.message, "Forbidden - hanya platform admin");
    assert.equal((await patchSettings(adminToken, { appName: "X" })).status, 403);

    const res = await call(appSettingsRoute.GET, { url: "/api/app-settings", token: tokenFor(superId, null) });
    assert.equal(res.status, 200);
    const { updatedAt, ...rest } = res.body.responseObject;
    assert.deepEqual(rest, DEFAULT_BRANDING);
    assert.ok(!Number.isNaN(Date.parse(updatedAt)));
  });

  it("PATCH /api/app-settings: ubah sebagian, null warna = kembali ke default, null logo = hapus; field lain diabaikan", async () => {
    const token = tokenFor(superId, null);
    const res = await patchSettings(token, {
      appName: "  Gudang Pusat ",
      logo: "/uploads/app/logo-9.png",
      primaryLight: "#0a0B0c",
      secondaryDark: "#FFFFFF",
      id: 2,
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.responseObject.appName, "Gudang Pusat");
    assert.equal(res.body.responseObject.primaryLight, "#0a0B0c");
    const pub = await call(appSettingsPublicRoute.GET, { url: "/api/app-settings/public" });
    assert.deepEqual(pub.body.responseObject, {
      ...DEFAULT_BRANDING,
      appName: "Gudang Pusat",
      logo: "/uploads/app/logo-9.png",
      primaryLight: "#0a0B0c",
      secondaryDark: "#FFFFFF",
    });

    const reset = await patchSettings(token, { primaryLight: null, logo: null });
    assert.equal(reset.status, 200, JSON.stringify(reset.body));
    assert.equal(reset.body.responseObject.primaryLight, DEFAULT_APP_SETTINGS.primaryLight);
    assert.equal(reset.body.responseObject.logo, null);
    assert.equal(reset.body.responseObject.appName, "Gudang Pusat");
    assert.equal(await basePrisma().appSetting.count(), 1);
  });

  it("PATCH /api/app-settings: validasi hex, appName 1–100, URL logo", async () => {
    const token = tokenFor(superId, null);
    for (const json of [
      { primaryLight: "red" },
      { secondaryLight: "#12345" },
      { primaryDark: "#1234567" },
      { appName: "" },
      { appName: "   " },
      { appName: "x".repeat(101) },
      { appName: null },
      { logo: "javascript:alert(1)" },
      { logo: "ftp://x.test/a.png" },
      { logo: "//evil.test/x.png" },
      { logo: "/\\evil.test/x.png" },
      { logo: "/uploads\\..\\x.png" },
    ]) {
      const res = await patchSettings(token, json);
      assert.equal(res.status, 400, JSON.stringify(json));
    }
    assert.equal((await patchSettings(token, { appName: "x".repeat(100) })).status, 200);
  });

  it("/api/shop: 4 warna (hex / null) + logo URL; validasi hex; tampil di GET dan branding current", async () => {
    const token = tokenFor(superId, brandId);
    const res = await patchShop(token, {
      primaryLight: "#101010",
      secondaryLight: "#202020",
      primaryDark: "#303030",
      secondaryDark: "#404040",
      logo: "/uploads/brands/x/logo-1.webp",
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const shop = (await call(shopRoute.GET, { url: "/api/shop", token })).body.responseObject;
    assert.equal(shop.primaryLight, "#101010");
    assert.equal(shop.secondaryLight, "#202020");
    assert.equal(shop.primaryDark, "#303030");
    assert.equal(shop.secondaryDark, "#404040");
    assert.equal(shop.logo, "/uploads/brands/x/logo-1.webp");
    assert.deepEqual((await current(token)).branding, {
      appName: DEFAULT_APP_SETTINGS.appName,
      logo: "/uploads/brands/x/logo-1.webp",
      primaryLight: "#101010",
      secondaryLight: "#202020",
      primaryDark: "#303030",
      secondaryDark: "#404040",
    });

    // null = kembali ke default global; field yang tidak dikirim tidak berubah (termasuk logo).
    const back = await patchShop(token, { primaryLight: null, secondaryDark: null, name: shop.name });
    assert.equal(back.status, 200, JSON.stringify(back.body));
    const row = await basePrisma().brand.findUniqueOrThrow({ where: { id: brandId } });
    assert.equal(row.primaryLight, null);
    assert.equal(row.secondaryDark, null);
    assert.equal(row.secondaryLight, "#202020");
    assert.equal(row.logo, "/uploads/brands/x/logo-1.webp");
    assert.equal((await current(token)).branding.primaryLight, DEFAULT_APP_SETTINGS.primaryLight);

    for (const json of [
      { primaryLight: "blue" },
      { secondaryDark: "#ABC" },
      { logo: "javascript:alert(1)" },
      { logo: "//evil.test/x.png" },
      { logo: "/\\evil.test/x.png" },
    ]) {
      assert.equal((await patchShop(token, json)).status, 400, JSON.stringify(json));
    }
    assert.equal((await patchShop(token, { logo: null })).status, 200);
    assert.equal((await basePrisma().brand.findUniqueOrThrow({ where: { id: brandId } })).logo, null);
  });
});
