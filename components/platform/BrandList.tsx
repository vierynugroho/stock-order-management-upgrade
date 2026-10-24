"use client";

import { Fragment, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, ChevronDown, Settings2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/primitives";
import { BrandRoles } from "@/components/platform/BrandRoles";
import { usePermissions, useSwitchBrand } from "@/hooks/usePermissions";
import { useToast } from "@/hooks/use-toast";
import { cn, getApiErrorMessage } from "@/lib/utils";
import type { ApiPlatformBrand } from "@/types/api";

const ROLE_ACCESS_PATH = "/role-access";
const COLUMN_COUNT = 6;

interface BrandListProps {
  brands: ApiPlatformBrand[];
  onAddBrandAdmin: (brand: ApiPlatformBrand) => void;
}

/** Tabel semua brand di platform; tiap baris bisa dibuka untuk melihat role-role brand itu. */
export function BrandList({ brands, onAddBrandAdmin }: BrandListProps) {
  const router = useRouter();
  const { toast } = useToast();
  const { activeBrand } = usePermissions();
  const { switchBrand, switchingId, isSwitching } = useSwitchBrand();
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  /** Kelola role brand: brand aktif → langsung ke Role Access; selain itu pindah brand dulu lalu ke Role Access. */
  const manage = async (brand: ApiPlatformBrand) => {
    if (brand.id === activeBrand?.id) {
      router.push(ROLE_ACCESS_PATH);
      return;
    }
    try {
      await switchBrand(brand.id, ROLE_ACCESS_PATH);
    } catch (error) {
      toast({
        title: "Gagal berpindah brand",
        description: getApiErrorMessage(error, "Gagal berpindah brand"),
        variant: "destructive",
      });
    }
  };

  return (
    <Card className="overflow-hidden">
      {brands.length === 0 ? (
        <EmptyState icon={<Building2 className="h-8 w-8 text-cyan" />} title="Belum ada brand" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="w-10 px-2 py-3" aria-label="Buka role" />
                <th className="px-4 py-3 text-left font-semibold">Nama</th>
                <th className="px-4 py-3 text-left font-semibold">Slug</th>
                <th className="px-4 py-3 text-left font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Anggota</th>
                <th className="px-4 py-3 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {brands.map((brand) => {
                const isOpen = expanded.has(brand.id);
                return (
                  <Fragment key={brand.id}>
                    <tr className="border-t">
                      <td className="px-2 py-3 text-center">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => toggle(brand.id)}
                          aria-expanded={isOpen}
                          aria-label={isOpen ? `Tutup role ${brand.name}` : `Lihat role ${brand.name}`}
                        >
                          <ChevronDown className={cn("h-4 w-4 transition-transform", !isOpen && "-rotate-90")} />
                        </Button>
                      </td>
                      <td className="px-4 py-3 font-medium">{brand.name}</td>
                      <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{brand.slug}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={brand.isActive ? "active" : "inactive"} />
                      </td>
                      <td className="px-4 py-3 text-right">{brand.memberCount}</td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-2">
                          {/* title di pembungkus: tombol disabled tidak selalu memunculkan tooltip. */}
                          <span
                            className="inline-flex"
                            title={brand.isActive ? "Kelola role & anggota brand ini di halaman Role Access" : "Brand nonaktif"}
                          >
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => manage(brand)}
                              // Brand nonaktif tidak bisa dijadikan brand aktif (switch-brand menolak).
                              disabled={isSwitching || !brand.isActive}
                              isLoading={switchingId === brand.id}
                            >
                              <Settings2 className="mr-1.5 h-4 w-4" />
                              Kelola
                            </Button>
                          </span>
                          <Button variant="outline" size="sm" onClick={() => onAddBrandAdmin(brand)}>
                            <UserPlus className="mr-1.5 h-4 w-4" />
                            Tambah Brand Admin
                          </Button>
                        </div>
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="bg-muted/20">
                        <td colSpan={COLUMN_COUNT} className="px-4 py-3">
                          <BrandRoles brandId={brand.id} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
