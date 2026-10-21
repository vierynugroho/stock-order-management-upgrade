import { createHandler } from "@/server/http/handler";
import { SUPERADMIN_ROLES } from "@/server/http/roles";
import { DeleteCategoryRequestSchema, GetCategoryRequestSchema, UpdateCategoryRequestSchema } from "@/server/modules/category/categoryModel";
import { categoryService } from "@/server/modules/category/categoryService";

type Params = { id: string };

export const GET = createHandler<Params>({ roles: SUPERADMIN_ROLES, schema: GetCategoryRequestSchema }, async ({ params }) =>
	categoryService.Detail(params.id),
);

export const PUT = createHandler<Params>({ roles: SUPERADMIN_ROLES, schema: UpdateCategoryRequestSchema }, async ({ params, body }) =>
	categoryService.Update(body, params.id),
);

export const DELETE = createHandler<Params>({ roles: SUPERADMIN_ROLES, schema: DeleteCategoryRequestSchema }, async ({ params }) =>
	categoryService.Delete(params.id),
);
