// Pilihan jumlah per halaman yang diingat per tabel di localStorage.
// Memakai useSyncExternalStore: render server/hidrasi memakai default (tanpa mismatch),
// lalu nilai tersimpan dibaca di klien. Bila localStorage tidak bisa dipakai
// (mode privat, diblokir), pilihan tetap berlaku selama sesi lewat cache memori.
import { useCallback, useSyncExternalStore } from "react";
import { DEFAULT_PAGE_SIZE, normalizePageSize, type PageSize } from "@/lib/pagination";

const STORAGE_PREFIX = "albana:page-size:";
const memory = new Map<string, PageSize>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function readPageSize(storageKey: string): PageSize {
  const cached = memory.get(storageKey);
  if (cached) return cached;
  try {
    return normalizePageSize(window.localStorage.getItem(storageKey));
  } catch {
    return DEFAULT_PAGE_SIZE;
  }
}

export function usePageSize(tableKey: string): [PageSize, (size: number) => void] {
  const storageKey = STORAGE_PREFIX + tableKey;

  const pageSize = useSyncExternalStore(
    subscribe,
    () => readPageSize(storageKey),
    () => DEFAULT_PAGE_SIZE,
  );

  const setPageSize = useCallback(
    (size: number) => {
      const value = normalizePageSize(size);
      memory.set(storageKey, value);
      try {
        window.localStorage.setItem(storageKey, String(value));
      } catch {
        // Abaikan: nilai tetap tersimpan di memori untuk sesi ini.
      }
      listeners.forEach((listener) => listener());
    },
    [storageKey],
  );

  return [pageSize, setPageSize];
}
