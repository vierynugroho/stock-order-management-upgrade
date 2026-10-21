"use client";

import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  EMPTY_NEW_MEMBER,
  NewMemberFields,
  newMemberSchema,
  toNewMemberPayload,
  type NewMemberValues,
} from "@/components/shared/member-fields";
import { useAddPlatformBrandAdmin } from "@/hooks/usePlatformBrands";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/lib/utils";
import type { ApiPlatformBrand } from "@/types/api";

interface BrandAdminFormProps {
  /** Brand tujuan; null = dialog tertutup. */
  brand: ApiPlatformBrand | null;
  onClose: () => void;
}

/** Dialog "Tambah Brand Admin" sebuah brand (Superadmin). Role selalu Brand Admin. */
export function BrandAdminForm({ brand, onClose }: BrandAdminFormProps) {
  const { toast } = useToast();
  const addBrandAdminMutation = useAddPlatformBrandAdmin();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<NewMemberValues>({
    resolver: zodResolver(newMemberSchema),
    defaultValues: EMPTY_NEW_MEMBER,
  });

  useEffect(() => {
    if (brand) reset(EMPTY_NEW_MEMBER);
  }, [brand, reset]);

  const onSubmit = async (values: NewMemberValues) => {
    if (!brand) return;
    try {
      await addBrandAdminMutation.mutateAsync({ brandId: brand.id, payload: toNewMemberPayload(values) });
      toast({ title: "Berhasil", description: `Brand Admin ditambahkan ke ${brand.name}`, variant: "success" });
      onClose();
    } catch (error) {
      toast({ title: "Gagal menambahkan Brand Admin", description: getApiErrorMessage(error), variant: "destructive" });
    }
  };

  return (
    <Dialog open={Boolean(brand)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Tambah Brand Admin</DialogTitle>
          <DialogDescription>
            User akan ditambahkan sebagai Brand Admin di brand <span className="font-medium">{brand?.name}</span>.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <NewMemberFields register={register} errors={errors} />
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={addBrandAdminMutation.isPending}>
              Batal
            </Button>
            <Button type="submit" variant="gradient" isLoading={addBrandAdminMutation.isPending}>
              Tambah Brand Admin
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
