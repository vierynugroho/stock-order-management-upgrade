import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { QueryProvider } from "@/components/providers/QueryProvider";
import { BrandThemeProvider } from "@/components/providers/BrandThemeProvider";
import { Toaster } from "@/components/ui/toaster";
import { bootBrandingScript } from "@/lib/branding-cache";

const inter = Inter({
  subsets: ["latin"],
  preload: false,
});

export const metadata: Metadata = {
  // Judul bawaan = appName default; BrandThemeProvider (dan script cache) menggantinya dengan nama aplikasi/brand.
  title: "Stock Management",
  description: "Sistem pengelolaan stock barang",
  // Favicon netral: app/icon.svg (konvensi file Next).
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id" suppressHydrationWarning data-scroll-behavior="smooth">
      <head>
        {/* Terapkan branding terakhir (cache) sebelum paint: tanpa token = branding global. Lihat lib/branding-cache.ts. */}
        <script dangerouslySetInnerHTML={{ __html: bootBrandingScript }} />
      </head>
      <body className={inter.className}>
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem
          disableTransitionOnChange
        >
          <QueryProvider>
            <BrandThemeProvider>{children}</BrandThemeProvider>
          </QueryProvider>
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
