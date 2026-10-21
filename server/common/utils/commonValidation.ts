import { z } from "zod/v3";

/** UUID (format 8-4-4-4-12, tanpa memeriksa versi) — untuk memvalidasi id sebelum dipakai di query Prisma. */
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const commonValidations = {
	id: z
		.string()
		.refine((data) => !Number.isNaN(Number(data)), "ID must be a numeric value")
		.transform(Number)
		.refine((num) => num > 0, "ID must be a positive number"),

	uuid: z.string().uuid({ message: "Invalid UUID format" }),
	// ... other common validations
};
