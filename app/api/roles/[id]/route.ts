import { createHandler } from "@/server/http/handler";
import { RoleIdRequestSchema, UpdateRoleRequestSchema, parseRoleInput } from "@/server/modules/role/model";
import { actorOf, roleService } from "@/server/modules/role/service";

type Params = { id: string };

export const GET = createHandler<Params>({ permission: "role.manage", schema: RoleIdRequestSchema }, async (ctx) =>
	roleService.detail(actorOf(ctx).brandId, ctx.params.id),
);

export const PUT = createHandler<Params>({ permission: "role.manage", schema: UpdateRoleRequestSchema }, async (ctx) =>
	roleService.update(actorOf(ctx), ctx.params.id, parseRoleInput(ctx.body)),
);

export const DELETE = createHandler<Params>({ permission: "role.manage", schema: RoleIdRequestSchema }, async (ctx) =>
	roleService.remove(actorOf(ctx), ctx.params.id),
);
