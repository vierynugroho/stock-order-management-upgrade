import { ServiceResponse } from "@/server/common/models/serviceResponse";
import { prismaClient } from "@/server/config/prisma";
import type { Roles } from "@prisma/client";
import { StatusCodes } from "http-status-codes";
import jwt from "jsonwebtoken";

export interface AuthUser {
	id: string;
	fullname: string;
	email: string;
	role: Roles;
}

export type AuthResult = { user: AuthUser; error?: never } | { user?: never; error: ServiceResponse<null> };

// Port dari middleware authenticate.
export const authenticate = async (req: Request): Promise<AuthResult> => {
	const authHeader = req.headers.get("authorization");

	if (!authHeader || !authHeader.startsWith("Bearer ")) {
		return {
			error: ServiceResponse.failure("Unauthorized - Token tidak tersedia", null, StatusCodes.UNAUTHORIZED),
		};
	}

	const token = authHeader.split(" ")[1];

	try {
		const decoded = jwt.verify(token, process.env.JWT_SECRET || "secret") as { id: string; role: Roles };

		const user = await prismaClient().user.findUnique({
			where: { id: decoded.id },
			select: {
				id: true,
				email: true,
				fullname: true,
				role: true,
			},
		});

		if (!user) {
			return { error: ServiceResponse.failure("User tidak ditemukan", null, StatusCodes.NOT_FOUND) };
		}

		return {
			user: {
				id: user.id,
				email: user.email || "",
				fullname: user.fullname || "",
				role: user.role as Roles,
			},
		};
	} catch (error) {
		if (error instanceof jwt.TokenExpiredError) {
			return {
				error: ServiceResponse.failure("Unauthorized - Token telah kadaluarsa", null, StatusCodes.UNAUTHORIZED),
			};
		}
		if (error instanceof jwt.JsonWebTokenError) {
			return { error: ServiceResponse.failure("Unauthorized - Token tidak valid", null, StatusCodes.UNAUTHORIZED) };
		}
		throw error;
	}
};

// Port dari middleware authorizeRoles. Sama seperti versi Express, saat ini hanya memastikan user punya role;
// daftar allowedRoles belum dicocokkan.
export const authorizeRoles = (user: AuthUser, _allowedRoles: Roles[]): ServiceResponse<null> | null => {
	if (!user.role) {
		return ServiceResponse.failure("Unauthorized - Role tidak tersedia", null, StatusCodes.UNAUTHORIZED);
	}
	return null;
};
