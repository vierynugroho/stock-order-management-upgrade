// lib/api.ts
import axios, { AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { selectBrandUrl } from "@/lib/global-mode";
import { clearSessionBrandingCache } from "@/lib/branding-cache";

// API sekarang berada di Next.js route handlers (app/api), default ke same-origin /api
const API_BASE = process.env.NEXT_PUBLIC_API_URL || "/api";

const api = axios.create({
  baseURL: API_BASE,
  withCredentials: false,
});

// request interceptor: tambah Authorization jika token ada di localStorage
api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (typeof window !== "undefined") {
    const token = localStorage.getItem("token");
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

export const NO_ACTIVE_BRAND_MESSAGE = "Brand aktif belum dipilih";

// response interceptor:
// - 401 -> hapus token dan redirect ke /login
// - 403 "Brand aktif belum dipilih" -> redirect ke /select-brand
api.interceptors.response.use(
  (resp: AxiosResponse) => resp,
  (error: unknown) => {
    const axiosError = error as {
      response?: { status?: number; data?: { message?: string }; config?: { url?: string } };
      config?: { url?: string };
    };
    const status = axiosError?.response?.status;
    const requestUrl = axiosError?.response?.config?.url || axiosError?.config?.url || "";
    const isLoginRequest = requestUrl.includes("/auth/login");
    // Pemilih brand sendiri memakai endpoint ini; jangan redirect agar errornya tampil di halaman.
    const isBrandSessionRequest =
      requestUrl.includes("/auth/switch-brand") || requestUrl.includes("/auth/current");

    // Jangan redirect otomatis ketika login gagal agar pesan error bisa ditampilkan di form.
    if (status === 401 && !isLoginRequest) {
      if (typeof window !== "undefined") {
        localStorage.removeItem("token");
        clearSessionBrandingCache(localStorage);
        // pakai replace supaya tidak menumpuk history
        window.location.href = "/login";
      }
    }

    if (
      status === 403 &&
      axiosError?.response?.data?.message === NO_ACTIVE_BRAND_MESSAGE &&
      !isBrandSessionRequest &&
      typeof window !== "undefined" &&
      window.location.pathname !== "/select-brand"
    ) {
      window.location.href = selectBrandUrl(`${window.location.pathname}${window.location.search}`);
    }
    return Promise.reject(error);
  }
);

export default api;
