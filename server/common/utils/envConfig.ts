import { z } from "zod/v3";

const envSchema = z.object({
	NODE_ENV: z.enum(["development", "production", "test"]).default("production"),

	HOST: z.string().min(1).default("localhost"),

	DATABASE_POOL_URL: z.string().min(1).optional(),
	DATABASE_POOL_URL_DEV: z.string().min(1).optional(),
	DATABASE_POOL_URL_PROD: z.string().min(1).optional(),

	PORT: z.coerce.number().int().positive().default(8080),

	CORS_ORIGIN: z.string().default("http://localhost:8080,http:/localhost:3000,http://localhost:3001"),

	COMMON_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(1000),

	COMMON_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(1000),

	// AWS CloudCube variables
	CLOUDCUBE_BUCKET: z.string().min(1).optional(),

	CLOUDCUBE_URL: z.string().url().optional(),

	CLOUDCUBE_REGION: z.string().min(1).optional(),

	CLOUDCUBE_ACCESS_KEY: z.string().min(1).optional(),

	CLOUDCUBE_SECRET_KEY: z.string().min(1).optional(),
});

const loadEnv = () => {
	const parsedEnv = envSchema.safeParse(process.env);

	if (!parsedEnv.success) {
		console.error("❌ Invalid environment variables:", parsedEnv.error.format());
		throw new Error("Invalid environment variables");
	}

	const selectedDatabasePoolUrl =
		parsedEnv.data.DATABASE_POOL_URL ||
		(parsedEnv.data.NODE_ENV === "production"
			? parsedEnv.data.DATABASE_POOL_URL_PROD
			: parsedEnv.data.DATABASE_POOL_URL_DEV);

	if (!selectedDatabasePoolUrl) {
		throw new Error(
			"Missing database URL. Set DATABASE_POOL_URL or DATABASE_POOL_URL_PROD/DATABASE_POOL_URL_DEV based on NODE_ENV.",
		);
	}

	return {
		...parsedEnv.data,
		isDevelopment: parsedEnv.data.NODE_ENV === "development",
		isProduction: parsedEnv.data.NODE_ENV === "production",
		isTest: parsedEnv.data.NODE_ENV === "test",
		DATABASE_POOL_URL: selectedDatabasePoolUrl,
	};
};

type Env = ReturnType<typeof loadEnv>;
let cachedEnv: Env | undefined;

// Divalidasi saat pertama kali diakses (bukan saat import) supaya `next build` tidak gagal tanpa env runtime.
export const env = new Proxy({} as Env, {
	get: (_target, key) => {
		cachedEnv ??= loadEnv();
		return cachedEnv[key as keyof Env];
	},
});
