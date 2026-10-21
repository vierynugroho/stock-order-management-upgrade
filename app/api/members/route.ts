import { createHandler } from "@/server/http/handler";
import { AddMemberRequestSchema, parseAddMemberInput } from "@/server/modules/member/model";
import { memberService } from "@/server/modules/member/service";
import { actorOf } from "@/server/modules/role/service";

export const GET = createHandler({ permission: "user.invite" }, async (ctx) => memberService.list(actorOf(ctx).brandId));

export const POST = createHandler({ permission: "user.invite", schema: AddMemberRequestSchema }, async (ctx) =>
	memberService.add(actorOf(ctx), parseAddMemberInput(ctx.body)),
);
