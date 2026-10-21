import { createHandler } from "@/server/http/handler";
import type { UploadedFiles } from "@/server/http/request";
import { CreateShopSettingSchema, UpdateShopSettingSchema } from "@/server/modules/shop/model";
import { shopService } from "@/server/modules/shop/service";

// Profil toko = brand aktif (`brandId` selalu terisi karena route memakai `permission`).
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

export const POST = createHandler({ permission: "shop.manage", schema: CreateShopSettingSchema }, async ({ brandId, body, files }) =>
	shopService.createShopSetting(brandId as string, attachFiles(body, files)),
);

export const GET = createHandler({ permission: "shop.manage" }, async ({ brandId }) =>
	shopService.getShopSetting(brandId as string),
);

export const PATCH = createHandler({ permission: "shop.manage", schema: UpdateShopSettingSchema }, async ({ brandId, body, files }) =>
	shopService.updateShopSetting(brandId as string, attachFiles(body, files)),
);
