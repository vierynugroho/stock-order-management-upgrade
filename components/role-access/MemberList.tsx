"use client";

import { useMemo, useState } from "react";
import { Info, Trash2, UserPlus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { LoadingState } from "@/components/shared/LoadingState";
import { ErrorState } from "@/components/shared/ErrorState";
import { MemberForm, SELECT_CLASS } from "@/components/role-access/MemberForm";
import { useCurrentUser } from "@/hooks/useAuth";
import { useChangeMemberRole, useMembers, useRemoveMember } from "@/hooks/useMembers";
import { usePermissions } from "@/hooks/usePermissions";
import { useRoles } from "@/hooks/useRoles";
import { useToast } from "@/hooks/use-toast";
import { isRoleAssignable, memberActionBlockReason } from "@/lib/role-access";
import { getApiErrorMessage } from "@/lib/utils";
import type { ApiMember } from "@/types/api";

/** Tab Anggota: daftar anggota brand aktif, ganti role, keluarkan, tambah. Butuh `user.invite`. */
export function MemberList() {
  const { toast } = useToast();
  const { can, permissions, isPlatformAdmin, role } = usePermissions();
  const { data: currentUser } = useCurrentUser();
  const userId = currentUser?.responseObject?.id ?? null;

  // Daftar role (`GET /roles`) butuh `role.manage`; tanpa itu pilihan role tidak tersedia.
  const canListRoles = can("role.manage");
  const membersQuery = useMembers();
  const rolesQuery = useRoles(canListRoles);
  const changeRoleMutation = useChangeMemberRole();
  const removeMutation = useRemoveMember();

  const [formOpen, setFormOpen] = useState(false);
  const [toRemove, setToRemove] = useState<ApiMember | null>(null);

  const actor = useMemo(() => ({ permissions, isPlatformAdmin, role, userId }), [permissions, isPlatformAdmin, role, userId]);
  const roles = useMemo(() => rolesQuery.data ?? [], [rolesQuery.data]);
  const assignableRoles = useMemo(() => roles.filter((r) => isRoleAssignable(r, actor)), [roles, actor]);

  if (membersQuery.isLoading || (canListRoles && rolesQuery.isLoading)) return <LoadingState />;
  if (membersQuery.isError || rolesQuery.isError) {
    return (
      <ErrorState
        message="Gagal memuat data anggota"
        onRetry={() => {
          membersQuery.refetch();
          if (canListRoles) rolesQuery.refetch();
        }}
      />
    );
  }

  const members = membersQuery.data ?? [];

  const changeRole = (member: ApiMember, roleId: string) => {
    if (roleId === member.role.id) return;
    changeRoleMutation.mutate(
      { userId: member.userId, roleId },
      {
        onSuccess: () => toast({ title: "Berhasil", description: "Role anggota berhasil diubah", variant: "success" }),
        onError: (error) =>
          toast({ title: "Gagal mengubah role", description: getApiErrorMessage(error), variant: "destructive" }),
      }
    );
  };

  const confirmRemove = () => {
    if (!toRemove) return;
    removeMutation.mutate(toRemove.userId, {
      onSuccess: () => {
        toast({ title: "Berhasil", description: "Anggota dikeluarkan dari brand", variant: "success" });
        setToRemove(null);
      },
      onError: (error) => {
        toast({ title: "Gagal mengeluarkan anggota", description: getApiErrorMessage(error), variant: "destructive" });
        setToRemove(null);
      },
    });
  };

  return (
    <div className="space-y-4">
      {!canListRoles && (
        <div className="flex gap-2 rounded-lg border border-info/30 bg-info/10 p-3 text-sm text-info">
          <Info className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            Menambah anggota dan mengganti role membutuhkan izin kelola role (role.manage) untuk memuat daftar role.
          </span>
        </div>
      )}
      <div className="flex justify-end">
        <Button variant="gradient" onClick={() => setFormOpen(true)} disabled={!canListRoles || assignableRoles.length === 0}>
          <UserPlus className="mr-2 h-4 w-4" />
          Tambah anggota
        </Button>
      </div>

      <Card className="overflow-hidden">
        {members.length === 0 ? (
          <EmptyState icon={<Users className="h-8 w-8 text-teal" />} title="Belum ada anggota" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold">Nama</th>
                  <th className="px-4 py-3 text-left font-semibold">Email</th>
                  <th className="px-4 py-3 text-left font-semibold">Role</th>
                  <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {members.map((member) => {
                  const blocked = memberActionBlockReason(member, actor, roles);
                  const isSelf = member.userId === userId;
                  const roleLocked = Boolean(blocked) || !canListRoles || changeRoleMutation.isPending;
                  // Role saat ini selalu ditampilkan walau tidak bisa diberikan pelaku.
                  const options = assignableRoles.some((r) => r.id === member.role.id)
                    ? assignableRoles
                    : [{ id: member.role.id, name: member.role.name }, ...assignableRoles];
                  return (
                    <tr key={member.userId} className="border-t">
                      <td className="px-4 py-3">
                        <span className="font-medium">{member.fullname || "-"}</span>
                        {isSelf && (
                          <Badge variant="info" size="sm" className="ml-2">
                            Anda
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{member.email || "-"}</td>
                      <td className="px-4 py-3">
                        <span title={blocked ?? undefined} className="block min-w-[150px]">
                          <select
                            aria-label={`Role ${member.email ?? member.userId}`}
                            className={SELECT_CLASS}
                            value={member.role.id}
                            disabled={roleLocked}
                            onChange={(e) => changeRole(member, e.target.value)}
                          >
                            {options.map((r) => (
                              <option key={r.id} value={r.id} disabled={!assignableRoles.some((a) => a.id === r.id)}>
                                {r.name}
                              </option>
                            ))}
                          </select>
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span title={blocked ?? undefined} className="inline-block">
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-destructive"
                            disabled={Boolean(blocked)}
                            onClick={() => setToRemove(member)}
                          >
                            <Trash2 className="mr-1.5 h-4 w-4" />
                            Keluarkan
                          </Button>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <MemberForm open={formOpen} onOpenChange={setFormOpen} roleOptions={assignableRoles} />

      <ConfirmDialog
        open={Boolean(toRemove)}
        onOpenChange={(open) => !open && setToRemove(null)}
        title={`Keluarkan ${toRemove?.fullname || toRemove?.email || "anggota"}?`}
        description="User dikeluarkan dari brand ini. Akunnya tetap ada dan bisa ditambahkan kembali."
        confirmText="Keluarkan"
        onConfirm={confirmRemove}
        isLoading={removeMutation.isPending}
      />
    </div>
  );
}
