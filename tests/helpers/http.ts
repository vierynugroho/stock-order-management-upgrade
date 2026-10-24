// Helper HTTP untuk test: memanggil route handler Next.js secara langsung dengan NextRequest asli dan
// `{ params: Promise }` — jalur yang sama dengan yang dipakai Next saat runtime.
import "./testEnv";
import { NextRequest } from "next/server";
import { POST as loginRoute } from "../../app/api/auth/login/route";
import { POST as switchBrandRoute } from "../../app/api/auth/switch-brand/route";
import { signToken } from "../../server/http/auth";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type RouteHandler = (req: NextRequest, context: { params: Promise<any> }) => Response | Promise<Response>;

export type CallOptions = {
  method?: string;
  url?: string;
  token?: string;
  json?: unknown;
  form?: FormData;
  params?: Record<string, string>;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function call(handler: RouteHandler, opts: CallOptions = {}): Promise<{ status: number; body: any }> {
  const method = opts.method ?? (opts.json !== undefined || opts.form ? "POST" : "GET");
  const url = new URL(opts.url ?? "/api/test", "http://localhost:3000");
  const headers = new Headers();
  if (opts.token) headers.set("authorization", `Bearer ${opts.token}`);

  let body: BodyInit | undefined;
  if (opts.form) {
    // Serialisasi seperti browser: content-type multipart beserta boundary dan Content-Length (createHandler
    // `maxBodyBytes` mewajibkannya).
    const encoded = new Response(opts.form);
    const bytes = new Uint8Array(await encoded.arrayBuffer());
    headers.set("content-type", encoded.headers.get("content-type") as string);
    headers.set("content-length", String(bytes.length));
    body = bytes;
  } else if (opts.json !== undefined) {
    // Seperti browser: Content-Length selalu ada (route ber-`maxBodyBytes`, mis. produk, mewajibkannya).
    const bytes = new TextEncoder().encode(JSON.stringify(opts.json));
    headers.set("content-type", "application/json");
    headers.set("content-length", String(bytes.length));
    body = bytes;
  }

  const req = new NextRequest(url, { method, headers, body });
  const res = await handler(req, { params: Promise.resolve(opts.params ?? {}) });
  const text = await res.text();
  let parsed: unknown = text;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    // bukan JSON (mis. file excel) — kembalikan teks mentah
  }
  return { status: res.status, body: parsed };
}

/** Login lewat route `POST /api/auth/login` dan kembalikan token. */
export async function loginAs(email: string, password: string): Promise<string> {
  const res = await call(loginRoute, { url: "/api/auth/login", json: { email, password } });
  if (res.status !== 200) throw new Error(`login ${email} gagal: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.responseObject.token as string;
}

/** Terbitkan token langsung (tanpa login) untuk user & brand aktif tertentu. */
export function tokenFor(userId: string, activeBrandId: string | null): string {
  return signToken({ id: userId, activeBrandId });
}

/**
 * Login lalu pindah ke brand `brandId` lewat `POST /api/auth/switch-brand` (mis. Superadmin, yang selalu mulai di
 * mode Global tanpa brand).
 */
export async function loginToBrand(email: string, password: string, brandId: string): Promise<string> {
  const token = await loginAs(email, password);
  const res = await call(switchBrandRoute, { url: "/api/auth/switch-brand", token, json: { brandId } });
  if (res.status !== 200) throw new Error(`switch-brand ${email} gagal: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.responseObject.token as string;
}
