import { z } from "zod/v3";

// Variabel opsional yang ditulis kosong di .env (`KEY=""`) dianggap tidak diisi.
const optional = <T extends z.ZodTypeAny>(schema: T) =>
	z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

const envSchema = z.object({
	NODE_ENV: z.enum(["development", "production", "test"]).default("production"),

	HOST: z.string().min(1).default("localhost"),

	DATABASE_POOL_URL: optional(z.string().min(1)),
	DATABASE_POOL_URL_DEV: optional(z.string().min(1)),
	DATABASE_POOL_URL_PROD: optional(z.string().min(1)),

	PORT: z.coerce.number().int().positive().default(8080),

	CORS_ORIGIN: z.string().default("http://localhost:8080,http:/localhost:3000,http://localhost:3001"),

	COMMON_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(1000),

	COMMON_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(1000),

	// AWS CloudCube variables
	CLOUDCUBE_BUCKET: optional(z.string().min(1)),

	CLOUDCUBE_URL: optional(z.string().url()),

	CLOUDCUBE_REGION: optional(z.string().min(1)),

	CLOUDCUBE_ACCESS_KEY: optional(z.string().min(1)),

	CLOUDCUBE_SECRET_KEY: optional(z.string().min(1)),
});

// Storage file (logo, dst.): `local` (default, tulis ke storage/uploads) atau `s3` (S3-compatible: Cloudflare R2, MinIO,
// AWS S3). Dibaca ulang setiap dipakai (tidak di-cache) dan tidak bergantung pada env database.
const storageEnvSchema = z.object({
	STORAGE_DRIVER: optional(z.enum(["local", "s3"])).transform((v) => v ?? "local"),
	// Direktori driver local (default <cwd>/storage/uploads, di luar public/); dipakai test untuk direktori sementara.
	STORAGE_LOCAL_DIR: optional(z.string().min(1)),
	// Endpoint S3-compatible (R2: https://<account-id>.r2.cloudflarestorage.com); kosong = AWS S3.
	S3_ENDPOINT: optional(z.string().url()),
	S3_REGION: optional(z.string().min(1)).transform((v) => v ?? "auto"),
	S3_BUCKET: optional(z.string().min(1)),
	S3_ACCESS_KEY_ID: optional(z.string().min(1)),
	S3_SECRET_ACCESS_KEY: optional(z.string().min(1)),
	// Base URL publik bucket (R2: domain kustom / https://pub-xxx.r2.dev) untuk menyusun URL file.
	S3_PUBLIC_URL: optional(z.string().url()),
});

export type StorageEnv = z.infer<typeof storageEnvSchema>;

export const loadStorageEnv = (source: Record<string, string | undefined> = process.env): StorageEnv => {
	const parsed = storageEnvSchema.safeParse(source);
	if (!parsed.success) {
		throw new Error(`Konfigurasi storage tidak valid: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`);
	}
	return parsed.data;
};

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
