"use client";

import { useMemo } from "react";
import { cn } from "@/lib/utils";
import {
  buildPermissionMatrix,
  isPermissionLocked,
  NOT_OWNED_PERMISSION_TITLE,
} from "@/lib/role-access";
import type { PermissionGroup } from "@/types/api";

interface PermissionMatrixProps {
  groups: PermissionGroup[];
  /** Kode yang tercentang. */
  value: string[];
  onChange: (codes: string[]) => void;
  /** Permission pelaku; checkbox untuk kode di luar daftar ini dinonaktifkan. */
  actorPermissions: readonly string[];
  /** Seluruh matriks read-only (role Brand Admin). */
  readOnly?: boolean;
}

/** Matriks permission: baris = resource, kolom = action; sel kosong bila resource tidak punya action itu. */
export function PermissionMatrix({ groups, value, onChange, actorPermissions, readOnly = false }: PermissionMatrixProps) {
  const matrix = useMemo(() => buildPermissionMatrix(groups), [groups]);
  const selected = useMemo(() => new Set(value), [value]);
  const actor = useMemo(() => ({ permissions: actorPermissions }), [actorPermissions]);

  const toggle = (code: string, checked: boolean) => {
    if (checked) onChange([...value, code]);
    else onChange(value.filter((c) => c !== code));
  };

  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50">
          <tr>
            <th className="sticky left-0 bg-muted/50 px-3 py-2 text-left font-semibold">Resource</th>
            {matrix.actions.map((action) => (
              <th key={action} className="px-2 py-2 text-center font-medium whitespace-nowrap capitalize">
                {action}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matrix.rows.map((row) => (
            <tr key={row.resource} className="border-t">
              <td className="sticky left-0 bg-background px-3 py-2 font-medium whitespace-nowrap">{row.resource}</td>
              {row.cells.map((cell, i) => {
                if (!cell) return <td key={matrix.actions[i]} />;
                const locked = isPermissionLocked(cell.code, actor, readOnly);
                const notOwned = !actorPermissions.includes(cell.code);
                return (
                  <td key={cell.code} className="px-2 py-2 text-center">
                    {/* title di pembungkus: elemen disabled tidak selalu memunculkan tooltip. */}
                    <label
                      title={notOwned ? NOT_OWNED_PERMISSION_TITLE : cell.description}
                      className="inline-flex items-center justify-center p-1"
                    >
                      <input
                        type="checkbox"
                        aria-label={cell.code}
                        checked={selected.has(cell.code)}
                        disabled={locked}
                        onChange={(e) => toggle(cell.code, e.target.checked)}
                        className={cn("h-4 w-4 accent-primary", locked ? "cursor-not-allowed opacity-50" : "cursor-pointer")}
                      />
                    </label>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
