"use client";

import { useState } from "react";
import { useBranding } from "@/hooks/useBranding";
import { usePermissions } from "@/hooks/usePermissions";

interface PrintBrandMarkProps {
  /** Ukuran kotak logo (px); teks pengganti memakai tinggi yang sama agar tata letak cetak tidak bergeser. */
  width: number;
  height: number;
  className?: string;
}

/**
 * Logo/nama untuk template cetak: logo branding efektif (brand aktif → global) bila ada, selain itu (atau bila gagal
 * dimuat) nama brand aktif / nama aplikasi sebagai teks. `<img>` biasa dengan loading eager agar ikut tercetak.
 */
export function PrintBrandMark({ width, height, className }: PrintBrandMarkProps) {
  const { logo, appName } = useBranding();
  const { activeBrand } = usePermissions();
  const name = activeBrand?.name ?? appName;
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const box = { width: `${width}px`, height: `${height}px` };

  if (logo && failedSrc !== logo) {
    return (
      // URL logo dari storage (local /uploads atau S3/R2); next/image (lazy/optimizer) tidak dipakai untuk cetak.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logo}
        alt={name}
        loading="eager"
        decoding="sync"
        className={className}
        style={{ ...box, objectFit: "contain" }}
        onError={() => setFailedSrc(logo)}
      />
    );
  }
  return (
    <div
      className={className}
      style={{ ...box, display: "flex", alignItems: "center", fontWeight: 700, lineHeight: 1.1, overflow: "hidden" }}
    >
      <span style={{ fontSize: `${Math.max(9, Math.round(height / 3))}px` }}>{name}</span>
    </div>
  );
}
