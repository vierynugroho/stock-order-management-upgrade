"use client";

import { useState } from "react";
import { WelcomeCard } from "@/components/dashboards/WelcomeCard";
import { FilterButtons, FilterType } from "@/components/dashboards/FilterButton";
import { QuickActions } from "@/components/dashboards/QuickActions";
import { StatsGrid } from "@/components/dashboards/StatGrid";
import { usePermissions } from "@/hooks/usePermissions";
import { GlobalDashboard } from "@/components/platform/GlobalDashboard";


export default function DashboardPage() {
  const { isGlobalMode } = usePermissions();
  // Mode Global (Superadmin tanpa brand): ringkasan brand, tanpa statistik brand.
  return isGlobalMode ? <GlobalDashboard /> : <BrandDashboard />;
}

function BrandDashboard() {
  const [filter, setFilter] = useState<FilterType>("Today");
  const { can } = usePermissions();
  // Statistik penjualan bersumber dari laporan order
  const canViewSalesStats = can("report.orders.view");

  return (
    <div className="space-y-6">
      <WelcomeCard />

      {canViewSalesStats && (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold">Statistik Penjualan</h2>
            <p className="text-sm text-muted-foreground">
              {filter === "Today"
                ? "Statistik Penjualan Hari Ini"
                : "Statistik Penjualan Kemarin"}
            </p>
          </div>

          <FilterButtons
            activeFilter={filter}
            onFilterChange={setFilter}
          />
        </div>
      )}

      <StatsGrid filter={filter} />

      <div className="space-y-6">
        <QuickActions />
      </div>
    </div>
  );
}
