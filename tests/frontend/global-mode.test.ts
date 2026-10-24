// Unit test aturan mode Global Superadmin (lib/global-mode.ts): keputusan RouteGuard, menu sidebar, tujuan login.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  GLOBAL_SETTINGS_PATH,
  isGlobalMode,
  isGlobalPage,
  navItemVisible,
  postLoginPath,
  routeGuardDecision,
} from "../../lib/global-mode";
import { PERMISSIONS } from "../../server/rbac/catalog";

const ALL = PERMISSIONS.map((p) => p.code);
const globalAdmin = { isPlatformAdmin: true, hasActiveBrand: false, permissions: [] as string[] };
const brandSuperadmin = { isPlatformAdmin: true, hasActiveBrand: true, permissions: ALL };
const brandUser = { isPlatformAdmin: false, hasActiveBrand: true, permissions: ["product.read", "order.read"] };
const noBrandUser = { isPlatformAdmin: false, hasActiveBrand: false, permissions: [] as string[] };

describe("isGlobalMode", () => {
  it("hanya platform admin tanpa brand aktif", () => {
    assert.equal(isGlobalMode(globalAdmin), true);
    assert.equal(isGlobalMode(brandSuperadmin), false);
    assert.equal(isGlobalMode(noBrandUser), false);
    assert.equal(GLOBAL_SETTINGS_PATH, "/platform/settings");
  });
});

describe("routeGuardDecision", () => {
  it("mode Global: dashboard, profil, dan halaman platform terbuka", () => {
    for (const p of ["/dashboard", "/profile", "/platform/brands", "/platform/settings"]) {
      assert.equal(isGlobalPage(p), true, p);
      assert.equal(routeGuardDecision(p, globalAdmin), "allow", p);
    }
  });

  it("mode Global: rute data brand → layar pilih brand (bukan redirect)", () => {
    for (const p of ["/orders", "/products/add", "/products/abc", "/settings", "/settings/payment-accounts", "/role-access", "/report", "/customers", "/export"]) {
      assert.equal(isGlobalPage(p), false, p);
      assert.equal(routeGuardDecision(p, globalAdmin), "needs-brand", p);
    }
    // Prefix harus utuh per segmen.
    assert.equal(routeGuardDecision("/dashboardx", globalAdmin), "needs-brand");
  });

  it("user biasa tanpa brand → /select-brand", () => {
    assert.equal(routeGuardDecision("/dashboard", noBrandUser), "select-brand");
    assert.equal(routeGuardDecision("/platform/brands", noBrandUser), "select-brand");
  });

  it("mode brand: Settings Global hanya di mode Global; Superadmin brand lain tetap", () => {
    assert.equal(routeGuardDecision(GLOBAL_SETTINGS_PATH, brandSuperadmin), "needs-global");
    assert.equal(routeGuardDecision("/platform/brands", brandSuperadmin), "allow");
    assert.equal(routeGuardDecision("/orders", brandSuperadmin), "allow");
  });

  it("mode brand: non platform admin ke halaman platform → dashboard; tanpa izin → ditolak", () => {
    assert.equal(routeGuardDecision("/platform/brands", brandUser), "redirect-dashboard");
    assert.equal(routeGuardDecision(GLOBAL_SETTINGS_PATH, brandUser), "redirect-dashboard");
    assert.equal(routeGuardDecision("/role-access", brandUser), "denied");
    assert.equal(routeGuardDecision("/products", brandUser), "allow");
    assert.equal(routeGuardDecision("/dashboard", brandUser), "allow");
  });
});

describe("navItemVisible", () => {
  const items = [
    { href: "/dashboard" },
    { href: "/orders", access: { anyOf: ["order.read" as const] } },
    { href: "/settings", access: { anyOf: ["shop.manage" as const] } },
    { href: "/platform/brands", access: { platformAdmin: true } },
    { href: GLOBAL_SETTINGS_PATH, access: { platformAdmin: true } },
  ];
  const visible = (ctx: Parameters<typeof navItemVisible>[1]) => items.filter((i) => navItemVisible(i, ctx)).map((i) => i.href);

  it("mode Global: Dashboard, Superadmin, Settings Global saja", () => {
    assert.deepEqual(visible(globalAdmin), ["/dashboard", "/platform/brands", GLOBAL_SETTINGS_PATH]);
  });

  it("mode brand: menu sesuai izin; Settings Global disembunyikan", () => {
    assert.deepEqual(visible(brandSuperadmin), ["/dashboard", "/orders", "/settings", "/platform/brands"]);
    assert.deepEqual(visible(brandUser), ["/dashboard", "/orders"]);
  });
});

describe("postLoginPath", () => {
  it("brand aktif atau Superadmin (mode Global) → /dashboard; lainnya → /select-brand", () => {
    assert.equal(postLoginPath({ isPlatformAdmin: false, hasActiveBrand: true }), "/dashboard");
    assert.equal(postLoginPath({ isPlatformAdmin: true, hasActiveBrand: false }), "/dashboard");
    assert.equal(postLoginPath({ isPlatformAdmin: false, hasActiveBrand: false }), "/select-brand");
  });
});
