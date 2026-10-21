// Pembersih data yang disalin mentah dari body request sebelum diteruskan ke Prisma `create`/`update`.
import { Prisma } from "@prisma/client";

const isServerManaged = (f: Prisma.DMMF.Field) =>
	f.kind === "object" || // relasi: nested write melewati scoping brand
	f.isId || // primary key
	f.isUpdatedAt || // @updatedAt
	(typeof f.default === "object" && f.default !== null && "name" in f.default && f.default.name === "now"); // @default(now())

const BLOCKED_FIELDS: Record<string, Set<string>> = Object.fromEntries(
	Prisma.dmmf.datamodel.models.map((m) => [m.name, new Set(m.fields.filter(isServerManaged).map((f) => f.name))]),
);

/**
 * Buang field yang tidak boleh diisi klien dari data body request:
 * - field relasi (mis. `products: { connect: [...] }`) — nested write melewati scoping brand dan bisa
 *   memindahkan/membuat data di brand lain;
 * - primary key (`@id`), `@updatedAt`, dan field ber-`@default(now())` (mis. `createdAt`) — dikelola server,
 *   sehingga PK baris tidak bisa diubah lewat body.
 */
export function scalarOnly<T extends object>(model: Prisma.ModelName, data: T): T {
	const blocked = BLOCKED_FIELDS[model];
	if (!data || typeof data !== "object") return data;
	return Object.fromEntries(Object.entries(data).filter(([k]) => !blocked?.has(k))) as T;
}
