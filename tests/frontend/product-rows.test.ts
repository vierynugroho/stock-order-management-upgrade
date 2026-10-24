// Unit test penggabungan baris daftar produk per product.id (lib/mappers.ts).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dedupeProductListItems, mapApiProductsToProducts } from "../../lib/mappers";
import type { ApiProductListItem } from "../../types/api";

const row = (productId: string, variants: { id: string; sku: string; stock: number }[], normal = 1000) =>
  ({
    product: { id: productId, name: `P-${productId}`, type: "BARANG_STOK_SENDIRI", categoryId: null },
    variant: variants,
    price: variants.length ? { normal, buy: 0, agent: 0, reseller: 0, member: 0 } : null,
  }) as unknown as ApiProductListItem;

describe("dedupeProductListItems", () => {
  it("baris per varian digabung per produk, urutan & baris pertama dipertahankan", () => {
    const v = [
      { id: "v1", sku: "A-1", stock: 2 },
      { id: "v2", sku: "A-2", stock: 3 },
    ];
    const items = [row("a", v, 1000), row("a", v, 2000), row("b", [{ id: "v3", sku: "B-1", stock: 1 }]), row("a", v, 3000)];
    const out = dedupeProductListItems(items);
    assert.deepEqual(out.map((i) => i.product.id), ["a", "b"]);
    assert.equal(out[0].price?.normal, 1000);
  });
  it("produk tanpa varian tetap satu baris dan bisa dipetakan", () => {
    const out = dedupeProductListItems([row("z", [])]);
    assert.equal(out.length, 1);
    const [p] = mapApiProductsToProducts(out);
    assert.equal(p.id, "z");
    assert.deepEqual(p.variants, []);
    assert.equal(p.stock, 0);
    assert.equal(p.prices.normal, 0);
  });
  it("input kosong / null / baris tanpa id aman", () => {
    assert.deepEqual(dedupeProductListItems(null), []);
    assert.deepEqual(dedupeProductListItems([]), []);
    assert.deepEqual(dedupeProductListItems([{ product: {} } as unknown as ApiProductListItem]), []);
  });
});
