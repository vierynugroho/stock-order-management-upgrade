import { memo, useMemo } from "react";
import { StatCard, StatCardColor } from "../ui";
import { FilterType } from "./FilterButton";
import { ReportQueryParams } from "@/types/api";
import { useReportOrders } from "@/hooks/useReports";
import { usePermissions } from "@/hooks/usePermissions";
import { BanknoteArrowDown, BanknoteX, DollarSign, PackageCheckIcon, Wallet, WalletCards } from "lucide-react";
import { LoadingState } from "../shared/LoadingState";
import { formatDateISO } from "@/lib/utils";

interface Stat {
  title: string;
  value: string | number;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
  color: StatCardColor;
}

export const StatsGrid = memo(function StatsGrid({
  filter,
}: {filter: FilterType}) {
  const { can } = usePermissions();
  // Data statistik berasal dari laporan order; angka keuangan butuh izin laporan transaksi.
  const canViewOrdersReport = can("report.orders.view");
  const canViewFinancials = can("report.transactions.view");
  const queryParams: ReportQueryParams = useMemo(() => {
    const today = new Date();

    if (filter === "Today") {
      const todayStr = formatDateISO(today);
      return { startDate: todayStr, endDate: todayStr };
    }

    if (filter === "Yesterday") {
      const yesterday = new Date(today);
      yesterday.setDate(today.getDate() - 1);
      const yesterdayStr = formatDateISO(yesterday);
      return { startDate: yesterdayStr, endDate: yesterdayStr };
    }

    return {};
  }, [filter]);

  const { data, isLoading } = useReportOrders(queryParams, { enabled: canViewOrdersReport });

  if (!canViewOrdersReport) return null;

  if (isLoading)
    return (
      <LoadingState />
    );

  const stats: Stat[] = [
    {
      title: "Amount Expenses",
      value: data?.expenses_amount ?? 0,
      description: "Jumlah Pengeluaran",
      icon: WalletCards,
      color: "pink",
    },
    {
      title: "Total Expenses",
      value: data?.total_expenses ?? 0,
      description: "Pengeluaran total",
      icon: BanknoteArrowDown,
      color: "blue",
    },
    {
      title: "Products Sold",
      value: data?.total_item_terjual ?? 0,
      description: "Jumlah produk terjual",
      icon: PackageCheckIcon,
      color: "green",
    },
    {
      title: "Transactions",
      value: data?.total_transactions ?? 0,
      description: "Jumlah transaksi",
      icon: DollarSign,
      color: "orange",
    },
    {
      title: "Payment Transactions",
      value: data?.total_transaction_success ?? 0,
      description: "Transaksi pembayaran",
      icon: Wallet,
      color: "purple",
    },
    {
      title: "Failed Transactions",
      value: data?.total_transaction_failed ?? 0,
      description: "Transaksi gagal",
      icon: BanknoteX,
      color: "cyan",
    },
  ];

  // Tanpa izin laporan transaksi: hanya statistik non-keuangan
  const visibleStats = canViewFinancials
    ? stats
    : stats.filter(s => ![
        "Amount Expenses",
        "Total Expenses",
        "Transactions",
      ].includes(s.title));

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {visibleStats.map(({ title, icon: Icon, ...stat }) => (
        <StatCard
          key={title}
          title={title}
          icon={<Icon />}
          {...stat}
          color={stat.color}
        />
      ))}
    </div>
  );
});