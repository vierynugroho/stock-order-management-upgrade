// Unit test aturan akses UI murni (lib/permissions.ts): pencocokan route & matriks role bawaan.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getRouteRule, hasAccess, SETTINGS_LINKS, SETTINGS_PERMISSIONS } from "../../lib/permissions";
import { DEFAULT_ROLES, PERMISSIONS } from "../../server/rbac/catalog";

const codesOf = (name: string): string[] => {
  const role = DEFAULT_ROLES.find((r) => r.name === name);
  assert.ok(role, name);
  return role.permissions === "ALL" ? PERMISSIONS.map((p) => p.code) : role.permissions;
};
const ctxFor = (name: string, isPlatformAdmin = false) => ({ permissions: codesOf(name), isPlatformAdmin });
const canOpen = (pathname: string, ctx: { permissions: readonly string[]; isPlatformAdmin: boolean }) =>
  hasAccess(getRouteRule(pathname), ctx);

describe("hasAccess", () => {
  it("tanpa aturan → boleh; anyOf → salah satu cukup; platformAdmin wajib flag", () => {
    const ctx = { permissions: ["order.read"], isPlatformAdmin: false };
    assert.equal(hasAccess(undefined, ctx), true);
    assert.equal(hasAccess({ anyOf: ["order.read", "role.manage"] }, ctx), true);
    assert.equal(hasAccess({ anyOf: ["role.manage"] }, ctx), false);
    assert.equal(hasAccess({ platformAdmin: true }, ctx), false);
    assert.equal(hasAccess({ platformAdmin: true }, { ...ctx, isPlatformAdmin: true }), true);
  });
});

describe("getRouteRule", () => {
  it("halaman bebas tidak punya aturan", () => {
    for (const p of ["/dashboard", "/profile", "/export", "/print/label"]) assert.equal(getRouteRule(p), undefined, p);
  });

  it("aturan paling spesifik menang (list / add / edit / literal vs :id / sub-path)", () => {
    assert.deepEqual(getRouteRule("/products")?.anyOf, ["product.read"]);
    assert.deepEqual(getRouteRule("/products/add")?.anyOf, ["product.create"]);
    assert.deepEqual(getRouteRule("/products/123")?.anyOf, ["product.update"]);
    assert.deepEqual(getRouteRule("/products/categories")?.anyOf, ["category.create", "category.update", "category.delete"]);
    assert.deepEqual(getRouteRule("/products/print-barcode")?.anyOf, ["product.read"]);
    assert.deepEqual(getRouteRule("/orders/abc")?.anyOf, ["order.update"]);
    assert.deepEqual(getRouteRule("/settings/payment-accounts")?.anyOf, ["payment-method.read"]);
    assert.deepEqual(getRouteRule("/settings/payment-accounts/add")?.anyOf, ["payment-method.create"]);
    assert.deepEqual(getRouteRule("/settings/shipping-origins/xyz")?.anyOf, ["delivery-place.update"]);
    assert.deepEqual(getRouteRule("/settings/sales-channels/add")?.anyOf, ["sales-channel.create"]);
    assert.equal(getRouteRule("/platform/brands")?.platformAdmin, true);
  });

  it("/settings hanya cocok persis (form profil toko), bukan sub-path tak dikenal", () => {
    assert.deepEqual(getRouteRule("/settings")?.anyOf, ["shop.manage"]);
    assert.equal(getRouteRule("/settings/unknown"), undefined);
  });

  it("SETTINGS_LINKS selaras dengan SETTINGS_PERMISSIONS dan aturan route", () => {
    assert.deepEqual(SETTINGS_LINKS.flatMap((l) => l.access?.anyOf ?? []).sort(), [...SETTINGS_PERMISSIONS].sort());
    for (const link of SETTINGS_LINKS) assert.deepEqual(getRouteRule(link.href)?.anyOf, link.access?.anyOf, link.href);
  });
});

describe("matriks role bawaan", () => {
  const owner = ctxFor("Owner");
  const admin = ctxFor("Admin");

  it("Owner bisa membuka semua halaman brand (bukan /platform tanpa platform admin)", () => {
    for (const p of ["/settings", "/products/categories", "/role-access", "/report", "/products/add", "/orders/1"]) {
      assert.equal(canOpen(p, owner), true, p);
    }
    assert.equal(canOpen("/platform/brands", owner), false);
    assert.equal(canOpen("/platform/brands", ctxFor("Owner", true)), true);
  });

  it("Admin bisa /products/add, /report, edit order, settings payment; tidak /settings, /products/categories, /role-access", () => {
    // Admin punya category.read (dropdown form produk) tetapi bukan izin kelola kategori.
    assert.ok(admin.permissions.includes("category.read"));
    for (const p of ["/products/add", "/report", "/orders/1", "/settings/payment-accounts/add", "/customers"]) {
      assert.equal(canOpen(p, admin), true, p);
    }
    for (const p of ["/settings", "/products/categories", "/role-access", "/platform/brands"]) {
      assert.equal(canOpen(p, admin), false, p);
    }
  });
});
