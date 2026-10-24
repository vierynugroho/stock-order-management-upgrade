"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { usePermissions } from "@/hooks/usePermissions";
import { routeGuardDecision, selectBrandUrl } from "@/lib/global-mode";
import { LoadingState } from "@/components/shared/LoadingState";
import { ErrorState } from "@/components/shared/ErrorState";
import { AccessDenied } from "@/components/shared/AccessDenied";
import { BrandRequired, GlobalModeRequired } from "@/components/layout/ModeRequired";
import { useCurrentUser } from "@/hooks/useAuth";

/**
 * Penjaga halaman dashboard (keputusan murni: `routeGuardDecision` di lib/global-mode.ts):
 * - user biasa tanpa brand aktif → /select-brand;
 * - Superadmin mode Global di rute data brand → layar pilih brand (tanpa redirect, tanpa memanggil API brand);
 * - Superadmin mode brand di Settings Global → ajakan pindah ke mode Global;
 * - halaman platform untuk non platform admin → /dashboard; tanpa izin → AccessDenied.
 */
export function RouteGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { refetch } = useCurrentUser();
  const { session, isLoading, isError } = usePermissions();
  const decision = isLoading || isError ? null : routeGuardDecision(pathname, session);

  useEffect(() => {
    // Halaman tujuan (path + query) dibawa sebagai ?next= agar kembali ke sana setelah memilih brand.
    if (decision === "select-brand") router.replace(selectBrandUrl(`${pathname}${window.location.search}`));
    else if (decision === "redirect-dashboard") router.replace("/dashboard");
  }, [decision, router, pathname]);

  if (isError) {
    return <ErrorState message="Gagal memuat data akun Anda" onRetry={() => refetch()} />;
  }
  switch (decision) {
    case "allow":
      return <>{children}</>;
    case "needs-brand":
      return <BrandRequired redirectTo={pathname} />;
    case "needs-global":
      return <GlobalModeRequired redirectTo={pathname} />;
    case "denied":
      return <AccessDenied />;
    default:
      return <LoadingState />;
  }
}
