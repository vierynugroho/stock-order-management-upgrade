// Unit test aturan mode Global Superadmin (lib/global-mode.ts): keputusan RouteGuard, menu sidebar, tujuan login.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  afterSelectPath,
  GLOBAL_SETTINGS_PATH,
  nextFromSearch,
  safeRedirectPath,
  selectBrandUrl,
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

describe("redirect setelah pilih brand (query string dipertahankan)", () => {
  it("safeRedirectPath: hanya path relatif same-origin", () => {
    assert.equal(safeRedirectPath("/orders?status=PAID&page=2"), "/orders?status=PAID&page=2");
    assert.equal(safeRedirectPath("/products/abc#x"), "/products/abc#x");
    for (const bad of ["//evil.test/x", "/\\evil.test", "https://evil.test", "javascript:alert(1)", "orders", "", null, undefined]) {
      assert.equal(safeRedirectPath(bad as string), null, String(bad));
    }
  });

  it("selectBrandUrl membawa target sebagai ?next=; nextFromSearch membacanya kembali", () => {
    assert.equal(selectBrandUrl("/orders?status=PAID&page=2"), "/select-brand?next=%2Forders%3Fstatus%3DPAID%26page%3D2");
    assert.equal(selectBrandUrl("/select-brand?next=%2Fx"), "/select-brand");
    assert.equal(selectBrandUrl("/dashboard"), "/select-brand");
    assert.equal(selectBrandUrl("//evil.test"), "/select-brand");
    assert.equal(nextFromSearch("?next=%2Forders%3Fstatus%3DPAID%26page%3D2"), "/orders?status=PAID&page=2");
    assert.equal(nextFromSearch("?next=%2F%2Fevil.test"), null);
    assert.equal(nextFromSearch(""), null);
  });

  it("target setelah memilih: brand → next (default /dashboard); Global → next hanya bila halaman Global", () => {
    assert.equal(afterSelectPath("brand", "/orders?page=2"), "/orders?page=2");
    assert.equal(afterSelectPath("brand", null), "/dashboard");
    assert.equal(afterSelectPath("global", "/platform/settings?tab=a"), "/platform/settings?tab=a");
    assert.equal(afterSelectPath("global", "/orders?page=2"), "/dashboard");
  });
});
