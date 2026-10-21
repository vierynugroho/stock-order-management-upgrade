import { z } from "zod/v3";

export const commonValidations = {
	id: z
		.string()
		.refine((data) => !Number.isNaN(Number(data)), "ID must be a numeric value")
		.transform(Number)
		.refine((num) => num > 0, "ID must be a positive number"),

	uuid: z.string().uuid({ message: "Invalid UUID format" }),
	// ... other common validations
};
