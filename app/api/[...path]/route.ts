import type { NextRequest } from "next/server";

const notFound = (req: NextRequest) =>
	Response.json(
		{
			status: "error",
			message: "Route not found",
			path: req.nextUrl.pathname,
		},
		{ status: 404 },
	);

export const GET = notFound;
export const POST = notFound;
export const PUT = notFound;
export const PATCH = notFound;
export const DELETE = notFound;
