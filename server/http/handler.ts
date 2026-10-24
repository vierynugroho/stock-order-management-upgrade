import { ServiceResponse } from "@/server/common/models/serviceResponse";
import { type BrandAccess, resolveAccess } from "@/server/rbac/access";
import type { PermissionCode } from "@/server/rbac/catalog";
import { StatusCodes } from "http-status-codes";
import type { NextRequest } from "next/server";
import type { ZodError, ZodSchema } from "zod/v3";
import { type AuthUser, authenticate } from "./auth";
import { runWithContext } from "./context";
import { type ParsedQuery, type UploadedFiles, parseBody, parseNestedBody, parseQuery } from "./request";

type Params = Record<string, string>;

export interface HandlerContext<P extends Params = Params> {
	req: NextRequest;
	params: P;
	query: ParsedQuery;
	// body mentah dari request, sama seperti req.body di Express
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	body: any;
	files: UploadedFiles;
	user?: AuthUser;
	// Brand aktif yang sudah diverifikasi (null = tanpa brand / route tanpa auth). Sama dengan brandId konteks.
	brandId: string | null;
	access: BrandAccess | null;
}

/**
 * Brand aktif dari konteks handler. Route ber-`permission` dijamin punya brand; melempar bila dipanggil dari
 * route tanpa guard itu (kesalahan pemrograman → 500).
 */
export const requireBrand = (ctx: Pick<HandlerContext, "brandId">): string => {
	if (!ctx.brandId) throw new Error("Route ini wajib memakai guard permission (brand aktif)");
	return ctx.brandId;
};

/** Akses brand aktif (brand, role, permission) dari konteks handler; sama seperti requireBrand, wajib `permission`. */
export const requireAccess = (ctx: Pick<HandlerContext, "access">): BrandAccess => {
	if (!ctx.access) throw new Error("Route ini wajib memakai guard permission (brand aktif)");
	return ctx.access;
};

type Guard<P extends Params> = (ctx: HandlerContext<P>) => Promise<ServiceResponse<unknown> | null>;

interface HandlerOptions<P extends Params> {
	// Cukup login (mis. auth/current). Brand aktif bersifat opsional; bila ada dan valid, `access` terisi.
	auth?: true;
	// Wajib login + brand aktif + keanggotaan + kode permission ini (array = cukup salah satu).
	permission?: PermissionCode | PermissionCode[];
	// Wajib login sebagai platform admin.
	platformAdmin?: true;
	// Pengganti validateRequest(schema), divalidasi terhadap { body, query, params }
	schema?: ZodSchema;
	// Pengganti parseNestedBody untuk form-data dengan key bersarang
	nestedBody?: boolean;
	// Pemeriksaan tambahan sebelum validasi, mis. validateStock
	guards?: Guard<P>[];
	// Batas ukuran body (byte), diperiksa SEBELUM body dibaca: tanpa Content-Length atau melebihi batas → 413; body
	// yang ternyata lebih besar dari klaimnya juga dihentikan saat dibaca (413). Untuk endpoint upload.
	maxBodyBytes?: number;
}

type HandlerResult = ServiceResponse<unknown> | Response;

export const json = (serviceResponse: ServiceResponse<unknown>) =>
	Response.json(serviceResponse, { status: serviceResponse.statusCode });

const formatValidationError = (err: unknown) => {
	if ((err as ZodError).errors) {
		return (err as ZodError).errors.map((error) => ({
			...error,
			path: error.path.join("."),
		}));
	}
	return err;
};

const payloadTooLarge = (maxBytes: number) =>
	ServiceResponse.failure(
		`Ukuran request maksimal ${Math.floor(maxBytes / 1024)} KB (Content-Length wajib)`,
		null,
		StatusCodes.REQUEST_TOO_LONG,
	);

class BodyTooLargeError extends Error {}

/** Baca body maksimal `maxBytes` byte; melempar BodyTooLargeError bila lebih. */
const readLimited = async (req: Request, maxBytes: number): Promise<Uint8Array<ArrayBuffer>> => {
	const chunks: Uint8Array[] = [];
	let total = 0;
	if (req.body) {
		const reader = req.body.getReader();
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			total += value.byteLength;
			if (total > maxBytes) {
				await reader.cancel().catch(() => undefined);
				throw new BodyTooLargeError();
			}
			chunks.push(value);
		}
	}
	const out = new Uint8Array(new ArrayBuffer(total));
	let offset = 0;
	for (const chunk of chunks) {
		out.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return out;
};

const noActiveBrand = () => ServiceResponse.failure("Brand aktif belum dipilih", null, StatusCodes.FORBIDDEN);
export const missingPermission = (required: PermissionCode | PermissionCode[]) =>
	ServiceResponse.failure(
		`Forbidden - tidak memiliki izin ${Array.isArray(required) ? required.join(" atau ") : required}`,
		null,
		StatusCodes.FORBIDDEN,
	);

/** true bila `granted` memuat kode `required` (array: salah satunya). */
const hasPermission = (granted: readonly string[], required: PermissionCode | PermissionCode[]) =>
	Array.isArray(required) ? required.some((code) => granted.includes(code)) : granted.includes(required);

export const createHandler = <P extends Params = Params>(
	options: HandlerOptions<P>,
	handle: (ctx: HandlerContext<P>) => Promise<HandlerResult>,
) => {
	return async (req: NextRequest, context: { params: Promise<P> }): Promise<Response> => {
		try {
			const params = ((await context?.params) ?? {}) as P;
			const query = parseQuery(req.nextUrl.searchParams);

			const maxBytes = options.maxBodyBytes;
			if (maxBytes !== undefined) {
				const declared = req.headers.get("content-length");
				if (declared === null || !/^\d+$/.test(declared) || Number(declared) > maxBytes) {
					return json(payloadTooLarge(maxBytes));
				}
			}

			const needsBrand = Boolean(options.permission);
			const needsAuth = needsBrand || Boolean(options.auth || options.platformAdmin);

			let user: AuthUser | undefined;
			let access: BrandAccess | null = null;
			if (needsAuth) {
				const auth = await authenticate(req);
				if (auth.error) return json(auth.error);
				user = auth.user;

				if (needsBrand) {
					if (!user.activeBrandId) return json(noActiveBrand());
					access = await resolveAccess(user, user.activeBrandId);
					if (!access) return json(noActiveBrand());
					if (options.permission && !hasPermission(access.permissions, options.permission)) {
						return json(missingPermission(options.permission));
					}
				} else if (user.activeBrandId) {
					access = await resolveAccess(user, user.activeBrandId);
				}

				if (options.platformAdmin && !user.isPlatformAdmin) {
					return json(ServiceResponse.failure("Forbidden - hanya platform admin", null, StatusCodes.FORBIDDEN));
				}
			}

			const brandId = access?.brand.id ?? null;
			const run = async (): Promise<Response> => {
				let source: Request = req;
				if (maxBytes !== undefined) {
					try {
						const bytes = await readLimited(req, maxBytes);
						source = new Request(req.url, { method: req.method, headers: req.headers, body: bytes });
					} catch (error) {
						if (error instanceof BodyTooLargeError) return json(payloadTooLarge(maxBytes));
						throw error;
					}
				}
				const parsed = await parseBody(source);
				const body = options.nestedBody ? parseNestedBody(parsed.body) : parsed.body;
				const ctx: HandlerContext<P> = { req, params, query, body, files: parsed.files, user, brandId, access };

				for (const guard of options.guards ?? []) {
					const failure = await guard(ctx);
					if (failure) return json(failure);
				}

				if (options.schema) {
					try {
						await options.schema.parseAsync({ body, query, params });
					} catch (err) {
						return json(
							ServiceResponse.failure("Validation Error", formatValidationError(err), StatusCodes.BAD_REQUEST),
						);
					}
				}

				const result = await handle(ctx);
				return result instanceof Response ? result : json(result);
			};

			// Semua yang bisa menyentuh DB (body, guard, schema, handler) berjalan di dalam konteks request agar
			// Prisma ter-scope ke brand aktif. Route tanpa auth (health-check, login) berjalan tanpa konteks.
			return user ? await runWithContext({ userId: user.id, brandId }, run) : await run();
		} catch (error) {
			console.error(error);
			return json(
				ServiceResponse.failure("Internal Server Error", String(error), StatusCodes.INTERNAL_SERVER_ERROR),
			);
		}
	};
};

// Pengganti controller export Excel: kirim buffer sebagai file, atau JSON jika gagal.
export const excelResponse = (
	serviceResponse: ServiceResponse<{ buffer: Buffer; fileName: string } | unknown>,
): HandlerResult => {
	const file = serviceResponse.responseObject;
	if (serviceResponse.success && file && typeof file === "object" && "buffer" in file) {
		const { buffer, fileName } = file as { buffer: Buffer; fileName: string };
		return new Response(new Uint8Array(buffer), {
			status: serviceResponse.statusCode,
			headers: {
				"Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
				"Content-Disposition": `attachment; filename=${fileName}`,
			},
		});
	}
	return serviceResponse;
};

export const fileNotFound = () => ServiceResponse.failure("File tidak ditemukan", null, StatusCodes.BAD_REQUEST);
