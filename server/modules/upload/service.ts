// Upload logo (brand / aplikasi) ke storage. Validasi: tipe yang diizinkan, ukuran, dan isi file cocok dengan tipenya
// (magic bytes untuk raster; SVG ditolak bila memuat script / event handler / konten aktif).
import { ServiceResponse } from "@/server/common/models/serviceResponse";
import type { UploadedFile } from "@/server/common/types/uploadedFile";
import { putObject } from "@/server/lib/storage";
import { StatusCodes } from "http-status-codes";

export const MAX_LOGO_BYTES = 2 * 1024 * 1024;

export const LOGO_TYPES = {
	"image/png": "png",
	"image/jpeg": "jpg",
	"image/webp": "webp",
	"image/svg+xml": "svg",
} as const;

export type LogoType = keyof typeof LOGO_TYPES;

const startsWith = (buf: Buffer, bytes: number[], offset = 0) => bytes.every((b, i) => buf[offset + i] === b);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

// Elemen / atribut yang bisa menjalankan kode bila SVG dibuka langsung di origin aplikasi.
const UNSAFE_SVG_RE = /<\s*(script|foreignObject|iframe|embed|object|link|meta)\b|\son[a-z]+\s*=|javascript:|<!ENTITY/i;

/** true bila isi `buf` cocok dengan tipe `type` (dan, untuk SVG, tidak memuat konten aktif). */
export const contentMatchesType = (buf: Buffer, type: LogoType): boolean => {
	switch (type) {
		case "image/png":
			return startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
		case "image/jpeg":
			return startsWith(buf, [0xff, 0xd8, 0xff]);
		case "image/webp":
			return startsWith(buf, ascii("RIFF")) && startsWith(buf, ascii("WEBP"), 8);
		case "image/svg+xml": {
			const text = buf.toString("utf8");
			return /<svg[\s>]/i.test(text) && !UNSAFE_SVG_RE.test(text);
		}
	}
};

const badRequest = (message: string) => ServiceResponse.failure(message, null, StatusCodes.BAD_REQUEST);

export const isLogoType = (type: string): type is LogoType => Object.hasOwn(LOGO_TYPES, type);

class UploadService {
	/** Simpan logo di `<prefix>/logo-<timestamp>.<ext>` dan kembalikan `{ url }`. */
	public async uploadLogo(prefix: string, file: UploadedFile | undefined) {
		if (!file) return badRequest("File logo wajib diisi (field `file`)");
		const type = file.mimetype.split(";")[0].trim().toLowerCase();
		if (!isLogoType(type)) return badRequest("Tipe file harus PNG, JPEG, WEBP, atau SVG");
		if (file.size > MAX_LOGO_BYTES || file.buffer.length > MAX_LOGO_BYTES) return badRequest("Ukuran logo maksimal 2 MB");
		if (!contentMatchesType(file.buffer, type)) return badRequest("Isi file tidak sesuai dengan tipe gambar");

		const key = `${prefix}/logo-${Date.now()}.${LOGO_TYPES[type]}`;
		const url = await putObject({ key, body: file.buffer, contentType: type });
		return ServiceResponse.success("Logo berhasil diunggah", { url }, StatusCodes.CREATED);
	}
}

export const uploadService = new UploadService();
