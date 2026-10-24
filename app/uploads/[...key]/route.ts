import { readObject } from "@/server/lib/storage";
import { LOGO_TYPES } from "@/server/modules/upload/service";
import type { NextRequest } from "next/server";

// Menyajikan file storage lewat URL `/uploads/<key>`: driver `local` (direktori di luar public/) dan driver `s3` tanpa
// S3_PUBLIC_URL (server membaca dari bucket, bucket boleh privat). Hanya folder logo (`brands/`, `app/`) dan tipe raster
// logo (png/jpg/webp); header nosniff + CSP sandbox agar file tidak pernah dieksekusi sebagai dokumen aktif.
const ALLOWED_PREFIXES = ["brands/", "app/"];
const CONTENT_TYPES: Record<string, string> = Object.fromEntries(
	Object.entries(LOGO_TYPES).map(([type, ext]) => [ext, type]),
);
CONTENT_TYPES.jpeg = "image/jpeg";

const notFound = () => new Response("Not Found", { status: 404 });

export async function GET(_req: NextRequest, context: { params: Promise<{ key: string[] }> }): Promise<Response> {
	const { key: parts } = await context.params;
	const key = (parts ?? []).join("/");
	if (!ALLOWED_PREFIXES.some((prefix) => key.startsWith(prefix))) return notFound();
	const type = CONTENT_TYPES[key.split(".").pop()?.toLowerCase() ?? ""];
	if (!type) return notFound();
	const file = await readObject(key);
	if (!file) return notFound();
	return new Response(new Uint8Array(file), {
		headers: {
			"Content-Type": type,
			"Content-Length": String(file.length),
			"Cache-Control": "public, max-age=31536000, immutable",
			"X-Content-Type-Options": "nosniff",
			"Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
		},
	});
}
