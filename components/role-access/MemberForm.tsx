"use client";

import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormFieldWrapper } from "@/components/ui/input";
import {
  EMPTY_NEW_MEMBER,
  NewMemberFields,
  newMemberSchema,
  SELECT_CLASS,
  toNewMemberPayload,
} from "@/components/shared/member-fields";
import { useAddMember } from "@/hooks/useMembers";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/lib/utils";
import type { ApiRole } from "@/types/api";

const memberSchema = newMemberSchema.extend({
  roleId: z.string().min(1, "Role wajib dipilih"),
});

type MemberFormValues = z.infer<typeof memberSchema>;

interface MemberFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Role yang boleh diberikan pelaku (sudah difilter). */
  roleOptions: ApiRole[];
}

/** Dialog "Tambah anggota" brand aktif. */
export function MemberForm({ open, onOpenChange, roleOptions }: MemberFormProps) {
  const { toast } = useToast();
  const addMutation = useAddMember();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<MemberFormValues>({
    resolver: zodResolver(memberSchema),
    defaultValues: { ...EMPTY_NEW_MEMBER, roleId: "" },
  });

  useEffect(() => {
    if (open) reset({ ...EMPTY_NEW_MEMBER, roleId: "" });
  }, [open, reset]);

  const onSubmit = async (values: MemberFormValues) => {
    try {
      await addMutation.mutateAsync({ ...toNewMemberPayload(values), roleId: values.roleId });
      toast({ title: "Berhasil", description: "Anggota berhasil ditambahkan", variant: "success" });
      onOpenChange(false);
    } catch (error) {
      toast({ title: "Gagal menambahkan anggota", description: getApiErrorMessage(error), variant: "destructive" });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Tambah anggota</DialogTitle>
          <DialogDescription>Tambahkan user ke brand ini dengan role tertentu.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <NewMemberFields register={register} errors={errors} />
          <FormFieldWrapper
            label="Role"
            required
            error={errors.roleId?.message}
            helper="Hanya role yang permission-nya Anda miliki yang bisa diberikan."
          >
            <select className={SELECT_CLASS} {...register("roleId")}>
              <option value="">Pilih role</option>
              {roleOptions.map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
            </select>
          </FormFieldWrapper>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={addMutation.isPending}>
              Batal
            </Button>
            <Button type="submit" variant="gradient" isLoading={addMutation.isPending}>
              Tambah
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
