import { createHandler } from "@/server/http/handler";
import { roleService } from "@/server/modules/role/service";

export const GET = createHandler({ permission: "role.manage" }, async () => roleService.listPermissions());
