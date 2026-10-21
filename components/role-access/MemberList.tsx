"use client";

import { useMemo, useState } from "react";
import { Trash2, UserPlus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { LoadingState } from "@/components/shared/LoadingState";
import { ErrorState } from "@/components/shared/ErrorState";
import { MemberForm } from "@/components/role-access/MemberForm";
import { SELECT_CLASS } from "@/components/shared/member-fields";
import { useCurrentUser } from "@/hooks/useAuth";
import { useChangeMemberRole, useMembers, useRemoveMember } from "@/hooks/useMembers";
import { usePermissions } from "@/hooks/usePermissions";
import { useRoles } from "@/hooks/useRoles";
import { useToast } from "@/hooks/use-toast";
import { isRoleAssignable, memberActionBlockReason } from "@/lib/role-access";
import { getApiErrorMessage } from "@/lib/utils";
import type { ApiMember } from "@/types/api";

const NO_ASSIGNABLE_ROLE = "Tidak ada role yang bisa Anda berikan";

/** Tab Anggota: daftar anggota brand aktif, ganti role, keluarkan, tambah. Butuh `user.invite`. */
export function MemberList() {
  const { toast } = useToast();
  const { permissions, isPlatformAdmin, role } = usePermissions();
  const { data: currentUser } = useCurrentUser();
  const userId = currentUser?.responseObject?.id ?? null;

  // `GET /roles` terbuka untuk role.manage atau user.invite (pilihan role untuk anggota).
  const membersQuery = useMembers();
  const rolesQuery = useRoles();
  const changeRoleMutation = useChangeMemberRole();
  const removeMutation = useRemoveMember();

  const [formOpen, setFormOpen] = useState(false);
  const [toRemove, setToRemove] = useState<ApiMember | null>(null);

  const actor = useMemo(() => ({ permissions, isPlatformAdmin, role, userId }), [permissions, isPlatformAdmin, role, userId]);
  const roles = useMemo(() => rolesQuery.data ?? [], [rolesQuery.data]);
  const assignableRoles = useMemo(() => roles.filter((r) => isRoleAssignable(r, actor)), [roles, actor]);

  if (membersQuery.isLoading || rolesQuery.isLoading) return <LoadingState />;
  if (membersQuery.isError || rolesQuery.isError) {
    return (
      <ErrorState
        message="Gagal memuat data anggota"
        onRetry={() => {
          membersQuery.refetch();
          rolesQuery.refetch();
        }}
      />
    );
  }

  const members = membersQuery.data ?? [];
  const noAssignableRole = assignableRoles.length === 0;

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
      <div className="flex flex-col items-end gap-1">
        {/* span: tooltip tetap tampil walau tombol disabled. */}
        <span title={noAssignableRole ? NO_ASSIGNABLE_ROLE : undefined}>
          <Button variant="gradient" onClick={() => setFormOpen(true)} disabled={noAssignableRole}>
            <UserPlus className="mr-2 h-4 w-4" />
            Tambah anggota
          </Button>
        </span>
        {noAssignableRole && <p className="text-xs text-muted-foreground">{NO_ASSIGNABLE_ROLE}</p>}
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
                  const roleLocked = Boolean(blocked) || changeRoleMutation.isPending;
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
