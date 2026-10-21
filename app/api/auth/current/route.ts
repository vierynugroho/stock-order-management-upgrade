import { createHandler } from "@/server/http/handler";
import { authService } from "@/server/modules/auth/service";

export const GET = createHandler({ auth: true }, async ({ user, access }) =>
	authService.getCurrentUser(user as NonNullable<typeof user>, access),
);
