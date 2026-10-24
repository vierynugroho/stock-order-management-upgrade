"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Check, ChevronRight, Globe, Loader2 } from "lucide-react";
import { isAuthenticated } from "@/lib/auth";
import { GLOBAL_SWITCH_ID, usePermissions, useSwitchBrand } from "@/hooks/usePermissions";
import { BrandMark } from "@/components/branding/BrandMark";
import { afterSelectPath, nextFromSearch } from "@/lib/global-mode";
import { useCurrentUser } from "@/hooks/useAuth";
import { SUPERADMIN_LABEL } from "@/lib/role-access";
import { getApiErrorMessage } from "@/lib/utils";
import { LoadingState } from "@/components/shared/LoadingState";
import { ErrorState } from "@/components/shared/ErrorState";
import LogoutButton from "@/components/layout/LogoutButton";

export default function SelectBrandPage() {
  const router = useRouter();
  const [isChecking, setIsChecking] = useState(true);

  useEffect(() => {
    if (!isAuthenticated()) {
      router.replace("/login");
    } else {
      setIsChecking(false);
    }
  }, [router]);

  if (isChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-6 py-24">
      <BrandPicker />
    </div>
  );
}

function BrandPicker() {
  const { refetch } = useCurrentUser();
  const { brands, activeBrand, isPlatformAdmin, isGlobalMode, isLoading, isError } = usePermissions();
  const { switchBrand, switchingId, isSwitching } = useSwitchBrand();
  const [error, setError] = useState<string | null>(null);
  // Halaman tujuan (?next=, path + query) dari RouteGuard / interceptor API. BrandPicker hanya dirender di klien.
  const [next] = useState(() => nextFromSearch(window.location.search));

  // brandId null = mode Global (hanya platform admin).
  const handleSelect = async (brandId: string | null) => {
    setError(null);
    try {
      await switchBrand(brandId, afterSelectPath(brandId === null ? "global" : "brand", next));
    } catch (err) {
      setError(getApiErrorMessage(err, "Gagal memilih brand"));
    }
  };

  return (
    <div className="w-full max-w-md rounded-2xl border p-8 flex flex-col items-center space-y-6 bg-card shadow-lg">
      <BrandMark size="lg" stacked />
      <div className="text-center">
        <h1 className="text-2xl font-bold">Pilih Brand</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Pilih brand yang ingin Anda kelola
        </p>
      </div>

      {error && (
        <div className="w-full p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm text-center">
          {error}
        </div>
      )}

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState message="Gagal memuat daftar brand" onRetry={() => refetch()} />
      ) : brands.length === 0 && !isPlatformAdmin ? (
        <div className="w-full p-4 rounded-lg bg-warning/10 border border-warning/20 text-sm text-center">
          Akun Anda belum terdaftar di brand mana pun. Hubungi Brand Admin brand Anda.
        </div>
      ) : (
        <ul className="w-full space-y-2">
          {isPlatformAdmin && (
            <li>
              <button
                type="button"
                onClick={() => handleSelect(null)}
                disabled={isSwitching}
                className="w-full flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors hover:bg-accent/80 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <div className="h-10 w-10 shrink-0 rounded-lg bg-primary/10 flex items-center justify-center">
                  <Globe className="h-5 w-5 text-primary" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold truncate">Global (Superadmin)</p>
                  <p className="text-xs text-muted-foreground truncate">Kelola brand dan pengaturan global</p>
                </div>
                {switchingId === GLOBAL_SWITCH_ID ? (
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                ) : isGlobalMode ? (
                  <Check className="h-4 w-4 text-success" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                )}
              </button>
            </li>
          )}
          {brands.map((brand) => {
            const isActive = activeBrand?.id === brand.id;
            const isThisSwitching = switchingId === brand.id;
            return (
              <li key={brand.id}>
                <button
                  type="button"
                  onClick={() => handleSelect(brand.id)}
                  disabled={isSwitching}
                  className="w-full flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors hover:bg-accent/80 disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <div className="h-10 w-10 shrink-0 rounded-lg bg-primary/10 flex items-center justify-center">
                    <Building2 className="h-5 w-5 text-primary" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate">{brand.name}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {brand.role?.name ?? SUPERADMIN_LABEL}
                    </p>
                  </div>
                  {isThisSwitching ? (
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  ) : isActive ? (
                    <Check className="h-4 w-4 text-success" />
                  ) : (
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <LogoutButton variant="menu" className="justify-center rounded-lg" />
    </div>
  );
}
