// Unit test pengelompokan permission per kategori menu (lib/permission-groups.ts).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ACTION_LABELS,
  actionLabel,
  groupPermissions,
  initialOpenGroups,
  OTHER_GROUP_LABEL,
  resourceLabel,
  selectionState,
  sortByAction,
  toggleCodes,
} from "../../lib/permission-groups";
import { PERMISSIONS } from "../../server/rbac/catalog";
import type { PermissionGroup } from "../../types/api";

/** Kelompokkan katalog seperti `GET /permissions`. */
const catalogGroups = (): PermissionGroup[] => {
  const groups = new Map<string, PermissionGroup>();
  for (const { code, resource, action, description } of PERMISSIONS) {
    if (!groups.has(resource)) groups.set(resource, { resource, permissions: [] });
    groups.get(resource)!.permissions.push({ code, action, description });
  }
  return [...groups.values()];
};

const allCodes = (menu: ReturnType<typeof groupPermissions>) =>
  menu.flatMap((g) => g.resources.flatMap((r) => r.permissions.map((p) => p.code)));

describe("groupPermissions", () => {
  it("urutan grup & resource sesuai peta menu; setiap kode katalog muncul tepat sekali; tanpa grup Lainnya", () => {
    const menu = groupPermissions(catalogGroups());
    assert.deepEqual(
      menu.map((g) => g.label),
      ["Akun", "Katalog", "Penjualan", "Keuangan & Laporan", "Pengaturan Toko", "Akses & Anggota"],
    );
    assert.deepEqual(
      menu.map((g) => g.resources.map((r) => r.resource)),
      [
        ["auth"],
        ["product", "category"],
        ["order", "customer", "receipt", "shipping-cost", "region"],
        [
          "expense",
          "report.expenses",
          "report.orders",
          "report.products",
          "report.transactions",
          "report.payments-transactions",
          "report.products-sold",
        ],
        ["shop", "payment-method", "delivery-place", "sales-channel"],
        ["role", "user"],
      ],
    );
    const codes = allCodes(menu);
    assert.equal(codes.length, PERMISSIONS.length);
    assert.deepEqual([...codes].sort(), PERMISSIONS.map((p) => p.code).sort());
  });

  it("label resource & aksi berbahasa Indonesia", () => {
    const menu = groupPermissions(catalogGroups());
    const res = menu.flatMap((g) => g.resources);
    const byRes = new Map(res.map((r) => [r.resource, r]));
    assert.equal(byRes.get("auth")?.label, "Akun saya");
    assert.equal(byRes.get("report.transactions")?.label, "Laporan transaksi (finansial)");
    assert.equal(byRes.get("user")?.label, "Anggota brand");
    assert.equal(byRes.get("receipt")?.label, "Receipt/Nota");
    assert.deepEqual(
      byRes.get("auth")?.permissions.map((p) => p.label),
      ["Lihat profil", "Ubah profil"],
    );
    assert.deepEqual(byRes.get("user")?.permissions.map((p) => p.label), ["Kelola anggota"]);
    assert.equal(actionLabel("view"), "Lihat");
    assert.equal(actionLabel("read"), "Lihat");
    assert.equal(actionLabel("calculate"), "Hitung");
    assert.equal(actionLabel("manage"), "Kelola");
    assert.equal(actionLabel("aksi-baru"), "aksi-baru");
    assert.equal(resourceLabel("resource-baru"), "resource-baru");
    assert.equal(Object.keys(ACTION_LABELS).length, 15);
  });

  it("Katalog › Produk memuat izin stok berlabel Tambah stok / Kurangi stok setelah Hapus", () => {
    const menu = groupPermissions(catalogGroups());
    const product = menu.find((g) => g.label === "Katalog")?.resources.find((r) => r.resource === "product");
    assert.deepEqual(
      product?.permissions.map((p) => [p.code, p.label]),
      [
        ["product.read", "Lihat"],
        ["product.create", "Tambah"],
        ["product.update", "Ubah"],
        ["product.delete", "Hapus"],
        ["product.stock-increase", "Tambah stok"],
        ["product.stock-decrease", "Kurangi stok"],
        ["product.export", "Export"],
        ["product.import", "Import"],
      ],
    );
  });

  it("urutan aksi: Lihat, Tambah, Ubah, Hapus, Batalkan, Export, Import, lalu sisanya", () => {
    const menu = groupPermissions(catalogGroups());
    const order = menu.flatMap((g) => g.resources).find((r) => r.resource === "order");
    assert.deepEqual(
      order?.permissions.map((p) => p.action),
      ["read", "create", "update", "delete", "cancel", "export", "import"],
    );
    const sorted = sortByAction([
      { action: "zeta" },
      { action: "import" },
      { action: "alpha" },
      { action: "create" },
      { action: "view" },
    ]);
    assert.deepEqual(sorted.map((p) => p.action), ["view", "create", "import", "zeta", "alpha"]);
  });

  it("resource/kode tak dikenal masuk grup Lainnya paling bawah, tidak hilang", () => {
    const groups: PermissionGroup[] = [
      { resource: "warehouse", permissions: [{ code: "warehouse.read", action: "read", description: "w" }] },
      ...catalogGroups(),
      { resource: "product", permissions: [] },
    ];
    groups[1] = {
      ...groups[1],
      permissions: [...groups[1].permissions, { code: "auth.logout-all", action: "logout-all", description: "x" }],
    };
    const menu = groupPermissions(groups);
    const last = menu[menu.length - 1];
    assert.equal(last.label, OTHER_GROUP_LABEL);
    assert.equal(OTHER_GROUP_LABEL, "Lainnya");
    assert.deepEqual(last.resources.map((r) => r.resource), ["warehouse"]);
    assert.equal(last.resources[0].label, "warehouse");
    const auth = menu[0].resources[0];
    assert.deepEqual(auth.permissions.map((p) => p.code), ["auth.me", "auth.update-profile", "auth.logout-all"]);
    assert.equal(auth.permissions[2].label, "logout-all");
    const codes = allCodes(menu);
    assert.equal(new Set(codes).size, codes.length);
    assert.equal(codes.length, PERMISSIONS.length + 2);
  });

  it("grup tanpa permission tidak ditampilkan", () => {
    const menu = groupPermissions([{ resource: "role", permissions: [{ code: "role.manage", action: "manage", description: "m" }] }]);
    assert.deepEqual(menu.map((g) => g.label), ["Akses & Anggota"]);
    assert.deepEqual(menu[0].codes, ["role.manage"]);
  });
});

describe("selectionState & toggleCodes", () => {
  const codes = ["a.read", "a.create", "a.update"];

  it("tri-state: none / some / all dengan hitungan n/total", () => {
    assert.deepEqual(selectionState(codes, new Set()), { checked: 0, total: 3, state: "none" });
    assert.deepEqual(selectionState(codes, new Set(["a.read", "x.other"])), { checked: 1, total: 3, state: "some" });
    assert.deepEqual(selectionState(codes, new Set(codes)), { checked: 3, total: 3, state: "all" });
    assert.deepEqual(selectionState([], new Set()), { checked: 0, total: 0, state: "none" });
  });

  it("pilih semua hanya mencentang kode yang boleh diberikan; kode terkunci tidak berubah", () => {
    const grantable = (c: string) => c !== "a.update";
    assert.deepEqual(toggleCodes(["x.other"], codes, true, grantable).sort(), ["a.create", "a.read", "x.other"]);
    // Hapus centang: kode yang tidak dimiliki pelaku tetap tercentang (tidak bisa dihapus pelaku).
    assert.deepEqual(toggleCodes([...codes, "x.other"], codes, false, grantable).sort(), ["a.update", "x.other"]);
    // Tidak ada duplikat.
    assert.deepEqual(toggleCodes(["a.read"], codes, true, grantable).sort(), ["a.create", "a.read"]);
  });
});

describe("initialOpenGroups", () => {
  const menu = groupPermissions(catalogGroups());

  it("defaultExpanded → semua grup; selain itu hanya grup dengan izin tercentang", () => {
    const keys = (open: Set<string> | null) => (open ? [...open] : null);
    assert.deepEqual(keys(initialOpenGroups(menu, new Set(), true)), menu.map((g) => g.key));
    assert.deepEqual(keys(initialOpenGroups(menu, new Set(["order.read", "role.manage"]), false)), ["sales", "access"]);
    assert.deepEqual(keys(initialOpenGroups(menu, new Set(), false)), []);
  });

  it("katalog belum dimuat → null (belum bisa dihitung; dihitung ulang saat grup tiba)", () => {
    assert.equal(initialOpenGroups([], new Set(["order.read"]), true), null);
  });
});
