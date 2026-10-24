"use client";

import { memo, useState } from "react";
import { Boxes } from "lucide-react";
import { cn } from "@/lib/utils";
import { useBranding } from "@/hooks/useBranding";

const SIZES = {
  sm: { box: "h-9 w-9", icon: "h-5 w-5", name: "text-sm" },
  md: { box: "h-11 w-11", icon: "h-6 w-6", name: "text-base" },
  lg: { box: "h-20 w-20", icon: "h-10 w-10", name: "text-xl" },
} as const;

interface BrandMarkProps {
  size?: keyof typeof SIZES;
  /** Tampilkan nama aplikasi di samping logo. */
  showName?: boolean;
  /** Teks kecil di bawah nama (mis. nama brand aktif). */
  subtitle?: string | null;
  /** Susunan vertikal (login / pilih brand). */
  stacked?: boolean;
  className?: string;
}

/** Logo gambar (bila gagal dimuat → ikon). `key` = URL agar status gagal di-reset saat logo berganti. */
function LogoImage({ src, alt, className, iconClass }: { src: string; alt: string; className: string; iconClass: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <FallbackIcon className={className} iconClass={iconClass} />;
  return (
    // URL logo bisa dari storage mana pun (local /uploads atau S3/R2); next/image butuh domain terdaftar.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} onError={() => setFailed(true)} className={cn(className, "object-contain")} />
  );
}

function FallbackIcon({ className, iconClass }: { className: string; iconClass: string }) {
  return (
    <span className={cn(className, "rounded-xl gradient-primary shadow-sm shadow-primary/25 flex items-center justify-center")}>
      <Boxes className={cn(iconClass, "text-primary-gradient-foreground")} aria-hidden="true" />
    </span>
  );
}

/**
 * Logo + nama aplikasi dari branding efektif: logo brand aktif → logo global → ikon netral (`Boxes`).
 * Dipakai di Sidebar, Header (mobile), Login, dan Pilih Brand.
 */
export const BrandMark = memo(function BrandMark({ size = "md", showName = true, subtitle, stacked = false, className }: BrandMarkProps) {
  const { appName, logo } = useBranding();
  const s = SIZES[size];
  const box = cn(s.box, "shrink-0");
  return (
    <div className={cn("flex items-center gap-3 min-w-0", stacked && "flex-col text-center", className)}>
      {logo ? (
        <LogoImage key={logo} src={logo} alt={appName} className={box} iconClass={s.icon} />
      ) : (
        <FallbackIcon className={box} iconClass={s.icon} />
      )}
      {showName && (
        <div className="min-w-0">
          <p className={cn(s.name, "font-bold tracking-tight gradient-text truncate")}>{appName}</p>
          {subtitle && <p className="text-[11px] text-muted-foreground truncate">{subtitle}</p>}
        </div>
      )}
    </div>
  );
});
