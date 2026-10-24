// Unit test gate stok varian di form produk (lib/stock-rules.ts), cermin server/http/validateStock.ts.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { originalStocksOf, STOCK_DECREASE, STOCK_INCREASE, stockChangeError, stockEditRule, stockViolations } from "../../lib/stock-rules";

const perms = (...codes: string[]) => (code: string) => codes.includes(code);

describe("stockEditRule", () => {
  it("varian baru (tanpa stok awal) selalu bebas", () => {
    assert.deepEqual(stockEditRule(undefined, perms()), { locked: false, min: 0, max: undefined, hint: null });
  });

  it("dua izin → bebas; tanpa keduanya → terkunci", () => {
    assert.deepEqual(stockEditRule(10, perms(STOCK_INCREASE, STOCK_DECREASE)), { locked: false, min: 0, max: undefined, hint: null });
    assert.deepEqual(stockEditRule(10, perms()), {
      locked: true,
      min: 10,
      max: 10,
      hint: "Role Anda tidak boleh mengubah stok varian ini",
    });
  });

  it("hanya tambah → min = stok awal; hanya kurangi → max = stok awal", () => {
    assert.deepEqual(stockEditRule(10, perms(STOCK_INCREASE)), { locked: false, min: 10, max: undefined, hint: "Stok hanya bisa ditambah" });
    assert.deepEqual(stockEditRule(10, perms(STOCK_DECREASE)), { locked: false, min: 0, max: 10, hint: "Stok hanya bisa dikurangi" });
  });
});

describe("stockChangeError", () => {
  it("varian baru tidak dicek", () => {
    assert.equal(stockChangeError(5, undefined, perms()), null);
  });

  it("naik tanpa izin tambah / turun tanpa izin kurangi → pesan; sama → boleh", () => {
    assert.equal(stockChangeError(11, 10, perms(STOCK_DECREASE)), "Role Anda tidak boleh menambah stok");
    assert.equal(stockChangeError(9, 10, perms(STOCK_INCREASE)), "Role Anda tidak boleh mengurangi stok");
    assert.equal(stockChangeError(10, 10, perms()), null);
    assert.equal(stockChangeError(11, 10, perms(STOCK_INCREASE)), null);
    assert.equal(stockChangeError(0, 10, perms(STOCK_DECREASE)), null);
    assert.equal(STOCK_INCREASE, "product.stock-increase");
    assert.equal(STOCK_DECREASE, "product.stock-decrease");
  });

  it("stok kosong / bukan angka pada varian lama → pesan (server menolak 400)", () => {
    assert.equal(stockChangeError(Number.NaN, 10, perms(STOCK_INCREASE, STOCK_DECREASE)), "Stok wajib diisi angka");
  });
});

describe("originalStocksOf & stockViolations", () => {
  it("peta stok awal hanya dari varian ber-id; pelanggaran per indeks", () => {
    const original = originalStocksOf([{ id: "a", stock: 10 }, { id: "b", stock: 5 }, { stock: 3 }]);
    assert.deepEqual([...original], [["a", 10], ["b", 5]]);
    assert.deepEqual(originalStocksOf(undefined).size, 0);
    const variants = [
      { id: "a", stock: 12 }, // naik
      { id: "b", stock: 4 }, // turun
      { stock: 99 }, // baru
      { id: "a", stock: 10 }, // sama
    ];
    assert.deepEqual(stockViolations(variants, original, perms(STOCK_INCREASE)), [
      { index: 1, message: "Role Anda tidak boleh mengurangi stok" },
    ]);
    assert.deepEqual(stockViolations(variants, original, perms()), [
      { index: 0, message: "Role Anda tidak boleh menambah stok" },
      { index: 1, message: "Role Anda tidak boleh mengurangi stok" },
    ]);
    assert.deepEqual(stockViolations(variants, original, perms(STOCK_INCREASE, STOCK_DECREASE)), []);
  });
});
