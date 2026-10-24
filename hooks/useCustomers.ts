// hooks/useCustomers.ts
import { useQuery, useQueries, useMutation, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import * as customerService from "@/lib/services/customer.service";
import type { CustomerQueryParams, ExportFilterParams } from "@/types/api";

export const customerKeys = {
    all: ["customers"] as const,
    lists: () => [...customerKeys.all, "list"] as const,
    list: (params: CustomerQueryParams) => [...customerKeys.lists(), params] as const,
    details: () => [...customerKeys.all, "detail"] as const,
    detail: (id: string) => [...customerKeys.details(), id] as const,
};

export function useCustomers(params?: CustomerQueryParams, options?: { enabled?: boolean }) {
    return useQuery({
        queryKey: customerKeys.list(params || {}),
        queryFn: () => customerService.fetchCustomers(params),
        enabled: options?.enabled ?? true,
    });
}

// Satu halaman daftar customer (pagination server), lihat useProductsPage.
export function useCustomersPage(params: CustomerQueryParams & { page: number; limit: number }) {
    return useQuery({
        queryKey: [...customerKeys.lists(), "page", params] as const,
        queryFn: () => customerService.fetchCustomersPage(params),
        placeholderData: keepPreviousData,
    });
}

const CATEGORY_COUNT_KEYS = ["ALL", "RESELLER", "AGENT", "MEMBER", "DROPSHIPPER"] as const;
export type CustomerCategoryCounts = Record<(typeof CATEGORY_COUNT_KEYS)[number], number>;

// Jumlah customer per kategori untuk kartu statistik: dibaca dari meta.totalItems (limit minimum),
// sehingga mencerminkan seluruh data brand, bukan hanya halaman yang tampil.
export function useCustomerCategoryCounts() {
    const results = useQueries({
        queries: CATEGORY_COUNT_KEYS.map((category) => {
            const params = { page: 1, limit: 5, ...(category === "ALL" ? {} : { category }) };
            return {
                queryKey: [...customerKeys.lists(), "count", params] as const,
                queryFn: () => customerService.fetchCustomersPage(params),
                select: (page: customerService.CustomerPage) => page.meta.totalItems,
            };
        }),
    });
    const counts = Object.fromEntries(
        CATEGORY_COUNT_KEYS.map((key, i) => [key, results[i].data ?? 0]),
    ) as CustomerCategoryCounts;
    return { counts, isLoading: results.some((r) => r.isLoading) };
}

export function useCustomer(id: string) {
    return useQuery({
        queryKey: customerKeys.detail(id),
        queryFn: () => customerService.getCustomer(id),
        enabled: !!id,
    });
}

export function useCreateCustomer() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (payload: customerService.CustomerCreatePayload) =>
            customerService.createCustomer(payload),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: customerKeys.lists() });
        },
    });
}

export function useUpdateCustomer() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: ({ id, payload }: { id: string; payload: Partial<customerService.CustomerCreatePayload> }) =>
            customerService.updateCustomer(id, payload),
        onSuccess: (_, { id }) => {
            queryClient.invalidateQueries({ queryKey: customerKeys.lists() });
            queryClient.invalidateQueries({ queryKey: customerKeys.detail(id) });
        },
    });
}

export function useDeleteCustomer() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (id: string) => customerService.deleteCustomer(id),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: customerKeys.lists() });
        },
    });
}

export function useImportCustomers() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (file: File) => customerService.importCustomers(file),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: customerKeys.lists() });
        },
    });
}

export function useExportCustomers() {
    return useMutation({
        mutationFn: (params?: ExportFilterParams) => customerService.exportCustomers(params),
        onSuccess: (blob) => {
            // Create download link
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = `customers_${new Date().toISOString().split("T")[0]}.xlsx`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            window.URL.revokeObjectURL(url);
        },
    });
}

