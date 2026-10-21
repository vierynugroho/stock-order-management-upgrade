import { createHandler } from "@/server/http/handler";
import { CreateRoleRequestSchema, parseRoleInput } from "@/server/modules/role/model";
import { actorOf, roleService } from "@/server/modules/role/service";

export const GET = createHandler({ permission: "role.manage" }, async (ctx) => roleService.list(actorOf(ctx).brandId));

export const POST = createHandler({ permission: "role.manage", schema: CreateRoleRequestSchema }, async (ctx) =>
	roleService.create(actorOf(ctx), parseRoleInput(ctx.body)),
);
