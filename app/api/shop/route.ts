import { createHandler } from "@/server/http/handler";
import { SUPERADMIN_ROLES } from "@/server/http/roles";
import type { UploadedFiles } from "@/server/http/request";
import { CreateShopSettingSchema, UpdateShopSettingSchema } from "@/server/modules/shop/model";
import { shopService } from "@/server/modules/shop/service";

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

export const POST = createHandler({ roles: SUPERADMIN_ROLES, schema: CreateShopSettingSchema }, async ({ body, files }) =>
	shopService.createShopSetting(attachFiles(body, files)),
);

export const GET = createHandler({ roles: SUPERADMIN_ROLES }, async () => shopService.getShopSetting());

export const PATCH = createHandler({ roles: SUPERADMIN_ROLES, schema: UpdateShopSettingSchema }, async ({ body, files }) =>
	shopService.updateShopSetting(attachFiles(body, files)),
);
