import { env } from "@/server/common/utils/envConfig";
import { currentBrandId, requireBrandId } from "@/server/http/context";
import { Prisma, PrismaClient } from "@prisma/client";

// Model yang punya kolom brand_id sendiri.
const BRAND_MODELS = new Set<string>([
	"Category",
	"Customer",
	"DeliveryPlace",
	"Expense",
	"Order",
	"PaymentMethod",
	"Product",
	"SalesChannel",
]);

// Model turunan: di-scope lewat relasi ke model ber-brand (hanya where pada operasi baca/ubah/hapus).
// Nama relasi mengikuti schema.prisma apa adanya (mis. OrderDetail.Order, OrderProduct.Product).
const CHILD_SCOPES: Record<string, (brandId: string) => Record<string, unknown>> = {
	ProductVariant: (brandId) => ({ product: { brandId } }),
	ProductPrice: (brandId) => ({ productVariant: { product: { brandId } } }),
	ProductDiscount: (brandId) => ({ product: { brandId } }),
	OrderDetail: (brandId) => ({ Order: { brandId } }),
	ShippingService: (brandId) => ({ Order: { brandId } }),
	Installment: (brandId) => ({ Order: { brandId } }),
	OrderProduct: (brandId) => ({ Product: { brandId } }),
};

const WHERE_OPERATIONS = new Set<string>([
	"findUnique",
	"findUniqueOrThrow",
	"findFirst",
	"findFirstOrThrow",
	"findMany",
	"count",
	"aggregate",
	"groupBy",
	"update",
	"updateMany",
	"updateManyAndReturn",
	"delete",
	"deleteMany",
	"upsert",
]);

type Data = Record<string, unknown>;

// Relasi yang memegang foreign key (mis. Product.category, Product.brand). Kehadiran salah satunya di `data`
// berarti input "checked" (bentuk relasi), sehingga brand harus diisi lewat `brand: { connect }`, bukan `brandId`.
const FK_RELATIONS: Record<string, Set<string>> = Object.fromEntries(
	Prisma.dmmf.datamodel.models.map((m) => [
		m.name,
		new Set(m.fields.filter((f) => f.kind === "object" && (f.relationFromFields?.length ?? 0) > 0).map((f) => f.name)),
	]),
);

/** Paksa brand aktif pada data create (menimpa brand/brandId apa pun dari pemanggil). */
function forceBrandOnCreate(model: string, data: Data, brandId: string): Data {
	const { brand: _brand, brandId: _brandId, ...rest } = data;
	const checked = Object.keys(rest).some((k) => rest[k] !== undefined && FK_RELATIONS[model]?.has(k));
	return checked ? { ...rest, brand: { connect: { id: brandId } } } : { ...rest, brandId };
}

function stripBrand(data: Data | undefined): Data | undefined {
	if (!data) return data;
	const { brand: _brand, brandId: _brandId, ...rest } = data;
	return rest;
}

/** Tambahkan filter relasi ke AND tanpa menimpa filter milik pemanggil (aman juga untuk where unik). */
function appendAnd(where: Data | undefined, filter: Data): Data {
	const w = where ?? {};
	const existing = w.AND === undefined ? [] : Array.isArray(w.AND) ? w.AND : [w.AND];
	return { ...w, AND: [...existing, filter] };
}

function scopeArgs(model: string, operation: string, args: Data, brandId: string): Data {
	const next: Data = { ...args };
	const isBrandModel = BRAND_MODELS.has(model);
	const childScope = CHILD_SCOPES[model];

	if (WHERE_OPERATIONS.has(operation) && (isBrandModel || childScope)) {
		const where = next.where as Data | undefined;
		// brandId string milik pemanggil yang berbeda = kemungkinan bug/akses lintas brand: gagal keras, jangan
		// ditimpa diam-diam. Bentuk filter lain (mis. { in: [...] }) tetap ditimpa brand aktif.
		if (isBrandModel && typeof where?.brandId === "string" && where.brandId !== brandId) {
			throw new Error("brandId pada where tidak sama dengan brand aktif");
		}
		next.where = isBrandModel ? { ...where, brandId } : appendAnd(where, childScope(brandId));
	}

	if (isBrandModel) {
		if (operation === "create") next.data = forceBrandOnCreate(model, next.data as Data, brandId);
		if (operation === "upsert") {
			next.create = forceBrandOnCreate(model, next.create as Data, brandId);
			next.update = stripBrand(next.update as Data);
		}
		// Baris tidak boleh dipindah ke brand lain lewat data update: buang brand/brandId secara diam-diam,
		// konsisten dengan create yang memaksa brand aktif.
		if (operation === "update" || operation === "updateMany" || operation === "updateManyAndReturn") {
			next.data = stripBrand(next.data as Data);
		}
		if (operation === "createMany" || operation === "createManyAndReturn") {
			const data = next.data as Data | Data[];
			// createMany hanya menerima input "unchecked", jadi cukup paksa brandId per elemen.
			next.data = Array.isArray(data)
				? data.map(({ brand: _b, ...d }) => ({ ...d, brandId }))
				: (({ brand: _b, ...d }) => ({ ...d, brandId }))(data);
		}
	}
	return next;
}

function createScopedClient(base: PrismaClient) {
	return base.$extends({
		name: "brand-scope",
		query: {
			$allModels: {
				$allOperations({ model, operation, args, query }) {
					const brandId = currentBrandId();
					// Di luar konteks request (seeder, script, auth) client berperilaku seperti Prisma biasa.
					if (!brandId) return query(args);
					return query(scopeArgs(model, operation, (args ?? {}) as Data, brandId) as typeof args);
				},
			},
		},
	});
}

export type ScopedPrismaClient = ReturnType<typeof createScopedClient>;

// Disimpan di globalThis agar hot reload Next.js tidak membuat koneksi baru setiap kali modul dimuat ulang.
type Instance = { base: PrismaClient; scoped: ScopedPrismaClient };
const globalForPrisma = globalThis as unknown as { appPrismaClients?: Record<string, Instance> };
const appPrismaClients = (globalForPrisma.appPrismaClients ??= {});

function instance(): Instance {
	const dbUrl = env.DATABASE_POOL_URL as string;
	if (!appPrismaClients[dbUrl]) {
		const base = new PrismaClient({ datasources: { db: { url: dbUrl } } });
		appPrismaClients[dbUrl] = { base, scoped: createScopedClient(base) };
	}
	return appPrismaClients[dbUrl];
}

/** Client tanpa scope brand — untuk auth, seeder, dan operasi tingkat platform. */
export const basePrisma = (): PrismaClient => instance().base;

/** Client yang otomatis membatasi query ke brand aktif (bila ada konteks request dengan brandId). */
export const prismaClient = (): ScopedPrismaClient => instance().scoped;

/**
 * Lengkapi data create model ber-brand (input "unchecked", FK skalar) dengan brand aktif dari konteks request.
 * Extension tetap memaksa brand aktif saat query dijalankan; helper ini memenuhi tipe `brandId` wajib dan
 * gagal cepat di luar konteks.
 */
export function withBrand<T extends object>(data: T): T & { brandId: string } {
	return { ...data, brandId: requireBrandId() };
}

/** Seperti `withBrand`, untuk input "checked" (bentuk relasi, mis. `category: { connect }`). */
export function withBrandConnect<T extends object>(data: T): T & { brand: { connect: { id: string } } } {
	return { ...data, brand: { connect: { id: requireBrandId() } } };
}
