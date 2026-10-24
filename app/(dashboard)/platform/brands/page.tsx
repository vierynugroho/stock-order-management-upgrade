"use client";

import { useState } from "react";
import { Building2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/shared/LoadingState";
import { ErrorState } from "@/components/shared/ErrorState";
import { BrandForm } from "@/components/platform/BrandForm";
import { BrandList } from "@/components/platform/BrandList";
import { BrandAdminForm } from "@/components/platform/BrandAdminForm";
import { usePermissions } from "@/hooks/usePermissions";
import { usePlatformBrands } from "@/hooks/usePlatformBrands";
import type { ApiPlatformBrand } from "@/types/api";

/** Manajemen brand level platform. Non platform admin dialihkan ke /dashboard oleh RouteGuard. */
export default function PlatformBrandsPage() {
  const { isPlatformAdmin } = usePermissions();
  const brandsQuery = usePlatformBrands(isPlatformAdmin);
  const [showForm, setShowForm] = useState(false);
  const [adminTarget, setAdminTarget] = useState<ApiPlatformBrand | null>(null);

  if (!isPlatformAdmin || brandsQuery.isLoading) return <LoadingState />;
  if (brandsQuery.isError) {
    return <ErrorState message="Gagal memuat daftar brand" onRetry={() => brandsQuery.refetch()} />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="page-title flex items-center gap-2">
            <Building2 className="h-7 w-7 text-cyan" />
            Superadmin · Brand
          </h1>
          <p className="page-description">Kelola semua brand, Brand Admin, dan role per brand</p>
        </div>
        {!showForm && (
          <Button variant="gradient" onClick={() => setShowForm(true)}>
            <Plus className="mr-2 h-4 w-4" />
            Buat Brand
          </Button>
        )}
      </div>

      {showForm && <BrandForm onDone={() => setShowForm(false)} />}

      <BrandList brands={brandsQuery.data ?? []} onAddBrandAdmin={setAdminTarget} />

      <BrandAdminForm brand={adminTarget} onClose={() => setAdminTarget(null)} />
    </div>
  );
}
