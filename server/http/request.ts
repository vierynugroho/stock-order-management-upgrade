import type { UploadedFile } from "@/server/common/types/uploadedFile";
import objectPath from "object-path";

export type QueryValue = string | string[];
export type ParsedQuery = Record<string, QueryValue>;
export type UploadedFiles = Record<string, UploadedFile[]>;

const appendValue = <T>(target: Record<string, T | T[]>, key: string, value: T) => {
	const existing = target[key];
	if (existing === undefined) {
		target[key] = value;
	} else if (Array.isArray(existing)) {
		existing.push(value);
	} else {
		target[key] = [existing, value];
	}
};

// Meniru query parser "simple" Express 5: key berulang menjadi array, tanpa parsing bracket.
export const parseQuery = (searchParams: URLSearchParams): ParsedQuery => {
	const query: ParsedQuery = {};
	for (const [key, value] of searchParams) {
		appendValue(query, key, value);
	}
	return query;
};

type NestedData = Record<string, unknown> | unknown[];

// Port dari middleware parseNestedFormData: mengubah key `a.b` / `a[0].b` menjadi objek bersarang.
export const parseNestedBody = (flat: Record<string, unknown>): Record<string, unknown> => {
	const data: Record<string, unknown> = {};

	for (const key of Object.keys(flat)) {
		const value = flat[key];

		if (/\[\d+\]/.test(key)) {
			const keys = key.replace(/\]/g, "").split(/\.|\[/);

			keys.reduce<NestedData>((acc, k, idx): NestedData => {
				const isArrayIndex = /^\d+$/.test(k);

				if (idx === keys.length - 1) {
					if (isArrayIndex) {
						let currentAcc = acc as unknown[];
						if (!Array.isArray(currentAcc)) {
							currentAcc = [];
						}
						currentAcc[Number.parseInt(k, 10)] = typeof value === "string" ? value.trim() : value;
						return currentAcc;
					}
					(acc as Record<string, unknown>)[k] = typeof value === "string" ? value.trim() : value;
					return acc;
				}

				if (isArrayIndex) {
					let currentAcc = acc as unknown[];
					if (!Array.isArray(currentAcc)) {
						currentAcc = [];
					}
					if (!currentAcc[Number.parseInt(k, 10)]) {
						const nextKey = keys[idx + 1];
						currentAcc[Number.parseInt(k, 10)] = /^\d+$/.test(nextKey) ? [] : {};
					}
					return currentAcc[Number.parseInt(k, 10)] as NestedData;
				}

				if (!(acc as Record<string, unknown>)[k]) {
					const nextKey = keys[idx + 1];
					(acc as Record<string, unknown>)[k] = /^\d+$/.test(nextKey) ? [] : {};
				}
				return (acc as Record<string, unknown>)[k] as NestedData;
			}, data);
		} else {
			objectPath.set(data, key, typeof value === "string" ? value.trim() : value);
		}
	}

	return data;
};

const toUploadedFile = async (fieldname: string, file: File): Promise<UploadedFile> => {
	const buffer = Buffer.from(await file.arrayBuffer());
	return {
		fieldname,
		originalname: file.name,
		encoding: "7bit",
		mimetype: file.type || "application/octet-stream",
		size: buffer.length,
		buffer,
	};
};

// Pengganti express.json / express.urlencoded / multer memoryStorage.
export const parseBody = async (req: Request): Promise<{ body: Record<string, unknown>; files: UploadedFiles }> => {
	const files: UploadedFiles = {};
	if (req.method === "GET" || req.method === "HEAD") {
		return { body: {}, files };
	}

	const contentType = req.headers.get("content-type") ?? "";

	if (contentType.includes("multipart/form-data")) {
		const body: Record<string, unknown> = {};
		const formData = await req.formData();
		for (const [key, value] of formData) {
			if (typeof value === "string") {
				appendValue(body, key, value);
			} else {
				files[key] ??= [];
				files[key].push(await toUploadedFile(key, value));
			}
		}
		return { body, files };
	}

	const text = await req.text();
	if (!text) {
		return { body: {}, files };
	}

	if (contentType.includes("application/x-www-form-urlencoded")) {
		return { body: parseQuery(new URLSearchParams(text)), files };
	}

	if (contentType.includes("application/json")) {
		return { body: JSON.parse(text), files };
	}

	return { body: {}, files };
};
