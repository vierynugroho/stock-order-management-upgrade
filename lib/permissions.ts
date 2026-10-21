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

/**
 * Halaman kelola kategori (/products/categories) = CRUD; `category.read` saja (Admin) cukup untuk dropdown kategori di
 * form produk, tetapi tidak membuka halaman kelola.
 */
export const CATEGORY_MANAGE_PERMISSIONS: PermissionCode[] = ["category.create", "category.update", "category.delete"];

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

/** Link navigasi beserta syarat aksesnya. */
export interface NavLink {
  title: string;
  href: string;
  access?: AccessRule;
}

/** Sub-menu Settings (Sidebar) & tujuan link "Pengaturan" (Header): link pertama yang boleh dibuka. */
export const SETTINGS_LINKS: NavLink[] = [
  { title: "General", href: "/settings", access: { anyOf: ["shop.manage"] } },
  { title: "Payment Accounts", href: "/settings/payment-accounts", access: { anyOf: ["payment-method.read"] } },
  { title: "Shipping Origin", href: "/settings/shipping-origins", access: { anyOf: ["delivery-place.read"] } },
  { title: "Sales Channel", href: "/settings/sales-channels", access: { anyOf: ["sales-channel.read"] } },
];

interface RouteRule extends AccessRule {
  /** Pola path; segmen `:id` cocok dengan satu segmen apa pun (halaman edit `[id]`). */
  path: string;
  /** true: hanya path persis (mis. /settings = form profil toko, bukan sub-halamannya). */
  exact?: boolean;
}

/** CRUD standar sebuah modul: list/detail = read, add = create, edit `[id]` = update. */
function crudRules(base: string, resource: string): RouteRule[] {
  return [
    { path: base, anyOf: [`${resource}.read` as PermissionCode] },
    { path: `${base}/add`, anyOf: [`${resource}.create` as PermissionCode] },
    { path: `${base}/:id`, anyOf: [`${resource}.update` as PermissionCode] },
  ];
}

// Aturan paling spesifik yang cocok yang dipakai: segmen terbanyak, lalu segmen literal terbanyak
// (mis. /products/categories mengalahkan /products/:id).
const ROUTE_RULES: RouteRule[] = [
  ...crudRules("/orders", "order"),
  ...crudRules("/products", "product"),
  { path: "/products/categories", anyOf: CATEGORY_MANAGE_PERMISSIONS },
  { path: "/products/print-barcode", anyOf: ["product.read"] },
  ...crudRules("/customers", "customer"),
  ...crudRules("/expenses", "expense"),
  { path: "/report", anyOf: REPORT_PERMISSIONS },
  { path: "/settings", exact: true, anyOf: ["shop.manage"] },
  ...crudRules("/settings/payment-accounts", "payment-method"),
  ...crudRules("/settings/shipping-origins", "delivery-place"),
  ...crudRules("/settings/sales-channels", "sales-channel"),
  { path: "/role-access", anyOf: ROLE_ACCESS_PERMISSIONS },
  { path: "/platform", platformAdmin: true },
];

const splitPath = (path: string) => path.split("/").filter(Boolean);

/** Skor kecocokan `rule` untuk `segments` (null = tidak cocok). Rule non-exact juga mencakup sub-path. */
function matchScore(rule: RouteRule, segments: string[]): [number, number] | null {
  const ruleSegments = splitPath(rule.path);
  if (segments.length < ruleSegments.length) return null;
  if (rule.exact && segments.length !== ruleSegments.length) return null;
  let literals = 0;
  for (let i = 0; i < ruleSegments.length; i++) {
    if (ruleSegments[i] === ":id") continue;
    if (ruleSegments[i] !== segments[i]) return null;
    literals++;
  }
  return [ruleSegments.length, literals];
}

/** Aturan akses untuk sebuah pathname dashboard; undefined = halaman bebas (dashboard, profil, dst). */
export function getRouteRule(pathname: string): AccessRule | undefined {
  const segments = splitPath(pathname);
  let best: { rule: RouteRule; score: [number, number] } | undefined;
  for (const rule of ROUTE_RULES) {
    const score = matchScore(rule, segments);
    if (!score) continue;
    if (!best || score[0] > best.score[0] || (score[0] === best.score[0] && score[1] > best.score[1])) {
      best = { rule, score };
    }
  }
  if (!best) return undefined;
  const { anyOf, platformAdmin } = best.rule;
  return { anyOf, platformAdmin };
}
