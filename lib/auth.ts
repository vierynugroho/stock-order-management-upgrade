import { clearSessionBrandingCache } from "@/lib/branding-cache";

// lib/auth.ts
export function saveToken(token: string) {
    if (typeof window !== "undefined") localStorage.setItem("token", token);
}

export function removeToken() {
    if (typeof window === "undefined") return;
    localStorage.removeItem("token");
    // Logout: tema/logo brand tidak boleh tertinggal di halaman login (pakai branding global).
    clearSessionBrandingCache(localStorage);
}

export function getToken(): string | null {
    if (typeof window === "undefined") return null;
    return localStorage.getItem("token");
}

export function isAuthenticated(): boolean {
    const t = getToken();
    if (!t) return false;
    try {
        // cek expiry sederhana: decode jwt, cek exp jika tersedia
        const payload = JSON.parse(atob(t.split('.')[1]));
        const exp = payload?.exp;
        if (exp && typeof exp === "number") {
            return Date.now() / 1000 < exp;
        }
        return true;
    } catch {
        return true;
    }
}

interface TokenPayload {
    id?: string;
    activeBrandId?: string | null;
    exp?: number;
}

function decodeToken(token: string | null): TokenPayload | null {
    if (!token) return null;
    try {
        const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
        return JSON.parse(atob(base64)) as TokenPayload;
    } catch {
        return null;
    }
}

/** Brand aktif yang tersimpan di token (null bila belum dipilih). Role & permission selalu dari /auth/current. */
export function getActiveBrandIdFromToken(token: string | null = getToken()): string | null {
    return decodeToken(token)?.activeBrandId ?? null;
}

export interface UserInfo {
    id: string;
    activeBrandId: string | null;
}

export function getUserFromToken(): UserInfo | null {
    const payload = decodeToken(getToken());
    if (!payload) return null;
    return { id: payload.id || "", activeBrandId: payload.activeBrandId ?? null };
}
