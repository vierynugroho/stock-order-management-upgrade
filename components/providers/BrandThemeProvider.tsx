"use client";

import type { ReactNode } from "react";
import { useBranding } from "@/hooks/useBranding";
import { brandingCss } from "@/lib/branding";

/**
 * Menyetel variabel tema primary/secondary (+ foreground hasil kontras & ring) untuk light dan dark dari branding
 * efektif (brand aktif → global → bawaan). Override dipasang sebagai <style> dengan selector `html:root` / `html.dark`
 * sehingga next-themes (class `dark` di <html>) dan semua utilitas `bg-primary`, `text-primary/10`, dst tetap bekerja.
 * Harus berada di dalam QueryProvider.
 */
export function BrandThemeProvider({ children }: { children: ReactNode }) {
  const branding = useBranding();
  const css = brandingCss(branding);
  return (
    <>
      {/* css hanya berisi nilai hasil hexToHslTriplet (angka & %), bukan string mentah dari server. */}
      {css && <style id="brand-theme">{css}</style>}
      {children}
    </>
  );
}
