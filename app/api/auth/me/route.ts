import { createHandler } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { authService } from "@/server/modules/auth/service";

export const PATCH = createHandler({ roles: ADMIN_ROLES }, async ({ user, body }) =>
	authService.updateUser(user?.id as string, body),
);
