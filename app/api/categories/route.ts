import { createHandler } from "@/server/http/handler";
import { CreateCategoryRequestSchema } from "@/server/modules/category/categoryModel";
import { categoryService } from "@/server/modules/category/categoryService";

export const GET = createHandler({ permission: "category.read" }, async () => categoryService.GetAll());

export const POST = createHandler(
	{ permission: "category.create", schema: CreateCategoryRequestSchema },
	async ({ body }) => categoryService.Create(body),
);
