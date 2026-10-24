import { useQuery, useMutation, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import * as productService from "@/lib/services/product.service";
import type { ProductQueryParams, ProductFullCreatePayload, ExportFilterParams } from "@/types/api";

export const productKeys = {
    all: ["products"] as const,
    lists: () => [...productKeys.all, "list"] as const,
    list: (params: ProductQueryParams) => [...productKeys.lists(), params] as const,
    details: () => [...productKeys.all, "detail"] as const,
    detail: (id: string) => [...productKeys.details(), id] as const,
};

export function useProducts(params?: ProductQueryParams, options?: { enabled?: boolean }) {
    return useQuery({
        queryKey: productKeys.list(params || {}),
        queryFn: () => productService.fetchProducts(params),
        enabled: options?.enabled ?? true,
    });
}

export function useProduct(id: string) {
    return useQuery({
        queryKey: productKeys.detail(id),
        queryFn: () => productService.getProduct(id),
        enabled: !!id,
    });
}

export function useProductDetail(id: string) {
    return useQuery({
        queryKey: [...productKeys.detail(id), "full"],
        queryFn: () => productService.getProductDetail(id),
        enabled: !!id,
    });
}

export function useCreateProduct() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (payload: productService.ProductCreatePayload) =>
            productService.createProduct(payload),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: productKeys.lists() });
        },
    });
}

export function useCreateProductFull() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (payload: ProductFullCreatePayload) =>
            productService.createProductFull(payload),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: productKeys.lists() });
        },
    });
}

export function useUpdateProduct() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: ({ id, payload }: { id: string; payload: productService.ProductCreatePayload }) =>
            productService.updateProduct(id, payload),
        onSuccess: (_, { id }) => {
            queryClient.invalidateQueries({ queryKey: productKeys.lists() });
            queryClient.invalidateQueries({ queryKey: productKeys.detail(id) });
        },
    });
}

export function useUpdateProductFull() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: ({ id, payload }: { id: string; payload: ProductFullCreatePayload }) =>
            productService.updateProductFull(id, payload),
        onSuccess: (_, { id }) => {
            queryClient.invalidateQueries({ queryKey: productKeys.lists() });
            queryClient.invalidateQueries({ queryKey: productKeys.detail(id) });
        },
    });
}

export function useDeleteProduct() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (id: string) => productService.deleteProduct(id),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: productKeys.lists() });
        },
    });
}

export function useExportProducts() {
    return useMutation({
        mutationFn: (params?: ExportFilterParams) =>
            productService.downloadProductExcel(params),
    });
}

// Satu halaman daftar produk (pagination server). Key memuat page/limit/filter; data halaman
// sebelumnya tetap tampil selama halaman baru dimuat agar tabel tidak berkedip.
export function useProductsPage(params: ProductQueryParams & { page: number; limit: number }) {
    return useQuery({
        queryKey: [...productKeys.lists(), "page", params] as const,
        queryFn: () => productService.fetchProductsPage(params),
        placeholderData: keepPreviousData,
    });
}
