// Unit test logika murni pagination (lib/pagination.ts).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
  clampPage,
  getPageNumbers,
  getPageRange,
  getTotalPages,
  normalizePageSize,
  paginate,
} from "../../lib/pagination";

describe("PAGE_SIZE_OPTIONS / DEFAULT_PAGE_SIZE", () => {
  it("opsi tepat [5, 10, 15, 20, 50, 100] dan default 20", () => {
    assert.deepEqual([...PAGE_SIZE_OPTIONS], [5, 10, 15, 20, 50, 100]);
    assert.equal(DEFAULT_PAGE_SIZE, 20);
  });
});

describe("normalizePageSize", () => {
  it("menerima nilai yang ada di opsi (angka atau string)", () => {
    assert.equal(normalizePageSize(5), 5);
    assert.equal(normalizePageSize("100"), 100);
  });
  it("nilai di luar opsi / rusak → default", () => {
    assert.equal(normalizePageSize(7), DEFAULT_PAGE_SIZE);
    assert.equal(normalizePageSize("abc"), DEFAULT_PAGE_SIZE);
    assert.equal(normalizePageSize(null), DEFAULT_PAGE_SIZE);
    assert.equal(normalizePageSize(undefined), DEFAULT_PAGE_SIZE);
    assert.equal(normalizePageSize(1000), DEFAULT_PAGE_SIZE);
  });
});

describe("getTotalPages", () => {
  it("total 0 → 1 halaman (tidak pernah 0)", () => {
    assert.equal(getTotalPages(0, 20), 1);
  });
  it("membulatkan ke atas", () => {
    assert.equal(getTotalPages(20, 20), 1);
    assert.equal(getTotalPages(21, 20), 2);
    assert.equal(getTotalPages(25544, 100), 256);
  });
  it("input tidak valid aman", () => {
    assert.equal(getTotalPages(-5, 20), 1);
    assert.equal(getTotalPages(10, 0), 1);
    assert.equal(getTotalPages(Number.NaN, 20), 1);
  });
});

describe("clampPage", () => {
  it("halaman di dalam rentang tidak berubah", () => {
    assert.equal(clampPage(3, 5), 3);
  });
  it("di luar rentang di-clamp", () => {
    assert.equal(clampPage(0, 5), 1);
    assert.equal(clampPage(-2, 5), 1);
    assert.equal(clampPage(9, 5), 5);
    assert.equal(clampPage(4, 0), 1);
  });
  it("NaN / pecahan → bilangan bulat valid", () => {
    assert.equal(clampPage(Number.NaN, 5), 1);
    assert.equal(clampPage(2.7, 5), 2);
  });
});

describe("getPageRange", () => {
  it("total 0 → 0–0", () => {
    assert.deepEqual(getPageRange(1, 20, 0), { start: 0, end: 0 });
  });
  it("satu halaman penuh sebagian", () => {
    assert.deepEqual(getPageRange(1, 20, 7), { start: 1, end: 7 });
  });
  it("halaman tengah", () => {
    assert.deepEqual(getPageRange(3, 10, 95), { start: 21, end: 30 });
  });
  it("halaman akhir terpotong", () => {
    assert.deepEqual(getPageRange(10, 10, 95), { start: 91, end: 95 });
  });
  it("halaman di luar rentang di-clamp", () => {
    assert.deepEqual(getPageRange(99, 10, 95), { start: 91, end: 95 });
    assert.deepEqual(getPageRange(0, 10, 95), { start: 1, end: 10 });
  });
});

describe("getPageNumbers", () => {
  it("total 0 / 1 halaman → [1]", () => {
    assert.deepEqual(getPageNumbers(1, 1), [1]);
    assert.deepEqual(getPageNumbers(1, 0), [1]);
  });
  it("≤ 7 halaman → semua nomor", () => {
    assert.deepEqual(getPageNumbers(4, 7), [1, 2, 3, 4, 5, 6, 7]);
  });
  it("halaman awal", () => {
    assert.deepEqual(getPageNumbers(1, 20), [1, 2, 3, 4, 5, "end-ellipsis", 20]);
    assert.deepEqual(getPageNumbers(4, 20), [1, 2, 3, 4, 5, "end-ellipsis", 20]);
  });
  it("halaman tengah", () => {
    assert.deepEqual(getPageNumbers(10, 20), [1, "start-ellipsis", 9, 10, 11, "end-ellipsis", 20]);
  });
  it("halaman akhir", () => {
    assert.deepEqual(getPageNumbers(20, 20), [1, "start-ellipsis", 16, 17, 18, 19, 20]);
    assert.deepEqual(getPageNumbers(17, 20), [1, "start-ellipsis", 16, 17, 18, 19, 20]);
  });
  it("halaman aktif selalu tampil dan maks 7 item", () => {
    for (let total = 1; total <= 30; total++) {
      for (let page = 1; page <= total; page++) {
        const items = getPageNumbers(page, total);
        assert.ok(items.includes(page), `page ${page}/${total} hilang`);
        assert.ok(items.length <= 7, `terlalu banyak tombol ${page}/${total}`);
        assert.equal(items[0], 1);
        assert.equal(items[items.length - 1], total);
      }
    }
  });
  it("halaman di luar rentang di-clamp", () => {
    assert.deepEqual(getPageNumbers(99, 20), [1, "start-ellipsis", 16, 17, 18, 19, 20]);
    assert.deepEqual(getPageNumbers(-3, 20), [1, 2, 3, 4, 5, "end-ellipsis", 20]);
  });
});

describe("paginate", () => {
  const items = Array.from({ length: 23 }, (_, i) => i + 1);
  it("mengambil potongan halaman", () => {
    assert.deepEqual(paginate(items, 1, 10), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    assert.deepEqual(paginate(items, 3, 10), [21, 22, 23]);
  });
  it("halaman di luar rentang di-clamp ke halaman terakhir", () => {
    assert.deepEqual(paginate(items, 9, 10), [21, 22, 23]);
  });
  it("list kosong → []", () => {
    assert.deepEqual(paginate([], 1, 10), []);
  });
});
