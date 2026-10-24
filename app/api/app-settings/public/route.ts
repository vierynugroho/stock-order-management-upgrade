import { createHandler } from "@/server/http/handler";
import { appSettingsService } from "@/server/modules/app-settings/service";

// Publik (tanpa token): nama aplikasi, logo, dan warna untuk halaman login sebelum ada token.
export const GET = createHandler({}, async () => appSettingsService.getPublic());
