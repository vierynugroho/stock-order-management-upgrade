// lib/permission-groups.ts
// Pengelompokan permission per kategori menu untuk editor role (logika murni, tanpa React).
// Kode yang resource-nya tidak terdaftar di MENU_GROUPS masuk grup "Lainnya" agar tidak pernah hilang dari UI.
import type { PermissionGroup } from "@/types/api";

export const OTHER_GROUP_LABEL = "Lainnya";

export const MENU_GROUPS: readonly { key: string; label: string; resources: readonly string[] }[] = [
  { key: "account", label: "Akun", resources: ["auth"] },
  { key: "catalog", label: "Katalog", resources: ["product", "category"] },
  { key: "sales", label: "Penjualan", resources: ["order", "customer", "receipt", "shipping-cost", "region"] },
  {
    key: "finance",
    label: "Keuangan & Laporan",
    resources: [
      "expense",
      "report.expenses",
      "report.orders",
      "report.products",
      "report.transactions",
      "report.payments-transactions",
      "report.products-sold",
    ],
  },
  { key: "shop", label: "Pengaturan Toko", resources: ["shop", "payment-method", "delivery-place", "sales-channel"] },
  { key: "access", label: "Akses & Anggota", resources: ["role", "user"] },
];

export const RESOURCE_LABELS: Readonly<Record<string, string>> = {
  auth: "Akun saya",
  product: "Produk",
  category: "Kategori",
  order: "Order",
  customer: "Customer",
  receipt: "Receipt/Nota",
  "shipping-cost": "Ongkos kirim",
  region: "Wilayah",
  expense: "Pengeluaran",
  "report.expenses": "Laporan pengeluaran",
  "report.orders": "Laporan order",
  "report.products": "Laporan produk",
  "report.transactions": "Laporan transaksi (finansial)",
  "report.payments-transactions": "Laporan pembayaran",
  "report.products-sold": "Laporan produk terjual",
  shop: "Profil toko",
  "payment-method": "Metode pembayaran",
  "delivery-place": "Asal pengiriman",
  "sales-channel": "Channel penjualan",
  role: "Role & permission",
  user: "Anggota brand",
};

export const ACTION_LABELS: Readonly<Record<string, string>> = {
  read: "Lihat",
  view: "Lihat",
  create: "Tambah",
  update: "Ubah",
  delete: "Hapus",
  export: "Export",
  import: "Import",
  cancel: "Batalkan",
  calculate: "Hitung",
  manage: "Kelola",
  invite: "Kelola anggota",
  me: "Lihat profil",
  "update-profile": "Ubah profil",
  "stock-increase": "Tambah stok",
  "stock-decrease": "Kurangi stok",
};

/** Aksi berurutan tetap; aksi lain menyusul dengan urutan aslinya (katalog). */
const ACTION_ORDER = [
  "read",
  "view",
  "create",
  "update",
  "delete",
  "stock-increase",
  "stock-decrease",
  "cancel",
  "export",
  "import",
];

export const resourceLabel = (resource: string) => RESOURCE_LABELS[resource] ?? resource;
export const actionLabel = (action: string) => ACTION_LABELS[action] ?? action;

const actionRank = (action: string) => {
  const i = ACTION_ORDER.indexOf(action);
  return i === -1 ? ACTION_ORDER.length : i;
};

/** Urutkan stabil menurut ACTION_ORDER; aksi di luar daftar tetap pada urutan aslinya, di belakang. */
export const sortByAction = <T extends { action: string }>(items: readonly T[]): T[] =>
  items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => actionRank(a.item.action) - actionRank(b.item.action) || a.index - b.index)
    .map(({ item }) => item);

export interface MenuPermission {
  code: string;
  action: string;
  label: string;
  description: string;
}

export interface MenuResource {
  resource: string;
  label: string;
  permissions: MenuPermission[];
}

export interface MenuGroup {
  key: string;
  label: string;
  resources: MenuResource[];
  /** Semua kode di grup (urutan tampilan). */
  codes: string[];
}

/** Kelompokkan katalog `GET /permissions` (per resource) ke kategori menu. Grup/resource kosong dibuang. */
export function groupPermissions(groups: readonly PermissionGroup[]): MenuGroup[] {
  // Gabungkan per resource (kode duplikat dibuang) dengan urutan kemunculan pertama.
  const byResource = new Map<string, PermissionGroup["permissions"]>();
  const seen = new Set<string>();
  for (const group of groups) {
    const list = byResource.get(group.resource) ?? [];
    for (const p of group.permissions) {
      if (seen.has(p.code)) continue;
      seen.add(p.code);
      list.push(p);
    }
    byResource.set(group.resource, list);
  }

  const toResource = (resource: string): MenuResource => ({
    resource,
    label: resourceLabel(resource),
    permissions: sortByAction(byResource.get(resource) ?? []).map((p) => ({
      code: p.code,
      action: p.action,
      label: actionLabel(p.action),
      description: p.description,
    })),
  });

  const known = new Set(MENU_GROUPS.flatMap((g) => g.resources));
  const defs = [
    ...MENU_GROUPS,
    { key: "other", label: OTHER_GROUP_LABEL, resources: [...byResource.keys()].filter((r) => !known.has(r)) },
  ];

  return defs
    .map((def) => {
      const resources = def.resources.map(toResource).filter((r) => r.permissions.length > 0);
      return {
        key: def.key,
        label: def.label,
        resources,
        codes: resources.flatMap((r) => r.permissions.map((p) => p.code)),
      };
    })
    .filter((g) => g.codes.length > 0);
}

/**
 * Grup yang terbuka di awal: semua bila `defaultExpanded`, selain itu grup yang punya izin tercentang. null bila
 * katalog belum dimuat (menu kosong) — editor menghitung ulang saat grup pertama kali tersedia.
 */
export function initialOpenGroups(
  menu: readonly MenuGroup[],
  selected: ReadonlySet<string>,
  defaultExpanded: boolean
): Set<string> | null {
  if (menu.length === 0) return null;
  return new Set(menu.filter((g) => defaultExpanded || g.codes.some((c) => selected.has(c))).map((g) => g.key));
}

export type SelectAllState = "none" | "some" | "all";

/** Jumlah kode tercentang dari `codes` + status tri-state checkbox "Pilih semua". */
export function selectionState(codes: readonly string[], selected: ReadonlySet<string>) {
  const checked = codes.filter((c) => selected.has(c)).length;
  const total = codes.length;
  const state: SelectAllState = checked === 0 ? "none" : checked === total ? "all" : "some";
  return { checked, total, state };
}

/**
 * Centang/hapus centang `codes` sekaligus. Hanya kode yang `grantable` yang berubah: kode yang tidak dimiliki
 * pelaku tidak bisa dicentang maupun dihapus centangnya (sama dengan aturan checkbox tunggal).
 */
export function toggleCodes(
  value: readonly string[],
  codes: readonly string[],
  checked: boolean,
  grantable: (code: string) => boolean
): string[] {
  const target = new Set(codes.filter(grantable));
  if (checked) return [...value, ...[...target].filter((c) => !value.includes(c))];
  return value.filter((c) => !target.has(c));
}
