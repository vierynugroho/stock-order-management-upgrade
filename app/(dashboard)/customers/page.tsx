"use client";

import { CustomerTable } from "@/components/customer/CustomerTable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Plus, Users, Loader2, Download, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useCustomersPage,
  useCustomerCategoryCounts,
  useDeleteCustomer,
  useImportCustomers,
  useExportCustomers,
} from "@/hooks/useCustomers";
import { useToast } from "@/hooks/use-toast";
import { mapApiCustomersToCustomers } from "@/lib/mappers";
import { getApiErrorMessage } from "@/lib/utils";
import type { Customer } from "@/types";
import type { ExportFilterParams } from "@/types/api";
import { CustomerStats } from "@/components/customer/CustomerStats";
import { CustomerExportDialog } from "@/components/customer/CustomerExportDialog";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LoadingState } from "@/components/shared/LoadingState";
import { ErrorState } from "@/components/shared/ErrorState";
import { getTotalPages } from "@/lib/pagination";
import { usePageSize } from "@/hooks/usePageSize";

// Nilai filter kategori di UI → enum API.
const CATEGORY_TO_API: Record<string, string> = {
  customer: "CUSTOMER",
  reseller: "RESELLER",
  agen: "AGENT",
  member: "MEMBER",
  dropshipper: "DROPSHIPPER",
};
const SEARCH_DEBOUNCE_MS = 400;

export default function CustomersPage() {
  const router = useRouter();
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [filterCategory, setFilterCategory] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize("customers");

  // Pencarian dikirim ke server setelah jeda mengetik; halaman kembali ke 1.
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === search) return;
    const timer = setTimeout(() => {
      setSearch(trimmed);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput, search]);

  const handleFilterChange = useCallback((value: string) => {
    setFilterCategory(value);
    setPage(1);
  }, []);
  const handlePageSizeChange = useCallback(
    (size: number) => {
      setPageSize(size);
      setPage(1);
    },
    [setPageSize]
  );

  const queryParams = useMemo(
    () => ({
      page,
      limit: pageSize,
      ...(search ? { search } : {}),
      ...(CATEGORY_TO_API[filterCategory] ? { category: CATEGORY_TO_API[filterCategory] } : {}),
    }),
    [page, pageSize, search, filterCategory]
  );
  const { data, isLoading, isError, isFetching, isPlaceholderData, refetch } =
    useCustomersPage(queryParams);
  const { counts, isLoading: isLoadingCounts } = useCustomerCategoryCounts();
  const totalItems = data?.meta.totalItems ?? 0;

  // Data berkurang (mis. setelah hapus) → clamp ke halaman terakhir yang ada.
  useEffect(() => {
    if (!data || isPlaceholderData) return;
    const lastPage = getTotalPages(data.meta.totalItems, pageSize);
    if (page > lastPage) setPage(lastPage);
  }, [data, isPlaceholderData, page, pageSize]);
  const deleteMutation = useDeleteCustomer();
  const importMutation = useImportCustomers();
  const exportMutation = useExportCustomers();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isExportDialogOpen, setIsExportDialogOpen] = useState(false);

  const customers: Customer[] = useMemo(() => mapApiCustomersToCustomers(data?.items), [data]);

  const handleDelete = (customerId: string) => {
    if (!confirm("Hapus customer ini?")) return;

    deleteMutation.mutate(customerId, {
      onSuccess: () => {
        toast({
          title: "Berhasil",
          description: "Customer berhasil dihapus",
          variant: "success",
        });
      },
      onError: (error) => {
        toast({
          title: "Gagal menghapus customer",
          description: getApiErrorMessage(error),
          variant: "destructive",
        });
      },
    });
  };

  const handleExport = (params: ExportFilterParams) => {
    exportMutation.mutate(params, {
      onSuccess: () => {
        toast({
          title: "Berhasil",
          description: "Data customer berhasil diexport",
          variant: "success",
        });
      },
      onError: (error) => {
        toast({
          title: "Gagal mengexport",
          description: getApiErrorMessage(error),
          variant: "destructive",
        });
      },
    });
  };

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.name.match(/\.(xlsx|xls)$/i)) {
      toast({
        title: "Error",
        description: "File harus berformat Excel (.xlsx atau .xls)",
        variant: "destructive",
      });
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      return;
    }

    try {
      const result = await importMutation.mutateAsync(file);
      toast({
        title: "Berhasil",
        description: result.totalImported
          ? `${result.totalImported} data customer berhasil diimport`
          : result.message || "Data customer berhasil diimport",
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Gagal mengimport",
        description: error instanceof Error ? error.message : "Terjadi kesalahan",
        variant: "destructive",
      });
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="page-title flex items-center gap-2">
              <Users className="h-7 w-7 text-pink" />
              Customers
            </h1>
            <p className="page-description">Kelola semua data customer Anda</p>
          </div>
        </div>

        <CustomerStats counts={counts} isLoading={true} />

        <LoadingState />
      </div>
    );
  }

  if (isError) {
    return (
      <ErrorState
        message="Terjadi kesalahan saat memuat data customers"
        onRetry={() => refetch()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="page-title flex items-center gap-2">
            <Users className="h-7 w-7 text-pink" />
            Customers
          </h1>
          <p className="page-description">
            Kelola semua data customer Anda
            {counts.ALL > 0 && (
              <span className="ml-2 text-xs text-muted-foreground">
                ({counts.ALL.toLocaleString("id-ID")} total data)
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls"
            className="hidden"
            onChange={handleImport}
          />
          <Button
            variant="outline"
            size="sm"
            onClick={handleImportClick}
            disabled={importMutation.isPending}
          >
            {importMutation.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Upload className="mr-2 h-4 w-4" />
            )}
            Import
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsExportDialogOpen(true)}
            disabled={exportMutation.isPending}
          >
            {exportMutation.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Download className="mr-2 h-4 w-4" />
            )}
            Export
          </Button>
          <Button
            onClick={() => router.push("/customers/add")}
            variant="gradient"
            className="w-full sm:w-auto"
          >
            <Plus className="mr-2 h-4 w-4" />
            Tambah Customer
          </Button>
        </div>
      </div>

      <CustomerStats counts={counts} isLoading={isLoadingCounts} />

      <CustomerTable
        customers={customers}
        onEdit={(c) => router.push(`/customers/${c.id}`)}
        onView={(c) => router.push(`/customers/${c.id}`)}
        onDelete={handleDelete}
        searchQuery={searchInput}
        onSearchChange={setSearchInput}
        filterCategory={filterCategory}
        onFilterChange={handleFilterChange}
        page={page}
        pageSize={pageSize}
        totalItems={totalItems}
        onPageChange={setPage}
        onPageSizeChange={handlePageSizeChange}
        isFetching={isFetching}
      />

      <CustomerExportDialog
        isOpen={isExportDialogOpen}
        onOpenChange={setIsExportDialogOpen}
        onExport={handleExport}
        isExporting={exportMutation.isPending}
      />
    </div>
  );
}
