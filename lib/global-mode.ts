// lib/global-mode.ts
// Mode Global Superadmin (platform admin tanpa brand aktif): halaman yang terbuka, menu sidebar, keputusan RouteGuard,
// dan tujuan setelah login. Logika murni; server tetap menolak data brand tanpa brand aktif (403 "Brand aktif belum dipilih").
import { getRouteRule, hasAccess, type AccessRule } from "@/lib/permissions";

export interface SessionContext {
  isPlatformAdmin: boolean;
  hasActiveBrand: boolean;
  permissions: readonly string[];
}

export const GLOBAL_DASHBOARD_PATH = "/dashboard";
export const GLOBAL_SETTINGS_PATH = "/platform/settings";
export const PLATFORM_BRANDS_PATH = "/platform/brands";

/** Halaman yang tidak memakai data brand: terbuka di mode Global. */
const GLOBAL_PAGE_PREFIXES = [GLOBAL_DASHBOARD_PATH, "/profile", "/platform"];
/** Halaman yang hanya bermakna di mode Global (pengaturan aplikasi, upload logo aplikasi). */
const GLOBAL_ONLY_PATHS = [GLOBAL_SETTINGS_PATH];
/** Menu sidebar di mode Global. */
const GLOBAL_NAV_HREFS = [GLOBAL_DASHBOARD_PATH, PLATFORM_BRANDS_PATH, GLOBAL_SETTINGS_PATH];

const underPrefix = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

export const isGlobalMode = (ctx: Pick<SessionContext, "isPlatformAdmin" | "hasActiveBrand">) =>
  ctx.isPlatformAdmin && !ctx.hasActiveBrand;

export const isGlobalPage = (pathname: string) => GLOBAL_PAGE_PREFIXES.some((p) => underPrefix(pathname, p));
export const isGlobalOnlyPage = (pathname: string) => GLOBAL_ONLY_PATHS.some((p) => underPrefix(pathname, p));

/**
 * - `select-brand`: user biasa tanpa brand aktif → /select-brand.
 * - `needs-brand`: mode Global membuka rute data brand → layar "Pilih brand untuk membuka halaman ini".
 * - `needs-global`: Superadmin di mode brand membuka Settings Global → ajakan pindah ke mode Global.
 * - `redirect-dashboard`: non platform admin membuka halaman platform.
 * - `denied`: permission brand aktif tidak cukup.
 */
export type GuardDecision = "allow" | "select-brand" | "needs-brand" | "needs-global" | "redirect-dashboard" | "denied";

export function routeGuardDecision(pathname: string, ctx: SessionContext): GuardDecision {
  if (!ctx.hasActiveBrand && !ctx.isPlatformAdmin) return "select-brand";
  const rule = getRouteRule(pathname);
  if (isGlobalMode(ctx)) return isGlobalPage(pathname) ? "allow" : "needs-brand";
  const allowed = hasAccess(rule, ctx);
  if (!allowed && rule?.platformAdmin) return "redirect-dashboard";
  if (!allowed) return "denied";
  if (isGlobalOnlyPage(pathname)) return "needs-global";
  return "allow";
}

/** Menu sidebar tampil: mode Global hanya Dashboard/Superadmin/Settings Global; mode brand sesuai izin tanpa Settings Global. */
export function navItemVisible(item: { href: string; access?: AccessRule }, ctx: SessionContext): boolean {
  if (!hasAccess(item.access, ctx)) return false;
  if (isGlobalMode(ctx)) return GLOBAL_NAV_HREFS.includes(item.href);
  return !isGlobalOnlyPage(item.href);
}

/** Setelah login: brand aktif atau Superadmin (mode Global) → dashboard; user biasa tanpa brand → pilih brand. */
export const postLoginPath = (ctx: Pick<SessionContext, "isPlatformAdmin" | "hasActiveBrand">) =>
  ctx.hasActiveBrand || ctx.isPlatformAdmin ? GLOBAL_DASHBOARD_PATH : "/select-brand";

export const SELECT_BRAND_PATH = "/select-brand";

/** Target redirect yang aman: path relatif same-origin (diawali "/" tetapi bukan "//" atau "/\"), tanpa spasi. */
export function safeRedirectPath(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  return /^\/(?![/\\])[^\s\\]*$/.test(raw) ? raw : null;
}

/** URL /select-brand yang membawa halaman tujuan (path + query) sebagai `?next=`; dashboard/pemilih brand tanpa target. */
export function selectBrandUrl(target: string): string {
  const safe = safeRedirectPath(target);
  const path = safe?.split(/[?#]/)[0];
  if (!safe || path === GLOBAL_DASHBOARD_PATH || path === SELECT_BRAND_PATH) return SELECT_BRAND_PATH;
  return `${SELECT_BRAND_PATH}?next=${encodeURIComponent(safe)}`;
}

/** Baca `next` dari query string /select-brand (null bila tidak ada / tidak aman). */
export const nextFromSearch = (search: string) => safeRedirectPath(new URLSearchParams(search).get("next"));

/** Tujuan setelah memilih: brand → `next` atau dashboard; Global → `next` hanya bila halaman itu terbuka di mode Global. */
export function afterSelectPath(choice: "brand" | "global", next: string | null): string {
  if (!next) return GLOBAL_DASHBOARD_PATH;
  if (choice === "global" && !isGlobalPage(next.split(/[?#]/)[0])) return GLOBAL_DASHBOARD_PATH;
  return next;
}
