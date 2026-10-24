"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FormFieldWrapper, Input, Textarea } from "@/components/ui/input";
import { useCreatePlatformBrand } from "@/hooks/usePlatformBrands";
import { useToast } from "@/hooks/use-toast";
import { SLUG_PATTERN } from "@/lib/role-access";
import { getApiErrorMessage } from "@/lib/utils";
import type { CreateBrandPayload } from "@/types/api";

const brandSchema = z.object({
  name: z.string().trim().min(1, "Nama wajib diisi").max(100, "Nama maksimal 100 karakter"),
  slug: z
    .string()
    .trim()
    .min(1, "Slug wajib diisi")
    .max(100, "Slug maksimal 100 karakter")
    .regex(SLUG_PATTERN, "Slug hanya boleh huruf kecil, angka, dan tanda hubung"),
  email: z.string().trim().refine((v) => v === "" || z.string().email().safeParse(v).success, "Email tidak valid"),
  phoneNumber: z.string().trim().refine((v) => v === "" || /^\d+$/.test(v), "Nomor telepon harus berupa angka"),
  address: z.string().trim().max(500, "Alamat maksimal 500 karakter"),
});

type BrandFormValues = z.infer<typeof brandSchema>;

const EMPTY: BrandFormValues = { name: "", slug: "", email: "", phoneNumber: "", address: "" };

/** Field opsional yang kosong tidak dikirim (API menolak string kosong). */
function toPayload(values: BrandFormValues): CreateBrandPayload {
  const optional = (v: string) => (v.trim() ? v.trim() : undefined);
  return {
    name: values.name.trim(),
    slug: values.slug.trim(),
    email: optional(values.email),
    phoneNumber: optional(values.phoneNumber),
    address: optional(values.address),
  };
}

interface BrandFormProps {
  onDone: () => void;
}

/** Form buat brand baru (platform admin). Slug divalidasi langsung saat diketik. */
export function BrandForm({ onDone }: BrandFormProps) {
  const { toast } = useToast();
  const createMutation = useCreatePlatformBrand();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<BrandFormValues>({
    resolver: zodResolver(brandSchema),
    mode: "onChange",
    defaultValues: EMPTY,
  });

  const onSubmit = async (values: BrandFormValues) => {
    try {
      await createMutation.mutateAsync(toPayload(values));
      toast({ title: "Berhasil", description: `Brand ${values.name} berhasil dibuat`, variant: "success" });
      reset(EMPTY);
      onDone();
    } catch (error) {
      toast({ title: "Gagal membuat brand", description: getApiErrorMessage(error), variant: "destructive" });
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Buat Brand</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4 sm:grid-cols-2">
          <FormFieldWrapper label="Nama" required error={errors.name?.message}>
            <Input placeholder="Mis. Toko Contoh Bandung" error={Boolean(errors.name)} {...register("name")} />
          </FormFieldWrapper>
          <FormFieldWrapper
            label="Slug"
            required
            error={errors.slug?.message}
            helper="Huruf kecil, angka, dan tanda hubung (mis. toko-contoh-bandung)"
          >
            <Input placeholder="toko-contoh-bandung" error={Boolean(errors.slug)} {...register("slug")} />
          </FormFieldWrapper>
          <FormFieldWrapper label="Email" error={errors.email?.message}>
            <Input type="email" placeholder="opsional" error={Boolean(errors.email)} {...register("email")} />
          </FormFieldWrapper>
          <FormFieldWrapper label="Nomor Telepon" error={errors.phoneNumber?.message}>
            <Input inputMode="numeric" placeholder="opsional" error={Boolean(errors.phoneNumber)} {...register("phoneNumber")} />
          </FormFieldWrapper>
          <FormFieldWrapper label="Alamat" error={errors.address?.message} className="sm:col-span-2">
            <Textarea placeholder="opsional" error={Boolean(errors.address)} {...register("address")} />
          </FormFieldWrapper>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="outline" onClick={onDone} disabled={createMutation.isPending}>
              Batal
            </Button>
            <Button type="submit" variant="gradient" isLoading={createMutation.isPending}>
              Buat Brand
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
