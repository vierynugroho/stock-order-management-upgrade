import { ServiceResponse } from "@/server/common/models/serviceResponse";
import { basePrisma } from "@/server/config/prisma";
import { StatusCodes } from "http-status-codes";
import jwt from "jsonwebtoken";

export interface AuthUser {
	id: string;
	fullname: string;
	email: string;
	isPlatformAdmin: boolean;
	activeBrandId: string | null;
}

export type AuthResult = { user: AuthUser; error?: never } | { user?: never; error: ServiceResponse<null> };

export type TokenPayload = { id: string; activeBrandId: string | null };

const jwtSecret = () => process.env.JWT_SECRET || "secret";

/** Terbitkan JWT `{ id, activeBrandId }` (masa berlaku 1 hari). Permission tidak disematkan di token. */
export const signToken = (payload: TokenPayload): string =>
	jwt.sign({ id: payload.id, activeBrandId: payload.activeBrandId }, jwtSecret(), { expiresIn: "1d" });

const invalidToken = (): AuthResult => ({
	error: ServiceResponse.failure("Unauthorized - Token tidak valid", null, StatusCodes.UNAUTHORIZED),
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Port dari middleware authenticate. Token format lama `{ id }` tetap valid dengan activeBrandId = null.
export const authenticate = async (req: Request): Promise<AuthResult> => {
	const authHeader = req.headers.get("authorization");

	if (!authHeader || !authHeader.startsWith("Bearer ")) {
		return {
			error: ServiceResponse.failure("Unauthorized - Token tidak tersedia", null, StatusCodes.UNAUTHORIZED),
		};
	}

	const token = authHeader.split(" ")[1];

	let decoded: { id?: unknown; activeBrandId?: unknown };
	try {
		decoded = jwt.verify(token, jwtSecret()) as typeof decoded;
	} catch (error) {
		if (error instanceof jwt.TokenExpiredError) {
			return {
				error: ServiceResponse.failure("Unauthorized - Token telah kadaluarsa", null, StatusCodes.UNAUTHORIZED),
			};
		}
		if (error instanceof jwt.JsonWebTokenError) return invalidToken();
		throw error;
	}

	// id bukan uuid akan membuat Prisma melempar error (500); perlakukan sebagai token tidak valid.
	if (typeof decoded?.id !== "string" || !UUID_RE.test(decoded.id)) return invalidToken();

	const user = await basePrisma().user.findUnique({
		where: { id: decoded.id },
		select: { id: true, email: true, fullname: true, isPlatformAdmin: true },
	});

	if (!user) {
		return { error: ServiceResponse.failure("User tidak ditemukan", null, StatusCodes.NOT_FOUND) };
	}

	return {
		user: {
			id: user.id,
			email: user.email || "",
			fullname: user.fullname || "",
			isPlatformAdmin: user.isPlatformAdmin,
			activeBrandId: typeof decoded.activeBrandId === "string" ? decoded.activeBrandId : null,
		},
	};
};
