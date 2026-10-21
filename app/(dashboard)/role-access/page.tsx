"use client";

import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { AccessDenied } from "@/components/shared/AccessDenied";
import { MemberList } from "@/components/role-access/MemberList";
import { RoleList } from "@/components/role-access/RoleList";
import { usePermissions } from "@/hooks/usePermissions";

type Tab = "roles" | "members";

/** Role Access: tab Role (`role.manage`) & Anggota (`user.invite`); halaman tampil bila punya salah satunya. */
export default function RoleAccessPage() {
  const { can, activeBrand } = usePermissions();
  const tabs: { id: Tab; label: string }[] = [
    ...(can("role.manage") ? [{ id: "roles" as const, label: "Role" }] : []),
    ...(can("user.invite") ? [{ id: "members" as const, label: "Anggota" }] : []),
  ];
  const [selected, setSelected] = useState<Tab | null>(null);
  const active = tabs.find((t) => t.id === selected)?.id ?? tabs[0]?.id;

  if (!active) return <AccessDenied />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title flex items-center gap-2">
          <ShieldCheck className="h-7 w-7 text-teal" />
          Role Access
        </h1>
        <p className="page-description">
          Kelola role, permission, dan anggota brand {activeBrand?.name ?? "aktif"}
        </p>
      </div>

      <div role="tablist" className="inline-flex rounded-xl border bg-muted/40 p-1">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active === tab.id}
            onClick={() => setSelected(tab.id)}
            className={cn(
              "rounded-lg px-4 py-1.5 text-sm font-medium transition-colors",
              active === tab.id ? "bg-background shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {active === "roles" ? <RoleList /> : <MemberList />}
    </div>
  );
}
