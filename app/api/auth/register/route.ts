import { createHandler } from "@/server/http/handler";
import { RegisterSchema } from "@/server/modules/auth/model";
import { authService } from "@/server/modules/auth/service";

export const POST = createHandler({ schema: RegisterSchema }, async ({ body }) => authService.register(body));
