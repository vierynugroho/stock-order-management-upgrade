"use client";

import { ProductTable } from "@/components/product/ProductTable";
import { ProductFilters } from "@/components/product/ProductFilters";
import { ProductExportDialog } from "@/components/product/ProductExportDialog";
import { Button } from "@/components/ui/button";
import {
  Plus,
  Package,
  Download,
  Folder,
  Barcode,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  useProductsPage,
  useDeleteProduct,
  useExportProducts,
} from "@/hooks/useProducts";
import { useCategories } from "@/hooks/useCategories";
import { useToast } from "@/hooks/use-toast";
import { mapApiProductsToProducts } from "@/lib/mappers";
import { getApiErrorMessage } from "@/lib/utils";
import type { Product } from "@/types";
import type { ProductQueryParams } from "@/types/api";
import { ProductStats } from "@/components/product/ProductStats";
import { LoadingState } from "@/components/shared/LoadingState";
import { ErrorState } from "@/components/shared/ErrorState";
import { usePermissions } from "@/hooks/usePermissions";
import { CATEGORY_MANAGE_PERMISSIONS } from "@/lib/permissions";
import { getTotalPages } from "@/lib/pagination";
import { usePageSize } from "@/hooks/usePageSize";

export default function ProductPage() {
  const router = useRouter();

  const [filters, setFilters] = useState<ProductQueryParams>({});
  const [isExportDialogOpen, setIsExportDialogOpen] = useState(false);

  const { can, canAccess } = usePermissions();
  // Filter kategori butuh category.read; tombol "Kategori" (halaman kelola) butuh izin kelola kategori.
  const canReadCategories = can("category.read");
  const canManageCategories = canAccess({ anyOf: CATEGORY_MANAGE_PERMISSIONS });
  const { data: categories = [], isLoading: isLoadingCategories } =
    useCategories(undefined, { enabled: canReadCategories });

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize("products");

  const queryParams = useMemo(
    () => ({ ...filters, page, limit: pageSize }),
    [filters, page, pageSize]
  );
  const { data, isLoading, isError, isFetching, isPlaceholderData, refetch } =
    useProductsPage(queryParams);
  const totalItems = data?.meta.totalItems ?? 0;

  // Filter / jumlah per halaman berubah → kembali ke halaman 1.
  const handleFiltersChange = useCallback((next: ProductQueryParams) => {
    setFilters(next);
    setPage(1);
  }, []);
  const handlePageSizeChange = useCallback(
    (size: number) => {
      setPageSize(size);
      setPage(1);
    },
    [setPageSize]
  );

  // Data berkurang (mis. setelah hapus) → clamp ke halaman terakhir yang ada.
  useEffect(() => {
    if (!data || isPlaceholderData) return;
    const lastPage = getTotalPages(data.meta.totalItems, pageSize);
    if (page > lastPage) setPage(lastPage);
  }, [data, isPlaceholderData, page, pageSize]);

  const deleteMutation = useDeleteProduct();
  const { toast } = useToast();

  const exportMutation = useExportProducts();

  const handleExport = (exportParams: {
    startDate?: string;
    endDate?: string;
    month?: string;
    year?: string;
    week?: string;
  }) => {
    exportMutation.mutate(exportParams, {
      onSuccess: () => {
        toast({
          title: "Berhasil",
          description: "Data produk berhasil diexport",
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

  const products: Product[] = useMemo(
    () => mapApiProductsToProducts(data?.items),
    [data]
  );

  const handleEdit = (product: Product) => {
    router.push(`/products/${product.id}`);
  };

  const handleDelete = (productId: string) => {
    if (!confirm("Hapus produk ini?")) return;

    deleteMutation.mutate(productId, {
      onSuccess: () => {
        toast({
          title: "Berhasil",
          description: "Produk berhasil dihapus",
          variant: "success",
        });
      },
      onError: (error) => {
        toast({
          title: "Gagal menghapus produk",
          description: getApiErrorMessage(error),
          variant: "destructive",
        });
      },
    });
  };

  const handleView = (product: Product) => {
    router.push(`/products/${product.id}`);
  };

  if (isLoading) {
    return (
      <LoadingState />
    );
  }

  if (isError) {
    return (
      <ErrorState
        message="Terjadi kesalahan saat memuat data produk"
        onRetry={() => refetch()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="page-title flex items-center gap-2">
            <Package className="h-7 w-7 text-success" />
            Products
          </h1>
          <p className="page-description">Kelola semua data produk Anda</p>
        </div>

        <div className="flex gap-2 flex-wrap">
          {canManageCategories && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => router.push("/products/categories")}
            >
              <Folder className="mr-2 h-4 w-4" />
              Kategori
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => router.push("/products/print-barcode")}
          >
            <Barcode className="mr-2 h-4 w-4" />
            Cetak Barcode
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsExportDialogOpen(true)}
          >
            <Download className="mr-2 h-4 w-4" />
            Export
          </Button>
          <Button
            onClick={() => router.push("/products/add")}
            variant="gradient"
            className="w-full sm:w-auto"
          >
            <Plus className="mr-2 h-4 w-4" />
            Tambah Product
          </Button>
        </div>
      </div>

      <ProductFilters
        filters={filters}
        onFiltersChange={handleFiltersChange}
        categories={categories}
        isLoadingOptions={isLoadingCategories}
      />

      <ProductStats products={products} totalProducts={totalItems} />

      <ProductTable
        products={products}
        onEdit={handleEdit}
        onDelete={handleDelete}
        onView={handleView}
        page={page}
        pageSize={pageSize}
        totalItems={totalItems}
        onPageChange={setPage}
        onPageSizeChange={handlePageSizeChange}
        isFetching={isFetching}
      />

      <ProductExportDialog
        isOpen={isExportDialogOpen}
        onOpenChange={setIsExportDialogOpen}
        onExport={handleExport}
        isExporting={exportMutation.isPending}
      />
    </div>
  );
}
