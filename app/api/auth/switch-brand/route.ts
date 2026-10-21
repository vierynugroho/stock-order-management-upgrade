import { createHandler } from "@/server/http/handler";
import { SwitchBrandSchema } from "@/server/modules/auth/model";
import { authService } from "@/server/modules/auth/service";

export const POST = createHandler({ auth: true, schema: SwitchBrandSchema }, async ({ user, body }) =>
	authService.switchBrand(user as NonNullable<typeof user>, body.brandId),
);
