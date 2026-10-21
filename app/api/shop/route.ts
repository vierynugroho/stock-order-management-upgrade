import { createHandler, requireBrand } from "@/server/http/handler";
import type { UploadedFiles } from "@/server/http/request";
import { CreateShopSettingSchema, UpdateShopSettingSchema } from "@/server/modules/shop/model";
import { shopService } from "@/server/modules/shop/service";

// Profil toko = brand aktif (`requireBrand` aman karena route memakai `permission`).
// Pengganti upload.fields([{ name: "logo", maxCount: 1 }, { name: "banner", maxCount: 1 }])
const attachFiles = <T extends { logo?: unknown; banner?: unknown }>(data: T, files: UploadedFiles): T => {
	if (files.logo?.length > 0) {
		data.logo = files.logo[0];
	}
	if (files.banner?.length > 0) {
		data.banner = files.banner[0];
	}
	return data;
};

export const POST = createHandler({ permission: "shop.manage", schema: CreateShopSettingSchema }, async (ctx) =>
	shopService.createShopSetting(requireBrand(ctx), attachFiles(ctx.body, ctx.files)),
);

export const GET = createHandler({ permission: "shop.manage" }, async (ctx) =>
	shopService.getShopSetting(requireBrand(ctx)),
);

export const PATCH = createHandler({ permission: "shop.manage", schema: UpdateShopSettingSchema }, async (ctx) =>
	shopService.updateShopSetting(requireBrand(ctx), attachFiles(ctx.body, ctx.files)),
);
