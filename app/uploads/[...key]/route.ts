import { readLocalObject } from "@/server/lib/storage";
import { LOGO_TYPES } from "@/server/modules/upload/service";
import type { NextRequest } from "next/server";

// Menyajikan file driver storage `local` (URL `/uploads/<key>`). Dibutuhkan karena `next start` hanya menyajikan isi
// public/ yang sudah ada saat build, dan direktori local sengaja di luar public/. Hanya tipe raster logo (png/jpg/webp);
// header nosniff + CSP sandbox agar file tidak pernah dieksekusi sebagai dokumen aktif.
const CONTENT_TYPES: Record<string, string> = Object.fromEntries(
	Object.entries(LOGO_TYPES).map(([type, ext]) => [ext, type]),
);
CONTENT_TYPES.jpeg = "image/jpeg";

const notFound = () => new Response("Not Found", { status: 404 });

export async function GET(_req: NextRequest, context: { params: Promise<{ key: string[] }> }): Promise<Response> {
	const { key: parts } = await context.params;
	const key = (parts ?? []).join("/");
	const type = CONTENT_TYPES[key.split(".").pop()?.toLowerCase() ?? ""];
	if (!type) return notFound();
	const file = await readLocalObject(key);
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
