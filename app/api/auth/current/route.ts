import { createHandler } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { authService } from "@/server/modules/auth/service";

export const GET = createHandler({ roles: ADMIN_ROLES }, async ({ user }) =>
	authService.getCurrentUser(user?.id as string),
);
