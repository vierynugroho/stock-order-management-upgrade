import { createHandler } from "@/server/http/handler";
import { LoginSchema } from "@/server/modules/auth/model";
import { authService } from "@/server/modules/auth/service";

export const POST = createHandler({ schema: LoginSchema }, async ({ body }) => authService.login(body));
