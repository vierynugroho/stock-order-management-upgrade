import { createHandler } from "@/server/http/handler";
import { UpdateAppSettingsRequestSchema, parseUpdateAppSettingsInput } from "@/server/modules/app-settings/model";
import { appSettingsService } from "@/server/modules/app-settings/service";

// Pengaturan global aplikasi (Settings Global): hanya platform admin, tidak butuh brand aktif.
export const GET = createHandler({ platformAdmin: true }, async () => appSettingsService.get());

export const PATCH = createHandler({ platformAdmin: true, schema: UpdateAppSettingsRequestSchema }, async (ctx) =>
	appSettingsService.update(parseUpdateAppSettingsInput(ctx.body)),
);
