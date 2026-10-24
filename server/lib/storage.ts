// Penyimpanan file publik (logo brand / aplikasi). Driver dipilih dari env STORAGE_DRIVER:
// - local (default): tulis ke <STORAGE_LOCAL_DIR | storage/uploads>/<key>, URL `/uploads/<key>`. Direktori sengaja DI
//   LUAR public/: file hanya disajikan oleh app/uploads/[...key]/route.ts (dengan header nosniff + CSP), tidak pernah
//   oleh static handler Next.
// - s3: bucket S3-compatible (Cloudflare R2 direkomendasikan: tanpa biaya egress). URL `${S3_PUBLIC_URL}/<key>` bila
//   S3_PUBLIC_URL diisi (mis. custom domain R2); bila kosong URL `/uploads/<key>` dan file diambil server dari bucket
//   (bucket boleh privat, berguna karena *.r2.dev diblokir sebagian ISP).
// Yang disimpan di DB hanya URL hasil putObject.
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { DeleteObjectCommand, GetObjectCommand, NoSuchKey, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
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

type S3Config = { client: S3Client; bucket: string; publicUrl: string | null };

const s3Config = (config: StorageEnv): S3Config => {
	const missing = (["S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"] as const).filter((k) => !config[k]);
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
		publicUrl: config.S3_PUBLIC_URL ? config.S3_PUBLIC_URL.replace(/\/+$/, "") : null,
	};
};

/** URL publik untuk `key`: base S3_PUBLIC_URL bila ada, selain itu `/uploads/<key>` (disajikan app/uploads/[...key]). */
export const publicUrlFor = (publicUrl: string | null, key: string): string =>
	publicUrl ? `${publicUrl}/${key}` : `${LOCAL_URL_PREFIX}${key}`;

/** Key dari URL hasil putObject (base S3_PUBLIC_URL atau `/uploads/`); null bila bukan milik storage ini. */
const keyFromUrl = (publicUrl: string | null, url: string): string | null => {
	const prefix = publicUrl && url.startsWith(`${publicUrl}/`) ? `${publicUrl}/` : url.startsWith(LOCAL_URL_PREFIX) ? LOCAL_URL_PREFIX : null;
	if (!prefix) return null;
	const key = decodeURIComponent(url.slice(prefix.length));
	return isSafeKey(key) ? key : null;
};

/** Base URL publik driver aktif (null = URL `/uploads/<key>`), tanpa membuat client S3. */
const activePublicUrl = (config: StorageEnv): string | null =>
	config.STORAGE_DRIVER === "s3" && config.S3_PUBLIC_URL ? config.S3_PUBLIC_URL.replace(/\/+$/, "") : null;

/** Key storage dari URL hasil putObject driver aktif; null bila URL bukan milik storage ini (mis. ImageKit). */
export const managedKey = (url: string | null | undefined): string | null => {
	if (!url) return null;
	try {
		return keyFromUrl(activePublicUrl(loadStorageEnv()), url);
	} catch {
		return null;
	}
};

/**
 * Hapus banyak file sekaligus (paralel) untuk pembersihan setelah data diganti/dihapus. Null/kosong, duplikat, URL
 * yang bukan milik storage aktif, dan key di luar `prefix` (bila diisi) diabaikan. Tidak pernah melempar: kegagalan
 * dicatat saja, karena operasi data yang sudah sukses tidak boleh gagal hanya karena file lama tidak terhapus.
 */
export async function deleteObjects(
	urls: readonly (string | null | undefined)[],
	options: { prefix?: string } = {},
): Promise<void> {
	const targets = [...new Set(urls.filter((url): url is string => Boolean(url)))].filter((url) => {
		const key = managedKey(url);
		return key !== null && (!options.prefix || key.startsWith(options.prefix));
	});
	const results = await Promise.allSettled(targets.map((url) => deleteObject(url)));
	results.forEach((result, i) => {
		if (result.status === "rejected") console.error(`Gagal menghapus file storage ${targets[i]}:`, result.reason);
	});
}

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
		return publicUrlFor(s3.publicUrl, key);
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
		const key = keyFromUrl(s3.publicUrl, url);
		if (!key) return;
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

/** Baca file untuk route /uploads/[...key] dari driver aktif; null bila key tidak aman atau file tidak ada. */
export async function readObject(key: string): Promise<Buffer | null> {
	const config = loadStorageEnv();
	if (config.STORAGE_DRIVER === "s3") {
		if (!isSafeKey(key)) return null;
		const s3 = s3Config(config);
		try {
			const res = await s3.client.send(new GetObjectCommand({ Bucket: s3.bucket, Key: key }));
			return res.Body ? Buffer.from(await res.Body.transformToByteArray()) : null;
		} catch (error) {
			if (error instanceof NoSuchKey || (error as { name?: string }).name === "NoSuchKey") return null;
			throw error;
		}
	}
	return readLocalObject(key);
}

/** Baca file driver local; null bila key tidak aman atau file tidak ada. */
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
