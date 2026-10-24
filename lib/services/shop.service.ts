import api from "@/lib/api";
import type { ApiResponse, ApiShop } from "@/types/api";

/** PATCH /shop (JSON): field tidak dikirim = tidak berubah; logo/warna null = pakai logo/warna global. */
export interface UpdateShopPayload {
  name?: string;
  phoneNumber?: string;
  address?: string;
  description?: string | null;
  email?: string | null;
  owner?: string | null;
  logo?: string | null;
  primaryLight?: string | null;
  secondaryLight?: string | null;
  primaryDark?: string | null;
  secondaryDark?: string | null;
}


export async function getDefaultShop(): Promise<ApiShop | null> {
  const res = await api.get<ApiResponse<ApiShop>>("/shop");
  return res.data.responseObject;
}

export async function updateDefaultShop(payload: UpdateShopPayload): Promise<ApiShop> {
  const shop = await getDefaultShop();
  if (!shop) throw new Error("Shop not found");

  const res = await api.patch<ApiResponse<ApiShop>>(`/shop`, payload);

  if (!res.data?.success) {
    throw new Error(res.data?.message || "Failed to update shop");
  }

  return res.data.responseObject;
}
