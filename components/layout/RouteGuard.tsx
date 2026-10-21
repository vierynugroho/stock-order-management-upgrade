"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { usePermissions } from "@/hooks/usePermissions";
import { getRouteRule } from "@/lib/permissions";
import { LoadingState } from "@/components/shared/LoadingState";
import { ErrorState } from "@/components/shared/ErrorState";
import { AccessDenied } from "@/components/shared/AccessDenied";
import { useCurrentUser } from "@/hooks/useAuth";

/**
 * Penjaga halaman dashboard: wajib ada brand aktif (selain itu ke /select-brand), lalu cek permission
 * halaman (`lib/permissions.ts`). Halaman tanpa izin menampilkan AccessDenied alih-alih memanggil API yang pasti 403.
 */
export function RouteGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { refetch } = useCurrentUser();
  const { activeBrand, canAccess, isLoading, isError } = usePermissions();
  const needsBrandSelection = !isLoading && !isError && !activeBrand;

  useEffect(() => {
    if (needsBrandSelection) router.replace("/select-brand");
  }, [needsBrandSelection, router]);

  if (isLoading || needsBrandSelection) return <LoadingState />;
  if (isError) {
    return <ErrorState message="Gagal memuat data akun Anda" onRetry={() => refetch()} />;
  }
  if (!canAccess(getRouteRule(pathname))) return <AccessDenied />;

  return <>{children}</>;
}
