// Validasi id yang datang dari body request: extension scoping Prisma tidak menyentuh FK skalar di `data`
// (mis. ordererCustomerId) maupun nested `connect`, sehingga id milik brand lain harus ditolak sebelum dipakai.
import { ServiceResponse } from "@/server/common/models/serviceResponse";
import { prismaClient } from "@/server/config/prisma";
import { Prisma } from "@prisma/client";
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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

const RELATION_FIELDS: Record<string, Set<string>> = Object.fromEntries(
	Prisma.dmmf.datamodel.models.map((m) => [m.name, new Set(m.fields.filter((f) => f.kind === "object").map((f) => f.name))]),
);

/**
 * Buang field relasi (mis. `products: { connect: [...] }`) dari data yang disalin mentah dari body request.
 * Nested write seperti itu melewati scoping brand dan bisa memindahkan/membuat data di brand lain.
 */
export function scalarOnly<T extends object>(model: Prisma.ModelName, data: T): T {
	const relations = RELATION_FIELDS[model];
	if (!data || typeof data !== "object") return data;
	return Object.fromEntries(Object.entries(data).filter(([k]) => !relations?.has(k))) as T;
}
