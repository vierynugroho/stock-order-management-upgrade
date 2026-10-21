"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Building2, Check, ChevronDown, Loader2 } from "lucide-react";
import { usePermissions, useSwitchBrand } from "@/hooks/usePermissions";
import { useToast } from "@/hooks/use-toast";
import { SUPERADMIN_LABEL } from "@/lib/role-access";
import { getApiErrorMessage } from "@/lib/utils";

/** Dropdown ganti brand aktif; hanya tampil bila user punya lebih dari satu brand. */
export const BrandSwitcher = memo(function BrandSwitcher() {
  const { brands, activeBrand } = usePermissions();
  const { switchBrand, switchingId, isSwitching } = useSwitchBrand();
  const { toast } = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSelect = useCallback(
    async (brandId: string) => {
      if (brandId === activeBrand?.id) {
        setIsOpen(false);
        return;
      }
      try {
        await switchBrand(brandId);
      } catch (error) {
        toast({
          title: "Gagal berpindah brand",
          description: getApiErrorMessage(error, "Gagal berpindah brand"),
          variant: "destructive",
        });
      }
    },
    [activeBrand?.id, switchBrand, toast]
  );

  if (brands.length <= 1) return null;

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        disabled={isSwitching}
        className="flex items-center gap-2 rounded-xl border border-border/50 px-3 h-10 text-sm hover:bg-accent/80 transition-colors disabled:opacity-60"
        aria-label="Ganti brand"
        aria-expanded={isOpen}
      >
        {isSwitching ? (
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
        ) : (
          <Building2 className="h-4 w-4 text-primary" />
        )}
        <span className="hidden sm:inline max-w-40 truncate font-medium">
          {activeBrand?.name ?? "Pilih brand"}
        </span>
        <ChevronDown
          className={`h-4 w-4 text-muted-foreground transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
        />
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full mt-2 w-64 rounded-xl border bg-card shadow-lg ring-1 ring-black/5 z-50 animate-fade-in overflow-hidden">
          <div className="px-4 py-2.5 border-b border-border/50 bg-muted/30">
            <p className="text-xs font-medium text-muted-foreground">Ganti Brand</p>
          </div>
          <ul className="py-1 max-h-72 overflow-y-auto">
            {brands.map((brand) => {
              const isActive = brand.id === activeBrand?.id;
              return (
                <li key={brand.id}>
                  <button
                    type="button"
                    onClick={() => handleSelect(brand.id)}
                    disabled={isSwitching}
                    className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-left hover:bg-muted/50 transition-colors disabled:opacity-60"
                  >
                    <div className="flex-1 min-w-0">
                      <p className={`truncate ${isActive ? "font-semibold" : ""}`}>{brand.name}</p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {brand.role?.name ?? SUPERADMIN_LABEL}
                      </p>
                    </div>
                    {switchingId === brand.id ? (
                      <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    ) : (
                      isActive && <Check className="h-4 w-4 text-success" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
});
