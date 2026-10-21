// hooks/useMembers.ts
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { roleKeys } from "@/hooks/useRoles";
import * as memberService from "@/lib/services/member.service";
import type { AddMemberPayload } from "@/types/api";

export const memberKeys = {
    all: ["members"] as const,
    lists: () => [...memberKeys.all, "list"] as const,
};

/** `enabled` = pelaku punya `user.invite`. */
export function useMembers(enabled = true) {
    return useQuery({
        queryKey: memberKeys.lists(),
        queryFn: memberService.fetchMembers,
        enabled,
    });
}

/** Mutasi anggota mengubah `memberCount` role → muat ulang anggota & role. Pelaku tidak bisa mengubah dirinya sendiri. */
function useInvalidateMembers() {
    const queryClient = useQueryClient();
    return () => {
        queryClient.invalidateQueries({ queryKey: memberKeys.lists() });
        queryClient.invalidateQueries({ queryKey: roleKeys.lists() });
    };
}

export function useAddMember() {
    const invalidate = useInvalidateMembers();
    return useMutation({
        mutationFn: (payload: AddMemberPayload) => memberService.addMember(payload),
        onSuccess: invalidate,
    });
}

export function useChangeMemberRole() {
    const invalidate = useInvalidateMembers();
    return useMutation({
        mutationFn: ({ userId, roleId }: { userId: string; roleId: string }) =>
            memberService.changeMemberRole(userId, roleId),
        onSuccess: invalidate,
    });
}

export function useRemoveMember() {
    const invalidate = useInvalidateMembers();
    return useMutation({
        mutationFn: (userId: string) => memberService.removeMember(userId),
        onSuccess: invalidate,
    });
}
