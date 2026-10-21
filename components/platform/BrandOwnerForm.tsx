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
} from "@/components/role-access/MemberForm";
import { useAddPlatformBrandOwner } from "@/hooks/usePlatformBrands";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/lib/utils";
import type { ApiPlatformBrand } from "@/types/api";

interface BrandOwnerFormProps {
  /** Brand tujuan; null = dialog tertutup. */
  brand: ApiPlatformBrand | null;
  onClose: () => void;
}

/** Dialog "Tambah Owner" sebuah brand (platform admin). Role selalu Owner. */
export function BrandOwnerForm({ brand, onClose }: BrandOwnerFormProps) {
  const { toast } = useToast();
  const addOwnerMutation = useAddPlatformBrandOwner();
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
      await addOwnerMutation.mutateAsync({ brandId: brand.id, payload: toNewMemberPayload(values) });
      toast({ title: "Berhasil", description: `Owner ditambahkan ke ${brand.name}`, variant: "success" });
      onClose();
    } catch (error) {
      toast({ title: "Gagal menambahkan Owner", description: getApiErrorMessage(error), variant: "destructive" });
    }
  };

  return (
    <Dialog open={Boolean(brand)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Tambah Owner</DialogTitle>
          <DialogDescription>
            User akan ditambahkan sebagai Owner brand <span className="font-medium">{brand?.name}</span>.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <NewMemberFields register={register} errors={errors} />
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={addOwnerMutation.isPending}>
              Batal
            </Button>
            <Button type="submit" variant="gradient" isLoading={addOwnerMutation.isPending}>
              Tambah Owner
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
