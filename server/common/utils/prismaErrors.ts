// Pengenal error Prisma yang dipetakan ke respons 4xx oleh service.
import { Prisma } from "@prisma/client";

const knownError = (error: unknown, code: string): error is Prisma.PrismaClientKnownRequestError =>
	error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;

/**
 * P2002 (unique constraint). Bila `field` diberikan, hanya cocok bila `meta.target` (daftar kolom/field, atau nama
 * constraint) memuat `field` — agar pelanggaran unik di kolom lain tidak salah dipetakan.
 */
export const isUniqueViolation = (error: unknown, field?: string): boolean => {
	if (!knownError(error, "P2002")) return false;
	if (!field) return true;
	const target = error.meta?.target;
	if (Array.isArray(target)) return target.some((t) => typeof t === "string" && t.includes(field));
	return typeof target === "string" && target.includes(field);
};

/** P2025: baris yang akan di-update/delete tidak ada (mis. terhapus oleh request lain). */
export const isRecordNotFound = (error: unknown): boolean => knownError(error, "P2025");
