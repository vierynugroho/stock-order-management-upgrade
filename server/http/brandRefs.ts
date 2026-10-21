// Validasi id yang datang dari body request: extension scoping Prisma tidak menyentuh FK skalar di `data`
// (mis. ordererCustomerId) maupun nested `connect`, sehingga id milik brand lain harus ditolak sebelum dipakai.
import { ServiceResponse } from "@/server/common/models/serviceResponse";
import { UUID_RE } from "@/server/common/utils/commonValidation";
import { prismaClient } from "@/server/config/prisma";
import { StatusCodes } from "http-status-codes";

export type BrandRefModel =
	| "customer"
	| "paymentMethod"
	| "salesChannel"
	| "deliveryPlace"
	| "category"
	| "product"
	| "productVariant";

export type BrandRefs = Partial<Record<BrandRefModel, unknown[]>>;

export const BRAND_REF_NOT_FOUND = "Data tidak ditemukan di brand aktif";

/** Baca body request yang belum tervalidasi: objek apa adanya, selain itu `{}` (akses field → undefined). */
export const asRecord = (value: unknown): Record<string, unknown> =>
	value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};

/** Array apa adanya, selain itu `[]`. */
export const asList = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

// Hanya string UUID yang diperiksa. Kosong/null/undefined = tidak diisi. Nilai bukan UUID tidak mungkin cocok
// dengan baris mana pun (kolom id bertipe uuid), jadi dibiarkan untuk ditolak oleh validasi schema / Prisma.
const uniqueIds = (values: unknown[] | undefined) => [
	...new Set((values ?? []).filter((v): v is string => typeof v === "string" && UUID_RE.test(v))),
];

const countIn = (model: BrandRefModel, ids: string[]): Promise<number> => {
	const db = prismaClient();
	const where = { id: { in: ids } };
	switch (model) {
		case "customer":
			return db.customer.count({ where });
		case "paymentMethod":
			return db.paymentMethod.count({ where });
		case "salesChannel":
			return db.salesChannel.count({ where });
		case "deliveryPlace":
			return db.deliveryPlace.count({ where });
		case "category":
			return db.category.count({ where });
		case "product":
			return db.product.count({ where });
		case "productVariant":
			return db.productVariant.count({ where });
	}
};

/**
 * Pastikan setiap id di `refs` ada di brand aktif. Memakai `prismaClient()` yang sudah ber-scope, sehingga
 * "milik brand lain" sama dengan "tidak ada". Mengembalikan 404 bila ada yang tidak ditemukan, `null` bila aman.
 */
export async function assertBrandRefs(refs: BrandRefs): Promise<ServiceResponse<null> | null> {
	for (const [model, values] of Object.entries(refs) as [BrandRefModel, unknown[] | undefined][]) {
		const ids = uniqueIds(values);
		if (ids.length === 0) continue;
		if ((await countIn(model, ids)) !== ids.length) {
			return ServiceResponse.failure(BRAND_REF_NOT_FOUND, null, StatusCodes.NOT_FOUND);
		}
	}
	return null;
}
