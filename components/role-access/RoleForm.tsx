"use client";

import { useMemo } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { AlertTriangle, ArrowLeft, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, FormFieldWrapper } from "@/components/ui/input";
import { PermissionMatrix } from "@/components/role-access/PermissionMatrix";
import { usePermissions } from "@/hooks/usePermissions";
import { useCreateRole, useUpdateRole } from "@/hooks/useRoles";
import { useToast } from "@/hooks/use-toast";
import { codesMissingFromActor } from "@/lib/role-access";
import { getApiErrorMessage } from "@/lib/utils";
import type { ApiRole, PermissionGroup } from "@/types/api";

const roleSchema = z.object({
  name: z.string().trim().min(1, "Nama role wajib diisi").max(50, "Nama role maksimal 50 karakter"),
  permissionCodes: z.array(z.string()),
});

type RoleFormValues = z.infer<typeof roleSchema>;

interface RoleFormProps {
  /** Role yang diedit; undefined = buat role baru. */
  role?: ApiRole;
  groups: PermissionGroup[];
  onDone: () => void;
}

/**
 * Form role: nama + matriks permission. Brand Admin = read-only seluruhnya; role bawaan lain = nama read-only
 * (API menolak rename). Permission yang tidak dimiliki pelaku tidak bisa dicentang/dihapus centangnya.
 */
export function RoleForm({ role, groups, onDone }: RoleFormProps) {
  const { toast } = useToast();
  const { permissions, activeBrand, brands } = usePermissions();
  const createMutation = useCreateRole();
  const updateMutation = useUpdateRole();

  const isEdit = Boolean(role);
  const readOnly = Boolean(role?.isBrandAdmin);
  const nameLocked = readOnly || Boolean(role?.isDefault);
  const ownRoleId = brands.find((b) => b.id === activeBrand?.id)?.role?.id ?? null;

  const {
    control,
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<RoleFormValues>({
    resolver: zodResolver(roleSchema),
    defaultValues: { name: role?.name ?? "", permissionCodes: role?.permissionCodes ?? [] },
  });

  const selectedCodes = watch("permissionCodes");
  const missing = useMemo(
    () => (readOnly ? [] : codesMissingFromActor(selectedCodes, { permissions })),
    [readOnly, selectedCodes, permissions]
  );

  const isPending = createMutation.isPending || updateMutation.isPending;

  const onSubmit = async (data: RoleFormValues) => {
    try {
      if (role) {
        await updateMutation.mutateAsync({ id: role.id, payload: data, affectsActor: role.id === ownRoleId });
        toast({ title: "Berhasil", description: "Role berhasil diperbarui", variant: "success" });
      } else {
        await createMutation.mutateAsync(data);
        toast({ title: "Berhasil", description: "Role berhasil dibuat", variant: "success" });
      }
      onDone();
    } catch (error) {
      toast({
        title: role ? "Gagal memperbarui role" : "Gagal membuat role",
        description: getApiErrorMessage(error),
        variant: "destructive",
      });
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center gap-3 space-y-0">
        <Button type="button" variant="ghost" size="icon" onClick={onDone} aria-label="Kembali">
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <CardTitle className="flex items-center gap-2">
          {readOnly && <Lock className="h-4 w-4 text-muted-foreground" />}
          {readOnly ? `Role ${role?.name}` : isEdit ? `Edit Role ${role?.name}` : "Tambah Role"}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          <FormFieldWrapper
            label="Nama Role"
            required
            error={errors.name?.message}
            helper={
              readOnly
                ? "Role Brand Admin selalu memiliki semua permission dan tidak bisa diubah."
                : nameLocked
                  ? "Nama role bawaan tidak bisa diubah."
                  : undefined
            }
          >
            <Input
              {...register("name")}
              placeholder="Mis. Kasir"
              readOnly={nameLocked}
              error={Boolean(errors.name)}
              className={nameLocked ? "bg-muted cursor-not-allowed" : ""}
            />
          </FormFieldWrapper>

          <div className="space-y-2">
            <p className="text-sm font-medium">Permission</p>
            {missing.length > 0 && (
              <div className="flex gap-2 rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm text-warning">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  Role ini berisi permission yang tidak Anda miliki ({missing.join(", ")}). Perubahan akan ditolak
                  server selama permission tersebut masih tercentang, dan Anda tidak bisa menghapusnya.
                </span>
              </div>
            )}
            <Controller
              control={control}
              name="permissionCodes"
              render={({ field }) => (
                <PermissionMatrix
                  groups={groups}
                  value={field.value}
                  onChange={field.onChange}
                  actorPermissions={permissions}
                  readOnly={readOnly}
                  defaultExpanded={!isEdit}
                />
              )}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onDone} disabled={isPending}>
              {readOnly ? "Tutup" : "Batal"}
            </Button>
            {!readOnly && (
              <Button type="submit" variant="gradient" isLoading={isPending}>
                {isEdit ? "Simpan Perubahan" : "Buat Role"}
              </Button>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
