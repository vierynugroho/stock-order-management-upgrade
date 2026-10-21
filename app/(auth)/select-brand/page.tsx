"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Building2, Check, ChevronRight, Loader2 } from "lucide-react";
import { isAuthenticated } from "@/lib/auth";
import { usePermissions, useSwitchBrand } from "@/hooks/usePermissions";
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
  const { brands, activeBrand, isLoading, isError } = usePermissions();
  const { switchBrand, switchingId, isSwitching } = useSwitchBrand();
  const [error, setError] = useState<string | null>(null);

  const handleSelect = async (brandId: string) => {
    setError(null);
    try {
      await switchBrand(brandId);
    } catch (err) {
      setError(getApiErrorMessage(err, "Gagal memilih brand"));
    }
  };

  return (
    <div className="w-full max-w-md rounded-2xl border p-8 flex flex-col items-center space-y-6 bg-card shadow-lg">
      <Image
        src={"https://albana-grosir.my.id/logo/albana-clodi-logo.svg"}
        width={90}
        height={90}
        alt="logo"
        style={{ width: "90px", height: "90px", objectFit: "contain" }}
        priority
      />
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
      ) : brands.length === 0 ? (
        <div className="w-full p-4 rounded-lg bg-warning/10 border border-warning/20 text-sm text-center">
          Akun Anda belum terdaftar di brand mana pun. Hubungi Brand Admin brand Anda.
        </div>
      ) : (
        <ul className="w-full space-y-2">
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
