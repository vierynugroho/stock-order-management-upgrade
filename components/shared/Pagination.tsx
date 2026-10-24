"use client";

import { memo } from "react";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  PAGE_SIZE_OPTIONS,
  clampPage,
  getPageNumbers,
  getPageRange,
  getTotalPages,
} from "@/lib/pagination";

interface PaginationProps {
  /** Halaman aktif (1-based). */
  page: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  /** Label item setelah total, mis. "produk". */
  itemLabel?: string;
  /** Tampilkan indikator kecil saat halaman baru sedang dimuat. */
  isFetching?: boolean;
  className?: string;
}

const numberFormat = new Intl.NumberFormat("id-ID");

export const Pagination = memo(function Pagination({
  page,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
  itemLabel,
  isFetching = false,
  className,
}: PaginationProps) {
  const totalPages = getTotalPages(totalItems, pageSize);
  const current = clampPage(page, totalPages);
  const { start, end } = getPageRange(current, pageSize, totalItems);
  const items = getPageNumbers(current, totalPages);

  const goTo = (target: number) => {
    const next = clampPage(target, totalPages);
    if (next !== current) onPageChange(next);
  };

  return (
    <div
      className={cn(
        "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between p-4 border-t bg-muted/20",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
        <p>
          Menampilkan{" "}
          <span className="font-semibold text-foreground">
            {numberFormat.format(start)}–{numberFormat.format(end)}
          </span>{" "}
          dari{" "}
          <span className="font-semibold text-foreground">
            {numberFormat.format(totalItems)}
          </span>
          {itemLabel ? ` ${itemLabel}` : null}
        </p>
        <label className="flex items-center gap-2">
          <span>Per halaman</span>
          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="h-8 rounded-lg border border-input bg-background px-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            aria-label="Jumlah per halaman"
          >
            {PAGE_SIZE_OPTIONS.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
        {isFetching && <Loader2 className="h-4 w-4 animate-spin text-primary" aria-label="Memuat" />}
      </div>

      <nav className="flex items-center gap-1" aria-label="Pagination">
        <Button
          variant="outline"
          size="icon"
          className="h-8 w-8"
          onClick={() => goTo(current - 1)}
          disabled={current <= 1}
          aria-label="Sebelumnya"
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>

        {/* Mobile: ringkas agar tidak melebar; desktop: deret nomor dengan elipsis. */}
        <span className="px-2 text-sm font-medium sm:hidden">
          {numberFormat.format(current)} / {numberFormat.format(totalPages)}
        </span>
        <div className="hidden sm:flex items-center gap-1">
          {items.map((item) =>
            typeof item === "number" ? (
              <Button
                key={item}
                variant={item === current ? "default" : "ghost"}
                size="sm"
                className="h-8 min-w-8 px-2"
                onClick={() => goTo(item)}
                aria-current={item === current ? "page" : undefined}
              >
                {numberFormat.format(item)}
              </Button>
            ) : (
              <span key={item} className="px-1 text-muted-foreground" aria-hidden>
                …
              </span>
            ),
          )}
        </div>

        <Button
          variant="outline"
          size="icon"
          className="h-8 w-8"
          onClick={() => goTo(current + 1)}
          disabled={current >= totalPages}
          aria-label="Berikutnya"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </nav>
    </div>
  );
});
