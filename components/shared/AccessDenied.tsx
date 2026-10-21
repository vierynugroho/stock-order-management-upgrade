"use client";

import Link from "next/link";
import { ShieldOff } from "lucide-react";
import { Button } from "@/components/ui/button";

interface AccessDeniedProps {
  /** Judul, default "Anda tidak memiliki akses" */
  title?: string;
  /** Penjelasan tambahan */
  message?: string;
  /** Tampilkan tombol kembali ke dashboard (default true) */
  showBackButton?: boolean;
}

/** State bersama untuk halaman/bagian yang membutuhkan permission yang tidak dimiliki user. */
export function AccessDenied({
  title = "Anda tidak memiliki akses",
  message = "Role Anda di brand ini tidak memiliki izin untuk membuka halaman ini. Hubungi Brand Admin brand ini bila Anda membutuhkannya.",
  showBackButton = true,
}: AccessDeniedProps) {
  return (
    <div className="flex flex-col items-center justify-center min-h-[400px] gap-4 text-center px-4">
      <div className="h-14 w-14 rounded-2xl bg-warning/10 flex items-center justify-center">
        <ShieldOff className="h-7 w-7 text-warning" />
      </div>
      <div className="space-y-1 max-w-md">
        <p className="font-semibold text-lg">{title}</p>
        <p className="text-sm text-muted-foreground">{message}</p>
      </div>
      {showBackButton && (
        <Link href="/dashboard">
          <Button variant="outline">Kembali ke Dashboard</Button>
        </Link>
      )}
    </div>
  );
}
