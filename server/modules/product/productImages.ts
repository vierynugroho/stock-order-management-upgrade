// Gambar varian produk di storage. Kontrak request (POST /api/products, PUT /api/products/[id], multipart):
// - file baru varian ke-i: field file `variantImages[<i>]` (i = index di `productVariants`), satu file per varian,
//   PNG/JPEG/WEBP maks 2 MB (validasi sama dengan logo), maks MAX_PRODUCT_IMAGES file per request;
// - `productVariants[<i>].imageUrl` = "" (update) → gambar varian dikosongkan; nilai lain / tidak dikirim → tetap
//   (URL dari client tidak pernah disimpan, jadi client tidak bisa menautkan file lain lalu menghapusnya);
// - `deletedVariantIds[]` (update) → varian dihapus beserta gambarnya.
// Key: `<brandFolder>/products/<productId>/<variantId>-<timestamp>.<ext>`. File diunggah sebelum transaksi DB; bila
// transaksi gagal file baru dihapus lagi, bila sukses file lama (diganti / dikosongkan / varian & produk dihapus)
// dihapus setelah commit. Pembersihan bersifat best effort (deleteObjects tidak melempar).
import { ServiceResponse } from "@/server/common/models/serviceResponse";
import type { UploadedFile } from "@/server/common/types/uploadedFile";
import type { UploadedFiles } from "@/server/http/request";
import { deleteObjects, putObject } from "@/server/lib/storage";
import { LOGO_TYPES, MAX_LOGO_BYTES, brandFolder, checkImage } from "@/server/modules/upload/service";
import { StatusCodes } from "http-status-codes";

export type BrandFolderRef = { id: string; slug: string };

/** Batas file gambar per request (produk dengan varian lebih banyak bisa menambah gambar lewat update berikutnya). */
export const MAX_PRODUCT_IMAGES = 20;

/** Batas body route create/update produk: MAX_PRODUCT_IMAGES × 2 MB + 1 MB untuk field form lainnya. */
export const MAX_PRODUCT_REQUEST_BYTES = MAX_PRODUCT_IMAGES * MAX_LOGO_BYTES + 1024 * 1024;

const FIELD_RE = /^variantImages\[(\d+)\]$/;

/** Gambar yang valid per index varian. */
export type VariantImages = Map<number, { file: UploadedFile; ext: string; type: string }>;

const badRequest = (message: string) => ServiceResponse.failure(message, null, StatusCodes.BAD_REQUEST);

/**
 * Ambil & validasi file `variantImages[<i>]` dari request. Field file lain diabaikan. Index harus menunjuk varian yang
 * dikirim (`variantCount`), satu file per varian.
 */
export function parseVariantImages(
	files: UploadedFiles,
	variantCount: number,
): { images: VariantImages } | { error: ServiceResponse<null> } {
	const images: VariantImages = new Map();
	const entries = Object.entries(files).filter(([field]) => FIELD_RE.test(field));
	const total = entries.reduce((sum, [, list]) => sum + list.length, 0);
	if (total > MAX_PRODUCT_IMAGES) {
		return { error: badRequest(`Maksimal ${MAX_PRODUCT_IMAGES} gambar varian per penyimpanan`) };
	}
	for (const [field, list] of entries) {
		const index = Number((FIELD_RE.exec(field) as RegExpExecArray)[1]);
		if (index >= variantCount) return { error: badRequest(`Gambar ${field} tidak memiliki varian`) };
		if (list.length > 1) return { error: badRequest(`Hanya satu gambar per varian (${field})`) };
		const checked = checkImage(list[0], `gambar varian ${index + 1}`);
		if ("error" in checked) return { error: badRequest(checked.error) };
		images.set(index, { file: list[0], ext: LOGO_TYPES[checked.type], type: checked.type });
	}
	return { images };
}

/** Prefix key semua gambar produk milik brand (dipakai untuk membatasi penghapusan). */
export const productImagesPrefix = (brand: BrandFolderRef) => `${brandFolder(brand)}/products/`;

/**
 * Unggah gambar untuk varian `variantIdByIndex` (index → id varian) dan kembalikan URL per index. Bila salah satu
 * gagal, file yang sudah terunggah dihapus lalu error dilempar ulang.
 */
export async function uploadVariantImages(
	brand: BrandFolderRef,
	productId: string,
	images: VariantImages,
	variantIdByIndex: (index: number) => string,
): Promise<Map<number, string>> {
	const stamp = Date.now();
	const results = await Promise.allSettled(
		[...images].map(async ([index, image]) => {
			const key = `${productImagesPrefix(brand)}${productId}/${variantIdByIndex(index)}-${stamp}.${image.ext}`;
			return [index, await putObject({ key, body: image.file.buffer, contentType: image.type })] as const;
		}),
	);
	const uploaded = new Map(
		results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : [])),
	);
	const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
	if (failed) {
		await deleteObjects([...uploaded.values()]);
		throw failed.reason;
	}
	return uploaded;
}

/** Hapus gambar produk (best effort, hanya file di folder produk brand ini). */
export const deleteProductImages = (brand: BrandFolderRef, urls: readonly (string | null | undefined)[]) =>
	deleteObjects(urls, { prefix: productImagesPrefix(brand) });
