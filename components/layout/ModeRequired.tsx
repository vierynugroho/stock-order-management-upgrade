"use client";

import { useState } from "react";
import { Building2, ChevronRight, Globe, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePermissions, useSwitchBrand } from "@/hooks/usePermissions";
import { getApiErrorMessage } from "@/lib/utils";
import { SUPERADMIN_LABEL } from "@/lib/role-access";

/** `redirectTo` (pathname) + query string & hash halaman saat ini, dibaca saat diklik. */
const withCurrentQuery = (redirectTo: string) =>
  typeof window === "undefined" ? redirectTo : `${redirectTo}${window.location.search}${window.location.hash}`;

function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="w-full p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm text-center">
      {message}
    </div>
  );
}

/**
 * Mode Global membuka rute data brand: tampilkan daftar brand; memilih brand berpindah brand lalu kembali ke
 * `redirectTo` (halaman yang tadi dibuka, termasuk query string). Tidak memanggil API brand sehingga tidak ada redirect loop.
 */
export function BrandRequired({ redirectTo }: { redirectTo: string }) {
  const { brands } = usePermissions();
  const { switchBrand, switchingId, isSwitching } = useSwitchBrand();
  const [error, setError] = useState<string | null>(null);

  const select = async (brandId: string) => {
    setError(null);
    try {
      await switchBrand(brandId, withCurrentQuery(redirectTo));
    } catch (err) {
      setError(getApiErrorMessage(err, "Gagal memilih brand"));
    }
  };

  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-12 text-center">
      <div className="h-14 w-14 rounded-2xl bg-primary/10 flex items-center justify-center">
        <Building2 className="h-7 w-7 text-primary" />
      </div>
      <div className="space-y-1">
        <p className="font-semibold text-lg">Pilih brand untuk membuka halaman ini</p>
        <p className="text-sm text-muted-foreground">
          Anda sedang di mode Global. Halaman ini berisi data brand, pilih brand yang ingin dibuka.
        </p>
      </div>
      <ErrorBanner message={error} />
      {brands.length === 0 ? (
        <p className="text-sm text-muted-foreground">Belum ada brand aktif. Buat brand di menu Superadmin.</p>
      ) : (
        <ul className="w-full space-y-2 text-left">
          {brands.map((brand) => (
            <li key={brand.id}>
              <button
                type="button"
                onClick={() => select(brand.id)}
                disabled={isSwitching}
                className="w-full flex items-center gap-3 rounded-xl border bg-card px-4 py-3 transition-colors hover:bg-accent/80 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold truncate">{brand.name}</p>
                  <p className="text-xs text-muted-foreground truncate">{brand.role?.name ?? SUPERADMIN_LABEL}</p>
                </div>
                {switchingId === brand.id ? (
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Superadmin di mode brand membuka halaman khusus Global (Settings Global): ajak pindah ke mode Global. */
export function GlobalModeRequired({ redirectTo }: { redirectTo: string }) {
  const { switchBrand, isSwitching } = useSwitchBrand();
  const [error, setError] = useState<string | null>(null);

  const toGlobal = async () => {
    setError(null);
    try {
      await switchBrand(null, withCurrentQuery(redirectTo));
    } catch (err) {
      setError(getApiErrorMessage(err, "Gagal pindah ke mode Global"));
    }
  };

  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-12 text-center">
      <div className="h-14 w-14 rounded-2xl bg-primary/10 flex items-center justify-center">
        <Globe className="h-7 w-7 text-primary" />
      </div>
      <div className="space-y-1">
        <p className="font-semibold text-lg">Halaman ini hanya tersedia di mode Global</p>
        <p className="text-sm text-muted-foreground">
          Pengaturan global (nama aplikasi, logo, dan warna default) dikelola tanpa brand aktif.
        </p>
      </div>
      <ErrorBanner message={error} />
      <Button variant="gradient" onClick={toGlobal} isLoading={isSwitching}>
        <Globe className="mr-2 h-4 w-4" />
        Pindah ke mode Global
      </Button>
    </div>
  );
}
