"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Textarea, FormFieldWrapper } from "@/components/ui/input";
import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { settingSchema, SettingFormValues } from "@/schemas/zod.schemas";
import { Save, Store, FileText, Paintbrush, ImageIcon } from "lucide-react";
import { useShop, useUpdateShop } from "@/hooks/useShops";
import { usePublicBranding } from "@/hooks/useBranding";
import { useToast } from "@/hooks/use-toast";
import { LoadingState } from "@/components/shared/LoadingState";
import { ColorField } from "@/components/branding/ColorField";
import { BrandingPreview } from "@/components/branding/BrandingPreview";
import { LogoUploader } from "@/components/branding/LogoUploader";
import {
  BRANDING_COLOR_FIELDS,
  buildColorPatch,
  COLOR_FIELD_LABELS,
  mergeBrandColors,
  resolveBranding,
  type NullableBrandColors,
} from "@/lib/branding";
import { getApiErrorMessage } from "@/lib/utils";
import type { ApiShop } from "@/types/api";

const NO_COLORS: NullableBrandColors = { primaryLight: null, secondaryLight: null, primaryDark: null, secondaryDark: null };

const colorsOf = (shop: ApiShop): NullableBrandColors => ({
  primaryLight: shop.primaryLight ?? null,
  secondaryLight: shop.secondaryLight ?? null,
  primaryDark: shop.primaryDark ?? null,
  secondaryDark: shop.secondaryDark ?? null,
});

export default function SettingForm() {
  const { toast } = useToast();

  const { data: shop, isLoading } = useShop();
  const { mutateAsync: updateShop, isPending } = useUpdateShop();
  // Default global (app_settings) untuk "Pakai default global" & pratinjau; endpoint publik karena Brand Admin bukan
  // platform admin.
  const { data: publicBranding } = usePublicBranding();
  const global = resolveBranding(null, publicBranding);

  // Branding brand: logo URL (null = logo global), warna (null = warna global).
  const [logo, setLogo] = useState<string | null>(null);
  const [colors, setColors] = useState<NullableBrandColors>(NO_COLORS);

  const { register, handleSubmit, reset, formState: { errors } } = useForm<SettingFormValues>({
    resolver: zodResolver(settingSchema),
  });

  useEffect(() => {
    if (!shop) return;

    reset({
      storeName: shop.name,
      phone: shop.phoneNumber,
      address: shop.address,
      description: shop.description ?? "",
      email: shop.email ?? "",
      owner: shop.owner ?? "",
    });

    // Sinkronkan state branding dengan data toko yang (baru) dimuat dari server.
    setLogo(shop.logo || null);
    setColors(colorsOf(shop));
  }, [shop, reset]);

  const onSubmit = async (values: SettingFormValues) => {
    try {
      await updateShop({
        name: values.storeName,
        phoneNumber: values.phone,
        address: values.address,
        // Deskripsi & owner selalu dikirim: "" mengosongkannya (skema shop menerima string, menolak null).
        // Email hanya bila diisi: skema shop menolak "" dan null (`z.string().email().optional()`), jadi email belum
        // bisa dikosongkan tanpa perubahan server.
        description: values.description ?? "",
        owner: values.owner ?? "",
        ...(values.email ? { email: values.email } : {}),
        logo,
        ...buildColorPatch(colors),
      });
      toast({
        title: "Success",
        description: "Berhasil memperbaharui data.",
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Gagal",
        description: getApiErrorMessage(error, "Gagal memperbaharui data toko"),
        variant: "destructive",
      });
    }
  };

  if (isLoading) {
    return <LoadingState />;
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Store className="h-5 w-5" /> Informasi Toko
          </CardTitle>
        </CardHeader>

        <CardContent className="space-y-4">
          <FormFieldWrapper label="Nama Toko" error={errors.storeName?.message}>
            <Input {...register("storeName")} />
          </FormFieldWrapper>

          <FormFieldWrapper label="Email" error={errors.email?.message}>
            <Input type="email" {...register("email")} />
          </FormFieldWrapper>

          <FormFieldWrapper label="Phone" error={errors.phone?.message}>
            <Input {...register("phone")} />
          </FormFieldWrapper>

          <FormFieldWrapper label="Owner" error={errors.owner?.message}>
            <Input {...register("owner")} />
          </FormFieldWrapper>

          <FormFieldWrapper label="Alamat" error={errors.address?.message}>
            <Input {...register("address")} />
          </FormFieldWrapper>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Paintbrush className="h-5 w-5" /> Branding
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2">
            <p className="text-sm font-medium flex items-center gap-2">
              <ImageIcon className="h-4 w-4" /> Logo brand
            </p>
            <LogoUploader value={logo} onChange={setLogo} emptyHint="Tanpa logo brand: memakai logo global" />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {BRANDING_COLOR_FIELDS.map((field) => (
              <ColorField
                key={field}
                label={COLOR_FIELD_LABELS[field]}
                value={colors[field]}
                fallback={global[field]}
                onChange={(value) => setColors((prev) => ({ ...prev, [field]: value }))}
                resetLabel="Pakai default global"
              />
            ))}
          </div>
          <BrandingPreview colors={mergeBrandColors(colors, global)} appName={global.appName} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" /> Deskripsi
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Textarea {...register("description")} />
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" isLoading={isPending}>
          <Save className="mr-2 h-4 w-4" /> Simpan
        </Button>
      </div>
    </form>
  );
}
