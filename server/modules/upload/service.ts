// Upload logo (brand / aplikasi) ke storage. Validasi: tipe raster yang diizinkan (PNG/JPEG/WEBP; SVG sengaja tidak
// didukung karena bisa memuat script), ukuran, dan isi file cocok dengan tipenya (magic bytes).
import { ServiceResponse } from "@/server/common/models/serviceResponse";
import type { UploadedFile } from "@/server/common/types/uploadedFile";
import { basePrisma } from "@/server/config/prisma";
import { deleteObjects, putObject } from "@/server/lib/storage";
import { StatusCodes } from "http-status-codes";

export const MAX_LOGO_BYTES = 2 * 1024 * 1024;

export const LOGO_TYPES = {
	"image/png": "png",
	"image/jpeg": "jpg",
	"image/webp": "webp",
} as const;

export type LogoType = keyof typeof LOGO_TYPES;

const startsWith = (buf: Buffer, bytes: number[], offset = 0) => bytes.every((b, i) => buf[offset + i] === b);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** true bila isi `buf` cocok dengan tipe `type` (magic bytes). */
export const contentMatchesType = (buf: Buffer, type: LogoType): boolean => {
	switch (type) {
		case "image/png":
			return startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
		case "image/jpeg":
			return startsWith(buf, [0xff, 0xd8, 0xff]);
		case "image/webp":
			return startsWith(buf, ascii("RIFF")) && startsWith(buf, ascii("WEBP"), 8);
	}
};

const badRequest = (message: string) => ServiceResponse.failure(message, null, StatusCodes.BAD_REQUEST);

export const isLogoType = (type: string): type is LogoType => Object.hasOwn(LOGO_TYPES, type);

/**
 * Validasi file gambar (logo / gambar produk): PNG/JPEG/WEBP, maks 2 MB, isi cocok dengan tipe. Mengembalikan tipe
 * bila valid, selain itu pesan error (`label` = nama gambar di pesan, mis. "logo").
 */
export const checkImage = (file: UploadedFile, label: string): { type: LogoType } | { error: string } => {
	const type = file.mimetype.split(";")[0].trim().toLowerCase();
	if (!isLogoType(type)) return { error: `Tipe file ${label} harus PNG, JPEG, atau WEBP` };
	if (file.size > MAX_LOGO_BYTES || file.buffer.length > MAX_LOGO_BYTES) return { error: `Ukuran ${label} maksimal 2 MB` };
	if (!contentMatchesType(file.buffer, type)) return { error: `Isi file ${label} tidak sesuai dengan tipe gambar` };
	return { type };
};

/**
 * Folder upload per brand: `brands/<slug>-<6 karakter awal id>`, mudah dikenali di dashboard storage. Potongan id
 * menjaga folder tetap unik meski slug diganti/dipakai ulang; slug disaring agar selalu aman sebagai key.
 */
export const brandFolder = (brand: { id: string; slug: string }): string => {
	const slug = brand.slug.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "brand";
	return `brands/${slug}-${brand.id.replace(/-/g, "").slice(0, 6)}`;
};

/**
 * Setelah logo diganti / dikosongkan (DB sudah ter-update): hapus file logo lama bila berada di folder `prefix`
 * (folder brand itu sendiri / `app/` untuk logo global — logo bisa diisi URL apa saja, jadi file brand lain tidak
 * boleh ikut terhapus) dan tidak lagi dipakai brand lain maupun pengaturan global. Tidak pernah melempar.
 */
export async function deleteReplacedLogo(oldUrl: string | null | undefined, newUrl: string | null | undefined, prefix: string) {
	if (!oldUrl || oldUrl === newUrl) return;
	try {
		const [brands, settings] = await Promise.all([
			basePrisma().brand.count({ where: { logo: oldUrl } }),
			basePrisma().appSetting.count({ where: { logo: oldUrl } }),
		]);
		if (brands + settings > 0) return;
		await deleteObjects([oldUrl], { prefix: `${prefix}/` });
	} catch (error) {
		console.error(`Gagal membersihkan logo lama ${oldUrl}:`, error);
	}
}

class UploadService {
	/** Simpan logo di `<prefix>/logo-<timestamp>.<ext>` dan kembalikan `{ url }`. */
	public async uploadLogo(prefix: string, file: UploadedFile | undefined) {
		if (!file) return badRequest("File logo wajib diisi (field `file`)");
		const checked = checkImage(file, "logo");
		if ("error" in checked) return badRequest(checked.error);
		const { type } = checked;

		const key = `${prefix}/logo-${Date.now()}.${LOGO_TYPES[type]}`;
		const url = await putObject({ key, body: file.buffer, contentType: type });
		return ServiceResponse.success("Logo berhasil diunggah", { url }, StatusCodes.CREATED);
	}
}

export const uploadService = new UploadService();
