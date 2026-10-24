"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useEffectiveBranding, usePublicBranding } from "@/hooks/useBranding";
import { brandingCss, resolveBranding } from "@/lib/branding";
import { writeBrandingCache } from "@/lib/branding-cache";
import { getToken } from "@/lib/auth";

const safeStorage = () => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/**
 * Menyetel variabel tema (primary/secondary/accent/gradient + foreground hasil kontras & ring) untuk light dan dark
 * dari branding efektif (brand aktif → global → bawaan). Override dipasang sebagai <style> dengan selector `html:root`
 * / `html.dark` sehingga next-themes (class `dark` di <html>) dan semua utilitas `bg-primary`, `hover:bg-accent`, dst
 * tetap bekerja. Branding terakhir disimpan (lib/branding-cache) agar script inline di root layout bisa menerapkannya
 * sebelum paint; judul tab = nama aplikasi, favicon = logo bila ada. Harus berada di dalam QueryProvider.
 */
export function BrandThemeProvider({ children }: { children: ReactNode }) {
  const { branding, source } = useEffectiveBranding();
  const { data: publicBranding } = usePublicBranding();
  const pathname = usePathname();
  // Selama belum ada data API (SSR & render pertama) tidak ada <style> React: style cache dari script inline (atau
  // palet globals.css) tetap berlaku, jadi tidak ada kedipan kembali ke palet bawaan dan SSR = hidrasi.
  const css = source === "pending" ? "" : brandingCss(branding);

  // Cache untuk first paint berikutnya: global (selalu dari public) dan sesi (hanya dari /auth/current ber-token).
  useEffect(() => {
    if (source === "pending") return;
    const storage = safeStorage();
    if (publicBranding) writeBrandingCache(storage, "public", resolveBranding(null, publicBranding));
    if (source === "current" && getToken()) writeBrandingCache(storage, "session", branding);
    // Style cache tidak dibutuhkan lagi setelah <style id="brand-theme"> React terpasang.
    document.getElementById("brand-theme-cache")?.remove();
  }, [branding, publicBranding, source]);

  // Judul tab = nama aplikasi (diulang per navigasi karena metadata Next menyetel judul bawaan).
  useEffect(() => {
    if (source !== "pending") document.title = branding.appName;
  }, [branding.appName, pathname, source]);

  // Favicon = logo branding bila ada, selain itu ikon netral app/icon.svg.
  useEffect(() => {
    if (source === "pending") return;
    const links = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]'));
    for (const link of links) {
      if (!link.dataset.defaultHref) link.dataset.defaultHref = link.getAttribute("href") ?? "";
      link.href = branding.logo ?? link.dataset.defaultHref;
      if (branding.logo) link.removeAttribute("type");
    }
  }, [branding.logo, pathname, source]);

  return (
    <>
      {/* css hanya berisi nilai hasil hexToHslTriplet (angka & %), bukan string mentah dari server. */}
      {css && <style id="brand-theme">{css}</style>}
      {children}
    </>
  );
}
