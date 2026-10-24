"use client";

import { useState } from "react";
import { ChevronDown, ShieldCheck, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { LoadingState } from "@/components/shared/LoadingState";
import { ErrorState } from "@/components/shared/ErrorState";
import { usePlatformBrandRoles } from "@/hooks/usePlatformBrands";
import { cn } from "@/lib/utils";
import type { ApiPlatformBrandRole } from "@/types/api";

/** Satu role: nama + badge, jumlah izin & anggota, daftar anggota yang bisa dilipat. */
function RoleRow({ role }: { role: ApiPlatformBrandRole }) {
  const [open, setOpen] = useState(false);
  const hasMembers = role.members.length > 0;
  return (
    <li className="rounded-lg border bg-background">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={!hasMembers}
        aria-expanded={hasMembers ? open : undefined}
        className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-left text-sm disabled:cursor-default"
      >
        <ChevronDown
          className={cn("h-4 w-4 shrink-0 transition-transform", !open && "-rotate-90", !hasMembers && "opacity-30")}
        />
        <span className="flex items-center gap-1.5 font-medium">
          {role.isBrandAdmin && <ShieldCheck className="h-4 w-4 text-primary" />}
          {role.name}
        </span>
        <Badge variant={role.isDefault ? "info" : "secondary"} size="sm">
          {role.isDefault ? "bawaan" : "kustom"}
        </Badge>
        <span className="ml-auto flex items-center gap-4 text-xs text-muted-foreground">
          <span>{role.permissionCount} izin</span>
          <span className="flex items-center gap-1">
            <Users className="h-3.5 w-3.5" />
            {role.memberCount} anggota
          </span>
        </span>
      </button>
      {open && hasMembers && (
        <ul className="divide-y border-t text-sm">
          {role.members.map((m) => (
            <li key={m.userId} className="flex flex-wrap gap-x-3 px-9 py-1.5">
              <span className="font-medium">{m.fullname || "-"}</span>
              <span className="text-muted-foreground">{m.email || "-"}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** Daftar role sebuah brand (dimuat saat baris brand dibuka). */
export function BrandRoles({ brandId }: { brandId: string }) {
  const query = usePlatformBrandRoles(brandId);

  if (query.isLoading) return <LoadingState message="Memuat role..." className="py-6" />;
  if (query.isError) {
    return <ErrorState message="Gagal memuat role brand" onRetry={() => query.refetch()} />;
  }
  const roles = query.data?.roles ?? [];
  if (roles.length === 0) return <p className="py-3 text-sm text-muted-foreground">Brand ini belum memiliki role.</p>;

  return (
    <ul className="space-y-2">
      {roles.map((role) => (
        <RoleRow key={role.id} role={role} />
      ))}
    </ul>
  );
}
