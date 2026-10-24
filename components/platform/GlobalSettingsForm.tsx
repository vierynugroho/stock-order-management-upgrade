"use client";

import { useState } from "react";
import { ImageIcon, Paintbrush, RotateCcw, Save, Type } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FormFieldWrapper, Input } from "@/components/ui/input";
import { LoadingState } from "@/components/shared/LoadingState";
import { ErrorState } from "@/components/shared/ErrorState";
import { ColorField } from "@/components/branding/ColorField";
import { BrandingPreview } from "@/components/branding/BrandingPreview";
import { LogoUploader } from "@/components/branding/LogoUploader";
import { useAppSettings, useUpdateAppSettings } from "@/hooks/useBranding";
import { useToast } from "@/hooks/use-toast";
import {
  BRANDING_COLOR_FIELDS,
  buildColorPatch,
  COLOR_FIELD_LABELS,
  DEFAULT_BRANDING,
  mergeBrandColors,
  type NullableBrandColors,
} from "@/lib/branding";
import { getApiErrorMessage } from "@/lib/utils";
import type { AppSettings } from "@/types/api";

interface FormState {
  appName: string;
  logo: string | null;
  /** null = palet bawaan (server menyimpan default kolom). */
  colors: NullableBrandColors;
}

const fromSettings = (s: AppSettings): FormState => ({
  appName: s.appName,
  logo: s.logo,
  colors: {
    primaryLight: s.primaryLight,
    secondaryLight: s.secondaryLight,
    primaryDark: s.primaryDark,
    secondaryDark: s.secondaryDark,
  },
});

export function GlobalSettingsForm() {
  const query = useAppSettings();
  if (query.isLoading) return <LoadingState />;
  if (query.isError || !query.data) {
    return <ErrorState message="Gagal memuat pengaturan global" onRetry={() => query.refetch()} />;
  }
  // key = updatedAt: form diisi ulang dari server setelah tersimpan.
  return <GlobalSettingsEditor key={query.data.updatedAt} settings={query.data} />;
}

function GlobalSettingsEditor({ settings }: { settings: AppSettings }) {
  const { toast } = useToast();
  const update = useUpdateAppSettings();
  const [form, setForm] = useState<FormState>(() => fromSettings(settings));
  const appName = form.appName.trim();
  const nameError = appName.length === 0 ? "Nama aplikasi wajib diisi" : appName.length > 100 ? "Maksimal 100 karakter" : null;
  const effective = mergeBrandColors(form.colors, DEFAULT_BRANDING);

  const setColor = (field: keyof NullableBrandColors, value: string | null) =>
    setForm((prev) => ({ ...prev, colors: { ...prev.colors, [field]: value } }));

  const resetColors = () =>
    setForm((prev) => ({
      ...prev,
      colors: { primaryLight: null, secondaryLight: null, primaryDark: null, secondaryDark: null },
    }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (nameError) return;
    try {
      await update.mutateAsync({ appName, logo: form.logo, ...buildColorPatch(form.colors) });
      toast({ title: "Berhasil", description: "Pengaturan global disimpan.", variant: "success" });
    } catch (error) {
      toast({
        title: "Gagal",
        description: getApiErrorMessage(error, "Gagal menyimpan pengaturan global"),
        variant: "destructive",
      });
    }
  };

  return (
    <form onSubmit={save} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Type className="h-5 w-5" /> Identitas Aplikasi
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <FormFieldWrapper label="Nama aplikasi" required error={nameError ?? undefined}>
            <Input
              value={form.appName}
              maxLength={100}
              error={Boolean(nameError)}
              onChange={(e) => setForm((prev) => ({ ...prev, appName: e.target.value }))}
            />
          </FormFieldWrapper>
          <div className="space-y-2">
            <p className="text-sm font-medium flex items-center gap-2">
              <ImageIcon className="h-4 w-4" /> Logo aplikasi
            </p>
            <LogoUploader
              value={form.logo}
              onChange={(logo) => setForm((prev) => ({ ...prev, logo }))}
              emptyHint="Tanpa logo: memakai ikon bawaan"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <Paintbrush className="h-5 w-5" /> Warna Default
          </CardTitle>
          <Button type="button" variant="outline" size="sm" onClick={resetColors}>
            <RotateCcw className="mr-2 h-4 w-4" />
            Reset ke default
          </Button>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            {BRANDING_COLOR_FIELDS.map((field) => (
              <ColorField
                key={field}
                label={COLOR_FIELD_LABELS[field]}
                value={form.colors[field]}
                fallback={DEFAULT_BRANDING[field]}
                onChange={(value) => setColor(field, value)}
                resetLabel="Pakai warna bawaan"
              />
            ))}
          </div>
          <BrandingPreview colors={effective} appName={appName || DEFAULT_BRANDING.appName} />
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" isLoading={update.isPending} disabled={Boolean(nameError)}>
          <Save className="mr-2 h-4 w-4" /> Simpan
        </Button>
      </div>
    </form>
  );
}
