"use client";

import { useId, useState } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { normalizeHexInput } from "@/lib/branding";
import { cn } from "@/lib/utils";

interface ColorFieldProps {
  label: string;
  /** Warna tersimpan; null = memakai `fallback` (default). */
  value: string | null;
  /** Warna yang berlaku bila `value` null (palet bawaan / warna global). */
  fallback: string;
  onChange: (value: string | null) => void;
  /** Label tombol kembali ke default, mis. "Pakai default global". */
  resetLabel: string;
  disabled?: boolean;
}

/** Color picker (input color + hex) dengan tombol kembali ke default. */
export function ColorField({ label, value, fallback, onChange, resetLabel, disabled = false }: ColorFieldProps) {
  const effective = value ?? fallback;
  // Teks hex yang sedang diketik; null = tampilkan nilai efektif.
  const [draft, setDraft] = useState<string | null>(null);
  const invalid = draft !== null && normalizeHexInput(draft) === null;
  const id = useId();

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        {value === null && <span className="text-[11px] text-muted-foreground">Default</span>}
      </div>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label} (pemilih warna)`}
          value={effective.toLowerCase()}
          disabled={disabled}
          onChange={(e) => {
            setDraft(null);
            onChange(e.target.value.toUpperCase());
          }}
          className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border bg-background p-1 disabled:cursor-not-allowed"
        />
        <Input
          id={id}
          value={draft ?? effective}
          disabled={disabled}
          maxLength={7}
          error={invalid}
          className="font-mono uppercase"
          onChange={(e) => {
            const text = e.target.value;
            setDraft(text);
            const hex = normalizeHexInput(text);
            if (hex) onChange(hex);
          }}
          onBlur={() => setDraft(null)}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          title={resetLabel}
          aria-label={`${resetLabel}: ${label}`}
          disabled={disabled || value === null}
          onClick={() => {
            setDraft(null);
            onChange(null);
          }}
          className={cn("shrink-0", value === null && "opacity-40")}
        >
          <RotateCcw className="h-4 w-4" />
        </Button>
      </div>
      {invalid && <p className="text-xs text-destructive">Format hex #RRGGBB</p>}
    </div>
  );
}
