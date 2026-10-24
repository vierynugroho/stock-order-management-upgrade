import { ServiceResponse } from "@/server/common/models/serviceResponse";
import { basePrisma } from "@/server/config/prisma";
import { StatusCodes } from "http-status-codes";
import { BRANDING_COLOR_FIELDS } from "@/server/modules/app-settings/model";
import { brandFolder, deleteReplacedLogo } from "@/server/modules/upload/service";
import type { CreateShopSettingType, UpdateShopSettingType } from "./model";

type BrandingUpdate = Partial<Record<(typeof BRANDING_COLOR_FIELDS)[number] | "logo", string | null>>;

/**
 * Field branding yang dikirim: string → disimpan; null / "" → NULL (warna/logo global); tidak dikirim → tetap. Logo
 * berupa file (alur lama) diabaikan.
 */
const brandingUpdate = (body: UpdateShopSettingType["body"]): BrandingUpdate => {
  const data: BrandingUpdate = {};
  if (typeof body.logo === "string" || body.logo === null) data.logo = body.logo || null;
  for (const field of BRANDING_COLOR_FIELDS) {
    const value = body[field];
    if (value !== undefined) data[field] = value || null;
  }
  return data;
};

/** "" → null (kosongkan); undefined (tidak dikirim) → tetap undefined (tidak berubah). */
const textOrNull = (value: string | null | undefined) => (value === "" ? null : value);

// Profil toko = baris Brand aktif (tabel shop_settings dibekukan). Bentuk respons sama dengan ShopSetting lama.
const SHOP_FIELDS = {
  id: true,
  name: true,
  description: true,
  email: true,
  phoneNumber: true,
  address: true,
  owner: true,
  logo: true,
  banner: true,
  primaryLight: true,
  secondaryLight: true,
  primaryDark: true,
  secondaryDark: true,
  createdAt: true,
  updatedAt: true,
} as const;

// Banner: seperti sebelumnya selalu diisi URL bawaan saat create/update. Logo kini URL dari POST /api/uploads/logo.
const DEFAULT_IMAGE_URL = "https://albana-grosir.my.id/images/logo/albana-clodi-logo.svg";

class ShopService {
  /** POST tetap ada untuk frontend lama; brand pasti sudah ada, jadi perilakunya sama dengan update. */
  public async createShopSetting(brandId: string, data: CreateShopSettingType["body"]) {
    return this.updateShopSetting(brandId, data);
  }

  public async getShopSetting(brandId: string) {
    try {
      const shopSetting = await basePrisma().brand.findUnique({ where: { id: brandId }, select: SHOP_FIELDS });

      if (!shopSetting) {
        return ServiceResponse.failure("Pengaturan toko belum dibuat", null, StatusCodes.NOT_FOUND);
      }

      return ServiceResponse.success("Berhasil mendapatkan pengaturan toko", shopSetting, StatusCodes.OK);
    } catch {
      return ServiceResponse.failure(
        "Terjadi kesalahan saat mengambil pengaturan toko",
        null,
        StatusCodes.INTERNAL_SERVER_ERROR,
      );
    }
  }

  public async updateShopSetting(brandId: string, updateData: UpdateShopSettingType["body"]) {
    try {
      const existing = await basePrisma().brand.findUnique({
        where: { id: brandId },
        select: { id: true, slug: true, logo: true },
      });

      if (!existing) {
        return ServiceResponse.failure("Pengaturan toko belum dibuat", null, StatusCodes.NOT_FOUND);
      }

      // Hanya field profil yang boleh diubah; field Brand lain di body (slug, isActive, relasi) diabaikan.
      const updatedShopSetting = await basePrisma().brand.update({
        where: { id: brandId },
        data: {
          name: updateData.name,
          description: textOrNull(updateData.description),
          email: textOrNull(updateData.email),
          phoneNumber: textOrNull(updateData.phoneNumber),
          address: textOrNull(updateData.address),
          owner: textOrNull(updateData.owner),
          banner: DEFAULT_IMAGE_URL,
          ...brandingUpdate(updateData),
        },
        select: SHOP_FIELDS,
      });

      // Logo diganti / dikosongkan → file lama di folder brand ini dihapus (best effort, setelah update sukses).
      await deleteReplacedLogo(existing.logo, updatedShopSetting.logo, brandFolder(existing));

      return ServiceResponse.success("Berhasil mengupdate pengaturan toko", updatedShopSetting, StatusCodes.OK);
    } catch {
      return ServiceResponse.failure(
        "Terjadi kesalahan saat mengupdate pengaturan toko",
        null,
        StatusCodes.INTERNAL_SERVER_ERROR,
      );
    }
  }
}

export const shopService = new ShopService();
