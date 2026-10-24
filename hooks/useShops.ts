import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as shopService from "@/lib/services/shop.service";
import { authKeys } from "@/hooks/useAuth";

export const shopKeys = {
  default: ["shop"] as const,
};

export function useShop(enabled = true) {
  return useQuery({
    queryKey: shopKeys.default,
    queryFn: shopService.getDefaultShop,
    enabled,
  });
}

export function useUpdateShop() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: shopService.UpdateShopPayload) => shopService.updateDefaultShop(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: shopKeys.default });
      // Logo & warna brand ada di branding efektif `/auth/current` → tema dan logo langsung berubah.
      queryClient.invalidateQueries({ queryKey: authKeys.currentUser });
    },
  });
}
