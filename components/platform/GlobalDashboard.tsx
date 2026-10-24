"use client";

import Link from "next/link";
import { ArrowRight, Building2, Globe, Palette } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/primitives";
import { LoadingState } from "@/components/shared/LoadingState";
import { ErrorState } from "@/components/shared/ErrorState";
import { useCurrentUser } from "@/hooks/useAuth";
import { useSwitchBrand } from "@/hooks/usePermissions";
import { usePlatformBrands } from "@/hooks/usePlatformBrands";
import { useToast } from "@/hooks/use-toast";
import { GLOBAL_SETTINGS_PATH, PLATFORM_BRANDS_PATH } from "@/lib/global-mode";
import { getApiErrorMessage } from "@/lib/utils";

/** Dashboard mode Global (Superadmin tanpa brand aktif): ringkasan brand + pintasan. Tidak memanggil API data brand. */
export function GlobalDashboard() {
  const { data } = useCurrentUser();
  const brandsQuery = usePlatformBrands(true);
  const { switchBrand, switchingId, isSwitching } = useSwitchBrand();
  const { toast } = useToast();
  const brands = brandsQuery.data ?? [];
  const activeCount = brands.filter((b) => b.isActive).length;

  const open = async (brandId: string) => {
    try {
      await switchBrand(brandId);
    } catch (error) {
      toast({
        title: "Gagal berpindah brand",
        description: getApiErrorMessage(error, "Gagal berpindah brand"),
        variant: "destructive",
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="page-title flex items-center gap-2">
            <Globe className="h-7 w-7 text-primary" />
            Dashboard Global
          </h1>
          <p className="page-description">
            Halo {data?.responseObject?.fullname ?? "Superadmin"}, Anda di mode Global. Pilih brand untuk membuka data brand.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={PLATFORM_BRANDS_PATH}>
            <Button variant="outline">
              <Building2 className="mr-2 h-4 w-4" />
              Kelola brand
            </Button>
          </Link>
          <Link href={GLOBAL_SETTINGS_PATH}>
            <Button variant="outline">
              <Palette className="mr-2 h-4 w-4" />
              Settings Global
            </Button>
          </Link>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-cyan" />
            Brand
            {!brandsQuery.isLoading && (
              <span className="text-sm font-normal text-muted-foreground">
                {activeCount} aktif dari {brands.length}
              </span>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {brandsQuery.isLoading ? (
            <LoadingState />
          ) : brandsQuery.isError ? (
            <ErrorState message="Gagal memuat daftar brand" onRetry={() => brandsQuery.refetch()} />
          ) : brands.length === 0 ? (
            <EmptyState
              icon={<Building2 className="h-8 w-8 text-cyan" />}
              title="Belum ada brand"
              action={
                <Link href={PLATFORM_BRANDS_PATH}>
                  <Button variant="gradient">Buat brand</Button>
                </Link>
              }
            />
          ) : (
            <ul className="divide-y">
              {brands.map((brand) => (
                <li key={brand.id} className="flex items-center gap-3 py-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate">{brand.name}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {brand.slug} · {brand.memberCount} anggota
                    </p>
                  </div>
                  <StatusBadge status={brand.isActive ? "active" : "inactive"} />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => open(brand.id)}
                    disabled={!brand.isActive || isSwitching}
                    isLoading={switchingId === brand.id}
                    title={brand.isActive ? "Buka dashboard brand ini" : "Brand nonaktif"}
                  >
                    Buka
                    <ArrowRight className="ml-1.5 h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
