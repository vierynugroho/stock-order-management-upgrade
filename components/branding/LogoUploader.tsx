"use client";

import { useRef, useState } from "react";
import { Boxes, Loader2, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUploadLogo } from "@/hooks/useBranding";
import { LOGO_ACCEPT, validateLogoFile } from "@/lib/branding";
import { getApiErrorMessage } from "@/lib/utils";

interface LogoUploaderProps {
  /** URL logo saat ini (null = tanpa logo). */
  value: string | null;
  onChange: (url: string | null) => void;
  /** Teks saat tanpa logo, mis. "Memakai logo global". */
  emptyHint: string;
  disabled?: boolean;
}

/**
 * Upload logo lewat POST /api/uploads/logo (PNG/JPEG/WEBP ≤ 2 MB) → URL dimasukkan ke form; URL baru tersimpan saat
 * form disimpan. Brand aktif = logo brand (butuh shop.manage); mode Global = logo aplikasi.
 */
export function LogoUploader({ value, onChange, emptyHint, disabled = false }: LogoUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const upload = useUploadLogo();
  const [error, setError] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const invalid = validateLogoFile(file);
    if (invalid) {
      setError(invalid);
      return;
    }
    try {
      onChange(await upload.mutateAsync(file));
    } catch (err) {
      setError(getApiErrorMessage(err, "Upload logo gagal"));
    }
  };

  const showImage = value && failedSrc !== value;

  return (
    <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={disabled || upload.isPending}
        className="relative flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border-2 border-dashed bg-muted/30 transition-colors hover:border-primary disabled:cursor-not-allowed"
        aria-label="Pilih file logo"
      >
        {upload.isPending ? (
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        ) : showImage ? (
          // URL dari storage (local /uploads atau S3/R2): <img> biasa, next/image butuh domain terdaftar.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="Logo" className="h-full w-full object-contain p-1" onError={() => setFailedSrc(value)} />
        ) : (
          <Boxes className="h-8 w-8 text-muted-foreground" />
        )}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={LOGO_ACCEPT}
        className="hidden"
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => inputRef.current?.click()} disabled={disabled || upload.isPending}>
            <Upload className="mr-2 h-4 w-4" />
            {value ? "Ganti logo" : "Upload logo"}
          </Button>
          {value && (
            <Button type="button" variant="outline" size="sm" onClick={() => onChange(null)} disabled={disabled || upload.isPending}>
              <Trash2 className="mr-2 h-4 w-4" />
              Hapus
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {value ? (failedSrc === value ? "Logo gagal dimuat" : "PNG, JPEG, atau WEBP, maks. 2 MB") : emptyHint}
        </p>
        {error && <p className="text-xs text-destructive">{error}</p>}
      </div>
    </div>
  );
}
