// Penyimpanan file publik (logo brand / aplikasi). Driver dipilih dari env STORAGE_DRIVER:
// - local (default): tulis ke <STORAGE_LOCAL_DIR | storage/uploads>/<key>, URL `/uploads/<key>`. Direktori sengaja DI
//   LUAR public/: file hanya disajikan oleh app/uploads/[...key]/route.ts (dengan header nosniff + CSP), tidak pernah
//   oleh static handler Next.
// - s3: bucket S3-compatible (Cloudflare R2 direkomendasikan: tanpa biaya egress), URL `${S3_PUBLIC_URL}/<key>`.
// Yang disimpan di DB hanya URL hasil putObject.
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { type StorageEnv, loadStorageEnv } from "@/server/common/utils/envConfig";

export interface PutObjectInput {
	key: string;
	body: Buffer;
	contentType: string;
}

export const LOCAL_URL_PREFIX = "/uploads/";

// Segmen huruf/angka/titik/strip/garis bawah dipisah "/", tanpa segmen "." / "..", tanpa "/" di awal/akhir.
const SEGMENT_RE = /^[A-Za-z0-9_\-.]+$/;

/** true bila `key` aman dipakai sebagai path relatif (tidak bisa keluar dari direktori/bucket). */
export const isSafeKey = (key: string): boolean => {
	if (!key || key.length > 512) return false;
	return key.split("/").every((segment) => SEGMENT_RE.test(segment) && segment !== "." && segment !== "..");
};

const assertSafeKey = (key: string) => {
	if (!isSafeKey(key)) throw new Error(`Storage key tidak valid: ${JSON.stringify(key)}`);
};

const localRoot = (config: StorageEnv) => resolve(config.STORAGE_LOCAL_DIR ?? join(process.cwd(), "storage", "uploads"));

/** Path file local untuk `key`; null bila key tidak aman. */
const localPathFor = (config: StorageEnv, key: string): string | null => {
	if (!isSafeKey(key)) return null;
	const root = localRoot(config);
	const path = resolve(root, key);
	return path.startsWith(root + sep) ? path : null;
};

type S3Config = { client: S3Client; bucket: string; publicUrl: string };

const s3Config = (config: StorageEnv): S3Config => {
	const missing = (["S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "S3_PUBLIC_URL"] as const).filter((k) => !config[k]);
	if (missing.length) throw new Error(`Storage s3 belum dikonfigurasi: ${missing.join(", ")} wajib diisi`);
	return {
		client: new S3Client({
			region: config.S3_REGION,
			endpoint: config.S3_ENDPOINT,
			// R2/MinIO memakai endpoint kustom; path-style didukung keduanya.
			forcePathStyle: Boolean(config.S3_ENDPOINT),
			credentials: { accessKeyId: config.S3_ACCESS_KEY_ID as string, secretAccessKey: config.S3_SECRET_ACCESS_KEY as string },
		}),
		bucket: config.S3_BUCKET as string,
		publicUrl: (config.S3_PUBLIC_URL as string).replace(/\/+$/, ""),
	};
};

/** Simpan `body` di `key` dan kembalikan URL publiknya. */
export async function putObject({ key, body, contentType }: PutObjectInput): Promise<string> {
	assertSafeKey(key);
	const config = loadStorageEnv();
	if (config.STORAGE_DRIVER === "s3") {
		const s3 = s3Config(config);
		await s3.client.send(
			new PutObjectCommand({
				Bucket: s3.bucket,
				Key: key,
				Body: body,
				ContentType: contentType,
				// Key selalu unik (timestamp), jadi aman di-cache lama.
				CacheControl: "public, max-age=31536000, immutable",
			}),
		);
		return `${s3.publicUrl}/${key}`;
	}
	const path = localPathFor(config, key) as string;
	await mkdir(dirname(path), { recursive: true });
	await writeFile(path, body);
	return `${LOCAL_URL_PREFIX}${key}`;
}

/** Hapus file berdasarkan URL hasil putObject. URL yang bukan milik driver aktif / file yang tidak ada diabaikan. */
export async function deleteObject(url: string): Promise<void> {
	const config = loadStorageEnv();
	if (config.STORAGE_DRIVER === "s3") {
		const s3 = s3Config(config);
		if (!url.startsWith(`${s3.publicUrl}/`)) return;
		const key = decodeURIComponent(url.slice(s3.publicUrl.length + 1));
		if (!isSafeKey(key)) return;
		await s3.client.send(new DeleteObjectCommand({ Bucket: s3.bucket, Key: key }));
		return;
	}
	if (!url.startsWith(LOCAL_URL_PREFIX)) return;
	const path = localPathFor(config, url.slice(LOCAL_URL_PREFIX.length));
	if (!path) return;
	await unlink(path).catch((error: NodeJS.ErrnoException) => {
		if (error.code !== "ENOENT") throw error;
	});
}

/** Baca file driver local (untuk route /uploads/[...key]); null bila key tidak aman atau file tidak ada. */
export async function readLocalObject(key: string): Promise<Buffer | null> {
	const path = localPathFor(loadStorageEnv(), key);
	if (!path) return null;
	try {
		return await readFile(path);
	} catch (error) {
		const code = (error as NodeJS.ErrnoException).code;
		if (code === "ENOENT" || code === "EISDIR" || code === "ENOTDIR") return null;
		throw error;
	}
}
