"use client";

import { Building2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/primitives";
import type { ApiPlatformBrand } from "@/types/api";

interface BrandListProps {
  brands: ApiPlatformBrand[];
  onAddBrandAdmin: (brand: ApiPlatformBrand) => void;
}

/** Tabel semua brand di platform. */
export function BrandList({ brands, onAddBrandAdmin }: BrandListProps) {
  return (
    <Card className="overflow-hidden">
      {brands.length === 0 ? (
        <EmptyState icon={<Building2 className="h-8 w-8 text-cyan" />} title="Belum ada brand" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="px-4 py-3 text-left font-semibold">Nama</th>
                <th className="px-4 py-3 text-left font-semibold">Slug</th>
                <th className="px-4 py-3 text-left font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Anggota</th>
                <th className="px-4 py-3 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {brands.map((brand) => (
                <tr key={brand.id} className="border-t">
                  <td className="px-4 py-3 font-medium">{brand.name}</td>
                  <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{brand.slug}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={brand.isActive ? "active" : "inactive"} />
                  </td>
                  <td className="px-4 py-3 text-right">{brand.memberCount}</td>
                  <td className="px-4 py-3 text-right">
                    <Button variant="outline" size="sm" onClick={() => onAddBrandAdmin(brand)}>
                      <UserPlus className="mr-1.5 h-4 w-4" />
                      Tambah Brand Admin
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
