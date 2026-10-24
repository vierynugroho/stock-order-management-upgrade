// lib/services/order.service.ts
import api from "@/lib/api";
import type {
    ApiResponse,
    ApiOrder,
    OrderCreatePayload,
    OrderQueryParams,
    CursorPaginatedResponse,
    CursorPaginationMeta,
    ExportFilterParams,
} from "@/types/api";

// Semua order yang cocok dengan filter (dipakai grafik laporan). Backend membatasi `limit` ke 100,
// jadi data diambil per halaman sampai habis (sebelumnya limit 99999 diam-diam terpotong).
const FETCH_ALL_PAGE_SIZE = 100;
const FETCH_ALL_CONCURRENCY = 5;

export async function fetchOrders(params?: OrderQueryParams): Promise<ApiOrder[]> {
    const first = await fetchOrdersPaginated({ ...params, page: 1, limit: FETCH_ALL_PAGE_SIZE });
    const totalPages = first.meta.totalPages ?? 1;
    const orders = [...first.data];
    for (let start = 2; start <= totalPages; start += FETCH_ALL_CONCURRENCY) {
        const pages = Array.from(
            { length: Math.min(FETCH_ALL_CONCURRENCY, totalPages - start + 1) },
            (_, i) => start + i
        );
        const results = await Promise.all(
            pages.map((page) => fetchOrdersPaginated({ ...params, page, limit: FETCH_ALL_PAGE_SIZE }))
        );
        for (const r of results) orders.push(...r.data);
    }
    return orders;
}

const ITEMS_PER_PAGE = 20;

//  * Fetch orders with cursor-based pagination.
//  * Returns { data, meta } with nextCursor for navigation.
export async function fetchOrdersPaginated(
    params?: OrderQueryParams
): Promise<{ data: ApiOrder[]; meta: CursorPaginationMeta }> {
    const queryParams = {
        limit: ITEMS_PER_PAGE,
        ...params,
    };
    const res = await api.get<CursorPaginatedResponse<ApiOrder>>("/orders", { params: queryParams });

    const ro = res.data?.responseObject;

    // Normalize: backend may return { data, meta } object or flat array
    if (ro && typeof ro === "object" && !Array.isArray(ro) && Array.isArray(ro.data)) {
        return {
            data: ro.data,
            meta: ro.meta || {},
        };
    }

    // Fallback: flat array response
    if (Array.isArray(ro)) {
        return {
            data: ro,
            meta: {
                totalItems: ro.length,
                limit: ITEMS_PER_PAGE,
                nextCursor: null,
                usedCursor: false,
            },
        };
    }

    return { data: [], meta: {} };
}

export async function getOrder(id: string): Promise<ApiOrder | null> {
    const res = await api.get<ApiResponse<ApiOrder>>(`/orders/${id}`);
    return res.data?.responseObject || null;
}

export async function getOrderById(
    id: string
): Promise<ApiOrder | null> {
    const res = await api.get<ApiResponse<ApiOrder>>(`/orders/${id}`);
    return res.data?.responseObject || null;
}

export async function createOrder(payload: OrderCreatePayload): Promise<ApiOrder> {
    const res = await api.post<ApiResponse<ApiOrder>>("/orders", payload);
    if (!res.data?.success) {
        throw new Error(res.data?.message || "Failed to create order");
    }
    return res.data.responseObject;
}

export async function updateOrder(id: string, payload: OrderCreatePayload): Promise<ApiOrder> {
    const res = await api.put<ApiResponse<ApiOrder>>(`/orders/${id}`, payload);
    if (!res.data?.success) {
        throw new Error(res.data?.message || "Failed to update order");
    }
    return res.data.responseObject;
}

export async function deleteOrder(id: string): Promise<ApiOrder | null> {
    const res = await api.delete<ApiResponse<ApiOrder>>(`/orders/${id}`);
    // Only throw error if API explicitly returns success: false
    if (res.data?.success === false) {
        throw new Error(res.data?.message || "Failed to delete order");
    }
    return res.data?.responseObject || null;
}

export async function cancelOrder(id: string): Promise<ApiOrder | null> {
    const res = await api.post<ApiResponse<ApiOrder>>(`/orders/${id}/cancel`);
    // Only throw error if API explicitly returns success: false
    if (res.data?.success === false) {
        throw new Error(res.data?.message || "Failed to cancel order");
    }
    return res.data?.responseObject || null;
}

export async function exportOrders(format: "excel" = "excel", params?: ExportFilterParams): Promise<Blob> {
    const res = await api.get(`/orders/export/${format}`, {
        responseType: "blob",
        params: params || {},
    });
    return res.data;
}

export async function downloadOrderExcel(params?: ExportFilterParams): Promise<{ success: boolean; message?: string }> {
    try {
        const res = await api.get("/orders/export/excel", {
            headers: {
                Accept: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            },
            responseType: "blob",
            params: params || {},
        });

        const blob = new Blob([res.data], {
            type: res.headers["content-type"],
        });
        const url = window.URL.createObjectURL(blob);

        const link = document.createElement("a");
        link.href = url;

        const contentDisposition = res.headers["content-disposition"];
        const fileName =
            contentDisposition?.split("filename=")[1]?.replace(/"/g, "") ||
            "Orders.xlsx";

        link.setAttribute("download", fileName);
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(url);

        return { success: true };
    } catch (error) {
        let message = "Terjadi kesalahan saat mengexport order";

        const axiosError = error as { response?: { data?: Blob | unknown } };
        const responseData = axiosError?.response?.data;

        if (responseData instanceof Blob) {
            try {
                const text = await responseData.text();
                const json = JSON.parse(text);
                if (json?.message) {
                    message = json.message;
                }
            } catch {

            }
        } else if (error instanceof Error) {
            message = error.message;
        }

        throw new Error(message);
    }
}
