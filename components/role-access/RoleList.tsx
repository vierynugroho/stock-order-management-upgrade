"use client";

import { useState } from "react";
import { Eye, Pencil, Plus, ShieldCheck, Trash2, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/primitives";
import { LoadingState } from "@/components/shared/LoadingState";
import { ErrorState } from "@/components/shared/ErrorState";
import { RoleForm } from "@/components/role-access/RoleForm";
import { useDeleteRole, usePermissionCatalog, useRoles } from "@/hooks/useRoles";
import { useToast } from "@/hooks/use-toast";
import { roleDeleteBlockReason } from "@/lib/role-access";
import { getApiErrorMessage } from "@/lib/utils";
import type { ApiRole } from "@/types/api";

type Editing = { mode: "create" } | { mode: "edit"; role: ApiRole } | null;

/** Tab Role: daftar role brand aktif + form role (matriks permission). Butuh `role.manage`. */
export function RoleList() {
  const { toast } = useToast();
  const rolesQuery = useRoles();
  const catalogQuery = usePermissionCatalog();
  const deleteMutation = useDeleteRole();
  const [editing, setEditing] = useState<Editing>(null);
  const [toDelete, setToDelete] = useState<ApiRole | null>(null);

  if (rolesQuery.isLoading || catalogQuery.isLoading) return <LoadingState />;
  if (rolesQuery.isError || catalogQuery.isError) {
    return (
      <ErrorState
        message="Gagal memuat data role"
        onRetry={() => {
          rolesQuery.refetch();
          catalogQuery.refetch();
        }}
      />
    );
  }

  const roles = rolesQuery.data ?? [];
  const groups = catalogQuery.data ?? [];

  if (editing) {
    return (
      <RoleForm
        key={editing.mode === "edit" ? editing.role.id : "new"}
        role={editing.mode === "edit" ? editing.role : undefined}
        groups={groups}
        onDone={() => setEditing(null)}
      />
    );
  }

  const confirmDelete = () => {
    if (!toDelete) return;
    deleteMutation.mutate(toDelete.id, {
      onSuccess: () => {
        toast({ title: "Berhasil", description: `Role ${toDelete.name} dihapus`, variant: "success" });
        setToDelete(null);
      },
      onError: (error) => {
        toast({ title: "Gagal menghapus role", description: getApiErrorMessage(error), variant: "destructive" });
        setToDelete(null);
      },
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button variant="gradient" onClick={() => setEditing({ mode: "create" })}>
          <Plus className="mr-2 h-4 w-4" />
          Tambah Role
        </Button>
      </div>

      {roles.length === 0 ? (
        <Card>
          <EmptyState icon={<ShieldCheck className="h-8 w-8 text-teal" />} title="Belum ada role" />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {roles.map((role) => {
            const deleteBlocked = roleDeleteBlockReason(role);
            return (
              <Card key={role.id} className="p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <p className="font-semibold truncate">{role.name}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {role.isBrandAdmin && <Badge variant="purple" size="sm">Brand Admin</Badge>}
                      {role.isDefault && <Badge variant="secondary" size="sm">Bawaan</Badge>}
                    </div>
                  </div>
                  <div className="text-right text-xs text-muted-foreground space-y-1 shrink-0">
                    <p className="flex items-center justify-end gap-1">
                      <Users className="h-3.5 w-3.5" />
                      {role.memberCount} anggota
                    </p>
                    <p>{role.permissionCodes.length} permission</p>
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={() => setEditing({ mode: "edit", role })}>
                    {role.isBrandAdmin ? <Eye className="mr-1.5 h-4 w-4" /> : <Pencil className="mr-1.5 h-4 w-4" />}
                    {role.isBrandAdmin ? "Lihat" : "Edit"}
                  </Button>
                  {/* span: tooltip tetap tampil walau tombol disabled. */}
                  <span title={deleteBlocked ?? undefined}>
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-destructive"
                      disabled={Boolean(deleteBlocked)}
                      onClick={() => setToDelete(role)}
                    >
                      <Trash2 className="mr-1.5 h-4 w-4" />
                      Hapus
                    </Button>
                  </span>
                </div>
                {deleteBlocked && <p className="text-xs text-muted-foreground text-right">{deleteBlocked}</p>}
              </Card>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(toDelete)}
        onOpenChange={(open) => !open && setToDelete(null)}
        title={`Hapus role ${toDelete?.name ?? ""}?`}
        description="Role yang dihapus tidak dapat dikembalikan."
        confirmText="Hapus"
        onConfirm={confirmDelete}
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
