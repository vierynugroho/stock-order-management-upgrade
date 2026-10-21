// Konteks per request (user + brand aktif) yang dibawa lewat AsyncLocalStorage, sehingga lapisan data
// (scoping Prisma) bisa membaca brand aktif tanpa harus meneruskannya lewat argumen.
import { AsyncLocalStorage } from "node:async_hooks";

export type RequestContext = { userId: string; brandId: string | null };

// Disimpan di globalThis agar satu instance dipakai bersama walau modul dimuat ulang (hot reload / bundle ganda).
const globalForContext = globalThis as unknown as { requestContextStorage?: AsyncLocalStorage<RequestContext> };
const storage = (globalForContext.requestContextStorage ??= new AsyncLocalStorage<RequestContext>());

export function runWithContext<T>(ctx: RequestContext, fn: () => Promise<T>): Promise<T> {
	// `await` di dalam store wajib: PrismaPromise bersifat lazy (query baru jalan saat `.then` dipanggil),
	// sehingga promise yang dikembalikan mentah akan dieksekusi di luar konteks dan lolos dari scoping.
	return storage.run(ctx, async () => await fn());
}

export function currentContext(): RequestContext | undefined {
	return storage.getStore();
}

export function currentBrandId(): string | null {
	return storage.getStore()?.brandId ?? null;
}

/** Brand aktif; melempar error bila dipanggil di luar konteks request yang punya brand. */
export function requireBrandId(): string {
	const brandId = currentBrandId();
	if (!brandId) throw new Error("Tidak ada brand aktif pada konteks request");
	return brandId;
}
