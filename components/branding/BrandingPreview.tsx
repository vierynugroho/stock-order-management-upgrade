import { contrastForeground, type BrandColors } from "@/lib/branding";

const hsl = (triplet: string) => `hsl(${triplet})`;

/** Kartu pratinjau satu mode; warna latar/teks kartu mengikuti token globals.css untuk mode tersebut. */
function PreviewCard({
  mode,
  primary,
  secondary,
  appName,
}: {
  mode: "light" | "dark";
  primary: string;
  secondary: string;
  appName: string;
}) {
  const surface = mode === "light" ? { bg: "#FFFFFF", fg: "#030712", muted: "#6B7280", border: "#E5E7EB" } : { bg: "#030B1A", fg: "#E2E8F0", muted: "#94A3B8", border: "#1E293B" };
  return (
    <div className="rounded-xl border p-4 space-y-3" style={{ background: surface.bg, color: surface.fg, borderColor: surface.border }}>
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">{appName}</p>
        <span className="text-[11px]" style={{ color: surface.muted }}>
          {mode === "light" ? "Light" : "Dark"}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        <span
          className="rounded-lg px-3 py-1.5 text-sm font-medium"
          style={{ background: primary, color: hsl(contrastForeground(primary)) }}
        >
          Tombol utama
        </span>
        <span
          className="rounded-lg px-3 py-1.5 text-sm font-medium"
          style={{ background: secondary, color: hsl(contrastForeground(secondary)) }}
        >
          Sekunder
        </span>
      </div>
      <p className="text-xs" style={{ color: surface.muted }}>
        Tautan{" "}
        <span className="font-medium underline" style={{ color: primary }}>
          berwarna primary
        </span>
      </p>
    </div>
  );
}

/** Pratinjau warna light & dark berdampingan. */
export function BrandingPreview({ colors, appName }: { colors: BrandColors; appName: string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <PreviewCard mode="light" primary={colors.primaryLight} secondary={colors.secondaryLight} appName={appName} />
      <PreviewCard mode="dark" primary={colors.primaryDark} secondary={colors.secondaryDark} appName={appName} />
    </div>
  );
}
