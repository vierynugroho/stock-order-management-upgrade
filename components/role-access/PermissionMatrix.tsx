"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { isPermissionLocked, NOT_OWNED_PERMISSION_TITLE } from "@/lib/role-access";
import {
  groupPermissions,
  initialOpenGroups,
  selectionState,
  toggleCodes,
  type SelectAllState,
} from "@/lib/permission-groups";
import type { PermissionGroup } from "@/types/api";

interface PermissionMatrixProps {
  groups: PermissionGroup[];
  /** Kode yang tercentang. */
  value: string[];
  onChange: (codes: string[]) => void;
  /** Permission pelaku; checkbox untuk kode di luar daftar ini dinonaktifkan. */
  actorPermissions: readonly string[];
  /** Seluruh editor read-only (role Brand Admin). */
  readOnly?: boolean;
  /** Buka semua grup di awal (membuat role baru); selain itu hanya grup yang punya izin tercentang. */
  defaultExpanded?: boolean;
}

interface CheckboxProps {
  state: SelectAllState | boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  title?: string;
  className?: string;
  children?: ReactNode;
}

/** Checkbox dengan dukungan indeterminate (state "some"). */
function Checkbox({ state, disabled, onChange, label, title, className, children }: CheckboxProps) {
  const ref = useRef<HTMLInputElement>(null);
  const checked = state === true || state === "all";
  const indeterminate = state === "some";
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    // title di pembungkus: elemen disabled tidak selalu memunculkan tooltip.
    <label title={title} className={cn("inline-flex items-center gap-2", disabled ? "cursor-not-allowed" : "cursor-pointer", className)}>
      <input
        ref={ref}
        type="checkbox"
        aria-label={label}
        aria-checked={indeterminate ? "mixed" : checked}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className={cn("h-4 w-4 shrink-0 accent-primary", disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer")}
      />
      {children}
    </label>
  );
}

/**
 * Editor permission bergrup per kategori menu: kartu yang bisa dilipat, header "n/total" + "Pilih semua" (tri-state),
 * tiap resource satu baris berisi checkbox aksi + pilih-semua resource. "Pilih semua" hanya mengubah izin yang boleh
 * diberikan pelaku; izin yang tidak dimiliki pelaku terkunci.
 */
export function PermissionMatrix({
  groups,
  value,
  onChange,
  actorPermissions,
  readOnly = false,
  defaultExpanded = false,
}: PermissionMatrixProps) {
  const menu = useMemo(() => groupPermissions(groups), [groups]);
  const selected = useMemo(() => new Set(value), [value]);
  const actor = useMemo(() => ({ permissions: actorPermissions }), [actorPermissions]);
  const grantable = (code: string) => !isPermissionLocked(code, actor, readOnly);

  // Grup terbuka dihitung sekali (form di-remount per role lewat `key`) — tetapi baru saat katalog tersedia: bila
  // `groups` datang setelah mount, `initialOpenGroups` mengembalikan null dan perhitungan ditunda (penyesuaian state
  // saat render, tanpa efek) sampai grup pertama kali tidak kosong.
  const [open, setOpen] = useState<Set<string> | null>(() => initialOpenGroups(menu, selected, defaultExpanded));
  if (open === null && menu.length > 0) {
    setOpen(initialOpenGroups(menu, selected, defaultExpanded));
  }
  const toggleOpen = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev ?? []);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const setMany = (codes: readonly string[], checked: boolean) => onChange(toggleCodes(value, codes, checked, grantable));

  /** Checkbox massal: bila semua kode yang bisa diubah sudah tercentang → hapus centang; selain itu centang. */
  const bulkHandler = (codes: readonly string[]) => () => {
    const editable = codes.filter(grantable);
    setMany(codes, !editable.every((c) => selected.has(c)));
  };

  return (
    <div className="space-y-3">
      {menu.map((group) => {
        const { checked, total, state } = selectionState(group.codes, selected);
        const isOpen = open?.has(group.key) ?? false;
        const groupEditable = group.codes.some(grantable);
        return (
          <div key={group.key} className="overflow-hidden rounded-xl border">
            <div className="flex items-center gap-3 bg-muted/50 px-3 py-2">
              <button
                type="button"
                onClick={() => toggleOpen(group.key)}
                aria-expanded={isOpen}
                className="flex flex-1 items-center gap-2 text-left text-sm font-semibold"
              >
                <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", !isOpen && "-rotate-90")} />
                <span>{group.label}</span>
                <span className="text-xs font-normal text-muted-foreground">
                  {checked}/{total}
                </span>
              </button>
              <Checkbox
                state={state}
                disabled={!groupEditable}
                onChange={bulkHandler(group.codes)}
                label={`Pilih semua ${group.label}`}
                className="text-xs text-muted-foreground"
              >
                Pilih semua
              </Checkbox>
            </div>

            {isOpen && (
              <div className="divide-y">
                {group.resources.map((res) => {
                  const codes = res.permissions.map((p) => p.code);
                  const resState = selectionState(codes, selected).state;
                  return (
                    <div key={res.resource} className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center">
                      <Checkbox
                        state={resState}
                        disabled={!codes.some(grantable)}
                        onChange={bulkHandler(codes)}
                        label={`Pilih semua ${res.label}`}
                        className="min-w-[14rem] text-sm font-medium"
                      >
                        {res.label}
                      </Checkbox>
                      <div className="flex flex-wrap gap-x-4 gap-y-1.5 pl-6 sm:pl-0">
                        {res.permissions.map((perm) => {
                          const notOwned = !actorPermissions.includes(perm.code);
                          const locked = !grantable(perm.code);
                          return (
                            <Checkbox
                              key={perm.code}
                              state={selected.has(perm.code)}
                              disabled={locked}
                              onChange={(c) => setMany([perm.code], c)}
                              label={perm.code}
                              title={notOwned ? NOT_OWNED_PERMISSION_TITLE : perm.description}
                              className={cn("gap-1.5 text-sm", locked && "text-muted-foreground")}
                            >
                              {perm.label}
                            </Checkbox>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
