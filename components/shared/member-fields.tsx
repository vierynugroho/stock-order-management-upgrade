"use client";

import type { FieldErrors, UseFormRegister } from "react-hook-form";
import { z } from "zod";
import { FormFieldWrapper, Input } from "@/components/ui/input";
import type { NewMemberPayload } from "@/types/api";

// Field identitas anggota baru, dipakai form "Tambah anggota" (Role Access) & "Tambah Brand Admin" (Platform).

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

/** Kelas <select> native yang selaras dengan komponen Input. */
export const SELECT_CLASS =
  "flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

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
