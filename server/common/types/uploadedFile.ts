import type { Readable } from "node:stream";

// Bentuk file hasil parsing multipart, kompatibel dengan Express.Multer.File yang dipakai sebelumnya.
export interface UploadedFile {
	fieldname: string;
	originalname: string;
	encoding: string;
	mimetype: string;
	size: number;
	buffer: Buffer;
	destination?: string;
	filename?: string;
	path?: string;
	stream?: Readable;
}
