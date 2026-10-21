"use client";

import { useEffect } from "react";
import { useForm, type FieldErrors, type UseFormRegister } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormFieldWrapper, Input } from "@/components/ui/input";
import { useAddMember } from "@/hooks/useMembers";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/lib/utils";
import type { ApiRole, NewMemberPayload } from "@/types/api";

/** Field identitas anggota baru (dipakai juga oleh form "Tambah Owner" platform). */
export const newMemberSchema = z.object({
  email: z.string().trim().min(1, "Email wajib diisi").email("Email tidak valid"),
  fullname: z.string().trim().max(100, "Nama maksimal 100 karakter"),
  password: z.string().refine((v) => v === "" || v.length >= 8, "Password minimal 8 karakter"),
});

export type NewMemberValues = z.infer<typeof newMemberSchema>;

export const EMPTY_NEW_MEMBER: NewMemberValues = { email: "", fullname: "", password: "" };

/** Field kosong tidak dikirim: untuk email yang sudah terdaftar API hanya menautkan user. */
export function toNewMemberPayload(values: NewMemberValues): NewMemberPayload {
  return {
    email: values.email.trim(),
    ...(values.fullname.trim() ? { fullname: values.fullname.trim() } : {}),
    ...(values.password ? { password: values.password } : {}),
  };
}

export const NEW_MEMBER_HELPER =
  "Nama lengkap & password hanya dipakai bila email belum terdaftar (akun baru dibuat). Bila email sudah terdaftar, user hanya ditautkan dan data akunnya tidak diubah.";

interface NewMemberFieldsProps<T extends NewMemberValues> {
  register: UseFormRegister<T>;
  errors: FieldErrors<NewMemberValues>;
}

export function NewMemberFields<T extends NewMemberValues>({ register, errors }: NewMemberFieldsProps<T>) {
  // register bertipe generik; field identitas selalu ada di T.
  const reg = register as unknown as UseFormRegister<NewMemberValues>;
  return (
    <>
      <FormFieldWrapper label="Email" required error={errors.email?.message}>
        <Input type="email" autoComplete="off" placeholder="nama@contoh.com" error={Boolean(errors.email)} {...reg("email")} />
      </FormFieldWrapper>
      <p className="text-xs text-muted-foreground rounded-lg bg-muted/50 p-3">{NEW_MEMBER_HELPER}</p>
      <FormFieldWrapper label="Nama Lengkap" error={errors.fullname?.message}>
        <Input placeholder="Wajib untuk email baru" error={Boolean(errors.fullname)} {...reg("fullname")} />
      </FormFieldWrapper>
      <FormFieldWrapper label="Password" error={errors.password?.message} helper="Minimal 8 karakter, wajib untuk email baru">
        <Input type="password" autoComplete="new-password" error={Boolean(errors.password)} {...reg("password")} />
      </FormFieldWrapper>
    </>
  );
}

const memberSchema = newMemberSchema.extend({
  roleId: z.string().min(1, "Role wajib dipilih"),
});

type MemberFormValues = z.infer<typeof memberSchema>;

export const SELECT_CLASS =
  "flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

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
