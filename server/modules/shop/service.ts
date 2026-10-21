import { ServiceResponse } from "@/server/common/models/serviceResponse";
import { basePrisma } from "@/server/config/prisma";
import { StatusCodes } from "http-status-codes";
import type { CreateShopSettingType, UpdateShopSettingType } from "./model";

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
  createdAt: true,
  updatedAt: true,
} as const;

// Upload S3 dinonaktifkan: seperti sebelumnya, logo dan banner selalu diisi URL bawaan saat create/update.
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
    } catch (error) {
      return ServiceResponse.failure(
        "Terjadi kesalahan saat mengambil pengaturan toko",
        null,
        StatusCodes.INTERNAL_SERVER_ERROR,
      );
    }
  }

  public async updateShopSetting(brandId: string, updateData: UpdateShopSettingType["body"]) {
    try {
      const existing = await basePrisma().brand.findUnique({ where: { id: brandId }, select: { id: true } });

      if (!existing) {
        return ServiceResponse.failure("Pengaturan toko belum dibuat", null, StatusCodes.NOT_FOUND);
      }

      // Hanya field profil yang boleh diubah; field Brand lain di body (slug, isActive, relasi) diabaikan.
      const updatedShopSetting = await basePrisma().brand.update({
        where: { id: brandId },
        data: {
          name: updateData.name,
          description: updateData.description,
          email: updateData.email,
          phoneNumber: updateData.phoneNumber,
          address: updateData.address,
          owner: updateData.owner,
          logo: DEFAULT_IMAGE_URL,
          banner: DEFAULT_IMAGE_URL,
        },
        select: SHOP_FIELDS,
      });

      return ServiceResponse.success("Berhasil mengupdate pengaturan toko", updatedShopSetting, StatusCodes.OK);
    } catch (error) {
      return ServiceResponse.failure(
        "Terjadi kesalahan saat mengupdate pengaturan toko",
        null,
        StatusCodes.INTERNAL_SERVER_ERROR,
      );
    }
  }
}

export const shopService = new ShopService();
