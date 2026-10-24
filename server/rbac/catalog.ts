// Katalog permission & template role default — satu sumber untuk seeder, service, dan test.
// Kode di sini harus sama persis dengan isi prisma/sql/007_default_brand_backfill.sql (dicek oleh test).

const p = <const C extends string, const R extends string, const A extends string>(
	code: C,
	resource: R,
	action: A,
	description: string,
) => ({ code, resource, action, description });

export const PERMISSIONS = [
	p("auth.me", "auth", "me", "Melihat profil user yang sedang login"),
	p("auth.update-profile", "auth", "update-profile", "Mengubah profil user yang sedang login"),
	p("product.create", "product", "create", "Membuat produk"),
	p("product.read", "product", "read", "Melihat produk"),
	p("product.update", "product", "update", "Mengubah produk"),
	p("product.delete", "product", "delete", "Menghapus produk"),
	p("product.export", "product", "export", "Export produk"),
	p("product.import", "product", "import", "Import produk"),
	p("product.stock-increase", "product", "stock-increase", "Menambah stok varian produk yang sudah ada"),
	p("product.stock-decrease", "product", "stock-decrease", "Mengurangi stok varian produk yang sudah ada"),
	p("category.create", "category", "create", "Membuat kategori"),
	p("category.read", "category", "read", "Melihat kategori"),
	p("category.update", "category", "update", "Mengubah kategori"),
	p("category.delete", "category", "delete", "Menghapus kategori"),
	p("customer.create", "customer", "create", "Membuat customer"),
	p("customer.read", "customer", "read", "Melihat customer"),
	p("customer.update", "customer", "update", "Mengubah customer"),
	p("customer.delete", "customer", "delete", "Menghapus customer"),
	p("customer.export", "customer", "export", "Export customer"),
	p("customer.import", "customer", "import", "Import customer"),
	p("order.create", "order", "create", "Membuat order"),
	p("order.read", "order", "read", "Melihat order"),
	p("order.update", "order", "update", "Mengubah order"),
	p("order.delete", "order", "delete", "Menghapus order"),
	p("order.cancel", "order", "cancel", "Membatalkan order"),
	p("order.export", "order", "export", "Export order"),
	p("order.import", "order", "import", "Import order"),
	p("expense.create", "expense", "create", "Membuat expense"),
	p("expense.read", "expense", "read", "Melihat expense"),
	p("expense.update", "expense", "update", "Mengubah expense"),
	p("expense.delete", "expense", "delete", "Menghapus expense"),
	p("expense.export", "expense", "export", "Export expense"),
	p("expense.import", "expense", "import", "Import expense"),
	p("delivery-place.create", "delivery-place", "create", "Membuat tempat pengiriman"),
	p("delivery-place.read", "delivery-place", "read", "Melihat tempat pengiriman"),
	p("delivery-place.update", "delivery-place", "update", "Mengubah tempat pengiriman"),
	p("delivery-place.delete", "delivery-place", "delete", "Menghapus tempat pengiriman"),
	p("payment-method.create", "payment-method", "create", "Membuat metode pembayaran"),
	p("payment-method.read", "payment-method", "read", "Melihat metode pembayaran"),
	p("payment-method.update", "payment-method", "update", "Mengubah metode pembayaran"),
	p("payment-method.delete", "payment-method", "delete", "Menghapus metode pembayaran"),
	p("sales-channel.create", "sales-channel", "create", "Membuat channel penjualan"),
	p("sales-channel.read", "sales-channel", "read", "Melihat channel penjualan"),
	p("sales-channel.update", "sales-channel", "update", "Mengubah channel penjualan"),
	p("sales-channel.delete", "sales-channel", "delete", "Menghapus channel penjualan"),
	p("region.read", "region", "read", "Melihat data wilayah"),
	p("shipping-cost.calculate", "shipping-cost", "calculate", "Menghitung ongkos kirim"),
	p("receipt.view", "receipt", "view", "Melihat receipt"),
	p("shop.manage", "shop", "manage", "Mengelola profil brand/toko"),
	p("role.manage", "role", "manage", "Mengelola role dan permission"),
	p("user.invite", "user", "invite", "Menambahkan user ke brand"),
	p("report.expenses.view", "report.expenses", "view", "Melihat laporan expense"),
	p("report.orders.view", "report.orders", "view", "Melihat laporan order"),
	p("report.products.view", "report.products", "view", "Melihat laporan produk"),
	p("report.transactions.view", "report.transactions", "view", "Melihat laporan transaksi"),
	p(
		"report.payments-transactions.view",
		"report.payments-transactions",
		"view",
		"Melihat laporan transaksi pembayaran",
	),
	p("report.products-sold.view", "report.products-sold", "view", "Melihat laporan produk terjual"),
] as const satisfies readonly { code: string; resource: string; action: string; description: string }[];

export type PermissionCode = (typeof PERMISSIONS)[number]["code"];

/** Role bawaan dengan semua permission brand (dulu "Owner"; di-rename oleh prisma/sql/013). */
export const BRAND_ADMIN_ROLE_NAME = "Brand Admin";
/** Role bawaan untuk operasional harian (dulu "Staff"; di-rename oleh prisma/sql/013). */
export const BRAND_USER_ROLE_NAME = "Brand User";
/** Label level platform (`users.is_platform_admin`), bukan role per brand. */
export const SUPERADMIN_ROLE_LABEL = "Superadmin";
/** Role kustom warisan: dulu role bawaan "Admin"; sejak prisma/sql/013 bukan lagi role bawaan (is_default = false). */
export const LEGACY_ADMIN_ROLE_NAME = "Admin";

/**
 * Set permission role Admin lama, DIBEKUKAN sebagai daftar eksplisit = hasil migrasi 007 (daftar Admin) + 012
 * (`category.read`, `report.orders.view`) + 015 (`product.stock-increase`: Admin lama boleh menaikkan, tidak mengurangi
 * stok). Sengaja tidak diturunkan dari PERMISSIONS: kode katalog baru tidak boleh
 * ikut masuk ke Admin warisan pada seed baru, karena DB hasil migrasi juga tidak mendapatkannya. Hanya dipakai seeder
 * untuk membuat role kustom "Admin" bagi user ADMIN lama bila belum ada; bukan template role bawaan.
 */
export const LEGACY_ADMIN_PERMISSIONS: readonly PermissionCode[] = [
	"auth.me",
	"auth.update-profile",
	"product.create",
	"product.read",
	"product.update",
	"product.delete",
	"product.export",
	"product.import",
	"product.stock-increase",
	"category.read",
	"customer.create",
	"customer.read",
	"customer.update",
	"customer.delete",
	"customer.export",
	"customer.import",
	"order.create",
	"order.read",
	"order.update",
	"order.delete",
	"order.cancel",
	"order.export",
	"order.import",
	"expense.create",
	"expense.read",
	"expense.update",
	"expense.delete",
	"expense.export",
	"expense.import",
	"delivery-place.create",
	"delivery-place.read",
	"delivery-place.update",
	"delivery-place.delete",
	"payment-method.create",
	"payment-method.read",
	"payment-method.update",
	"payment-method.delete",
	"sales-channel.create",
	"sales-channel.read",
	"sales-channel.update",
	"sales-channel.delete",
	"region.read",
	"shipping-cost.calculate",
	"receipt.view",
	"report.expenses.view",
	"report.orders.view",
	"report.products.view",
	"report.payments-transactions.view",
	"report.products-sold.view",
];

const BRAND_USER_PERMISSIONS: PermissionCode[] = [
	"auth.me",
	"auth.update-profile",
	"product.read",
	"category.read",
	"customer.create",
	"customer.read",
	"customer.update",
	"order.create",
	"order.read",
	"order.update",
	"delivery-place.read",
	"payment-method.read",
	"sales-channel.read",
	"region.read",
	"shipping-cost.calculate",
	"receipt.view",
];

export type DefaultRole = {
	name: typeof BRAND_ADMIN_ROLE_NAME | typeof BRAND_USER_ROLE_NAME;
	permissions: "ALL" | PermissionCode[];
};

export const DEFAULT_ROLES: DefaultRole[] = [
	{ name: BRAND_ADMIN_ROLE_NAME, permissions: "ALL" },
	{ name: BRAND_USER_ROLE_NAME, permissions: BRAND_USER_PERMISSIONS },
];
