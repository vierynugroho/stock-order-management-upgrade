import { ServiceResponse } from "@/server/common/models/serviceResponse";
import type { Roles } from "@prisma/client";
import { StatusCodes } from "http-status-codes";
import type { NextRequest } from "next/server";
import type { ZodError, ZodSchema } from "zod/v3";
import { type AuthUser, authenticate, authorizeRoles } from "./auth";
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
}

type Guard<P extends Params> = (ctx: HandlerContext<P>) => Promise<ServiceResponse<unknown> | null>;

interface HandlerOptions<P extends Params> {
	// Pengganti authenticate + authorizeRoles([...])
	roles?: Roles[];
	// Pengganti validateRequest(schema), divalidasi terhadap { body, query, params }
	schema?: ZodSchema;
	// Pengganti parseNestedBody untuk form-data dengan key bersarang
	nestedBody?: boolean;
	// Pemeriksaan tambahan sebelum validasi, mis. validateStock
	guards?: Guard<P>[];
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

export const createHandler = <P extends Params = Params>(
	options: HandlerOptions<P>,
	handle: (ctx: HandlerContext<P>) => Promise<HandlerResult>,
) => {
	return async (req: NextRequest, context: { params: Promise<P> }): Promise<Response> => {
		try {
			const params = ((await context?.params) ?? {}) as P;
			const query = parseQuery(req.nextUrl.searchParams);

			let user: AuthUser | undefined;
			if (options.roles) {
				const auth = await authenticate(req);
				if (auth.error) return json(auth.error);
				const forbidden = authorizeRoles(auth.user, options.roles);
				if (forbidden) return json(forbidden);
				user = auth.user;
			}

			const parsed = await parseBody(req);
			const body = options.nestedBody ? parseNestedBody(parsed.body) : parsed.body;
			const ctx: HandlerContext<P> = { req, params, query, body, files: parsed.files, user };

			for (const guard of options.guards ?? []) {
				const failure = await guard(ctx);
				if (failure) return json(failure);
			}

			if (options.schema) {
				try {
					await options.schema.parseAsync({ body, query, params });
				} catch (err) {
					return json(ServiceResponse.failure("Validation Error", formatValidationError(err), StatusCodes.BAD_REQUEST));
				}
			}

			const result = await handle(ctx);
			return result instanceof Response ? result : json(result);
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
