// Pengaturan global aplikasi (tabel singleton app_settings) dan branding efektif (brand aktif → fallback app_settings).
// Bukan data brand: selalu basePrisma().
import { ServiceResponse } from "@/server/common/models/serviceResponse";
import { basePrisma } from "@/server/config/prisma";
import { deleteReplacedLogo } from "@/server/modules/upload/service";
import { DEFAULT_APP_SETTINGS } from "./defaults";
import { type AppSettingsView, BRANDING_COLOR_FIELDS, type Branding, type UpdateAppSettingsInput } from "./model";

const SINGLETON_ID = 1;

const SETTINGS_SELECT = {
	appName: true,
	logo: true,
	primaryLight: true,
	secondaryLight: true,
	primaryDark: true,
	secondaryDark: true,
	updatedAt: true,
} as const;

/** Baris app_settings; bila belum ada (DB belum menjalankan 014 sepenuhnya), nilai default. */
export async function readAppSettings(): Promise<AppSettingsView> {
	const row = await basePrisma().appSetting.findUnique({ where: { id: SINGLETON_ID }, select: SETTINGS_SELECT });
	return row ?? { ...DEFAULT_APP_SETTINGS, updatedAt: new Date(0) };
}

const toBranding = (s: AppSettingsView): Branding => ({
	appName: s.appName,
	logo: s.logo,
	primaryLight: s.primaryLight,
	secondaryLight: s.secondaryLight,
	primaryDark: s.primaryDark,
	secondaryDark: s.secondaryDark,
});

/**
 * Branding efektif: tanpa brand (mode global) = app_settings; dengan brand = logo & warna brand bila diisi, per field
 * fallback ke app_settings. `appName` selalu dari app_settings (brand tidak punya nama aplikasi sendiri; nama brand
 * ada di `activeBrand.name`).
 */
export async function effectiveBranding(brandId: string | null): Promise<Branding> {
	const [settings, brand] = await Promise.all([
		readAppSettings(),
		brandId
			? basePrisma().brand.findUnique({
					where: { id: brandId },
					select: { logo: true, primaryLight: true, secondaryLight: true, primaryDark: true, secondaryDark: true },
				})
			: null,
	]);
	const branding = toBranding(settings);
	if (!brand) return branding;
	return {
		appName: branding.appName,
		logo: brand.logo || branding.logo,
		primaryLight: brand.primaryLight ?? branding.primaryLight,
		secondaryLight: brand.secondaryLight ?? branding.secondaryLight,
		primaryDark: brand.primaryDark ?? branding.primaryDark,
		secondaryDark: brand.secondaryDark ?? branding.secondaryDark,
	};
}

class AppSettingsService {
	public async getPublic() {
		return ServiceResponse.success("Berhasil mengambil pengaturan aplikasi", toBranding(await readAppSettings()));
	}

	public async get() {
		return ServiceResponse.success("Berhasil mengambil pengaturan aplikasi", await readAppSettings());
	}

	public async update(input: UpdateAppSettingsInput) {
		const data: Partial<Branding> = {};
		if (input.appName !== undefined) data.appName = input.appName;
		if (input.logo !== undefined) data.logo = input.logo || null;
		for (const field of BRANDING_COLOR_FIELDS) {
			const value = input[field];
			// null / "" = kembali ke palet default (kolom NOT NULL).
			if (value !== undefined) data[field] = value || DEFAULT_APP_SETTINGS[field];
		}
		const previous = data.logo !== undefined ? (await readAppSettings()).logo : null;
		const row = await basePrisma().appSetting.upsert({
			where: { id: SINGLETON_ID },
			create: { id: SINGLETON_ID, ...data },
			update: data,
			select: SETTINGS_SELECT,
		});
		// Logo global diganti / dikosongkan → file lama di folder app/ dihapus (best effort, setelah update sukses).
		if (data.logo !== undefined) await deleteReplacedLogo(previous, row.logo, "app");
		return ServiceResponse.success("Pengaturan aplikasi berhasil diubah", row);
	}
}

export const appSettingsService = new AppSettingsService();
