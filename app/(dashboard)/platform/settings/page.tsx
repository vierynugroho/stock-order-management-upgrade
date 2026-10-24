"use client";

import { Palette } from "lucide-react";
import { GlobalSettingsForm } from "@/components/platform/GlobalSettingsForm";

/** Settings Global (Superadmin, mode Global). RouteGuard: non platform admin → /dashboard; mode brand → ajakan ke Global. */
export default function GlobalSettingsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title flex items-center gap-2">
          <Palette className="h-7 w-7 text-purple" />
          Settings Global
        </h1>
        <p className="page-description">
          Nama aplikasi, logo, dan warna default. Brand yang tidak mengatur logo/warna sendiri memakai nilai ini.
        </p>
      </div>
      <GlobalSettingsForm />
    </div>
  );
}
