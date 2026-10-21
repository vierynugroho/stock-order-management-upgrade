import { createHandler } from "@/server/http/handler";
import { ChangeMemberRoleRequestSchema, RemoveMemberRequestSchema, parseChangeRoleInput } from "@/server/modules/member/model";
import { memberService } from "@/server/modules/member/service";
import { actorOf } from "@/server/modules/role/service";

type Params = { userId: string };

export const PUT = createHandler<Params>(
	{ permission: "user.invite", schema: ChangeMemberRoleRequestSchema },
	async (ctx) => memberService.changeRole(actorOf(ctx), ctx.params.userId, parseChangeRoleInput(ctx.body).roleId),
);

export const DELETE = createHandler<Params>(
	{ permission: "user.invite", schema: RemoveMemberRequestSchema },
	async (ctx) => memberService.remove(actorOf(ctx), ctx.params.userId),
);
