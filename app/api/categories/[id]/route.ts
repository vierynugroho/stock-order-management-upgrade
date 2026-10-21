import { createHandler } from "@/server/http/handler";
import { DeleteCategoryRequestSchema, GetCategoryRequestSchema, UpdateCategoryRequestSchema } from "@/server/modules/category/categoryModel";
import { categoryService } from "@/server/modules/category/categoryService";

type Params = { id: string };

export const GET = createHandler<Params>({ permission: "category.read", schema: GetCategoryRequestSchema }, async ({ params }) =>
	categoryService.Detail(params.id),
);

export const PUT = createHandler<Params>({ permission: "category.update", schema: UpdateCategoryRequestSchema }, async ({ params, body }) =>
	categoryService.Update(body, params.id),
);

export const DELETE = createHandler<Params>({ permission: "category.delete", schema: DeleteCategoryRequestSchema }, async ({ params }) =>
	categoryService.Delete(params.id),
);
