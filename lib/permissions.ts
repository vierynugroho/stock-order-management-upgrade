// lib/permissions.ts
// Aturan akses UI berbasis permission brand aktif. Server tetap sumber kebenaran (setiap endpoint dijaga
// permission); aturan di sini hanya untuk menyembunyikan menu / halaman yang pasti ditolak API.
import type { PermissionCode } from "@/server/rbac/catalog";

export type { PermissionCode };

/** Semua permission laporan; menu Report tampil bila user punya salah satunya. */
export const REPORT_PERMISSIONS: PermissionCode[] = [
  "report.expenses.view",
  "report.orders.view",
  "report.products.view",
  "report.transactions.view",
  "report.payments-transactions.view",
  "report.products-sold.view",
];

export const SETTINGS_PERMISSIONS: PermissionCode[] = [
  "shop.manage",
  "payment-method.read",
  "delivery-place.read",
  "sales-channel.read",
];

export const ROLE_ACCESS_PERMISSIONS: PermissionCode[] = ["role.manage", "user.invite"];

/** Syarat akses: lolos bila punya salah satu `anyOf`, dan (bila `platformAdmin`) user adalah platform admin. */
export interface AccessRule {
  anyOf?: PermissionCode[];
  platformAdmin?: boolean;
}

export interface AccessContext {
  permissions: readonly string[];
  isPlatformAdmin: boolean;
}

export function hasAccess(rule: AccessRule | undefined, ctx: AccessContext): boolean {
  if (!rule) return true;
  if (rule.platformAdmin && !ctx.isPlatformAdmin) return false;
  if (rule.anyOf && rule.anyOf.length > 0) {
    return rule.anyOf.some((code) => ctx.permissions.includes(code));
  }
  return true;
}

interface RouteRule extends AccessRule {
  path: string;
  /** true: hanya path persis (mis. /settings = form profil toko, bukan sub-halamannya). */
  exact?: boolean;
}

// Urutan tidak penting: aturan dengan path terpanjang yang cocok yang dipakai.
const ROUTE_RULES: RouteRule[] = [
  { path: "/orders", anyOf: ["order.read"] },
  { path: "/orders/add", anyOf: ["order.create"] },
  { path: "/products", anyOf: ["product.read"] },
  { path: "/products/add", anyOf: ["product.create"] },
  { path: "/products/categories", anyOf: ["category.read"] },
  { path: "/customers", anyOf: ["customer.read"] },
  { path: "/customers/add", anyOf: ["customer.create"] },
  { path: "/expenses", anyOf: ["expense.read"] },
  { path: "/expenses/add", anyOf: ["expense.create"] },
  { path: "/report", anyOf: REPORT_PERMISSIONS },
  { path: "/settings", exact: true, anyOf: ["shop.manage"] },
  { path: "/settings/payment-accounts", anyOf: ["payment-method.read"] },
  { path: "/settings/shipping-origins", anyOf: ["delivery-place.read"] },
  { path: "/settings/sales-channels", anyOf: ["sales-channel.read"] },
  { path: "/role-access", anyOf: ROLE_ACCESS_PERMISSIONS },
  { path: "/platform", platformAdmin: true },
];

/** Aturan akses untuk sebuah pathname dashboard; undefined = halaman bebas (dashboard, profil, dst). */
export function getRouteRule(pathname: string): AccessRule | undefined {
  let best: RouteRule | undefined;
  for (const rule of ROUTE_RULES) {
    const matches = rule.exact
      ? pathname === rule.path
      : pathname === rule.path || pathname.startsWith(`${rule.path}/`);
    if (matches && (!best || rule.path.length > best.path.length)) best = rule;
  }
  return best;
}
