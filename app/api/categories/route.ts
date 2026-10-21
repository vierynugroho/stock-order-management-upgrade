import { createHandler } from "@/server/http/handler";
import { SUPERADMIN_ROLES } from "@/server/http/roles";
import { CreateCategoryRequestSchema } from "@/server/modules/category/categoryModel";
import { categoryService } from "@/server/modules/category/categoryService";

export const GET = createHandler({ roles: SUPERADMIN_ROLES }, async () => categoryService.GetAll());

export const POST = createHandler({ roles: SUPERADMIN_ROLES, schema: CreateCategoryRequestSchema }, async ({ body }) =>
	categoryService.Create(body),
);
