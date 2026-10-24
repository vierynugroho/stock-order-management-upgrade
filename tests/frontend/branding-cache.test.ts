// Unit test cache branding untuk first paint (lib/branding-cache.ts): login/select-brand memakai branding global,
// sesi ber-token memakai branding sesi terakhir; logout menghapus cache sesi.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BRANDING_CACHE_KEYS,
  bootBranding,
  bootBrandingScript,
  cacheEntryFor,
  clearSessionBrandingCache,
  writeBrandingCache,
} from "../../lib/branding-cache";
import { brandingCss, DEFAULT_BRANDING } from "../../lib/branding";
import type { Branding } from "../../types/api";

class FakeStorage {
  map = new Map<string, string>();
  getItem(k: string) {
    return this.map.has(k) ? this.map.get(k)! : null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, v);
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
}

const fakeDoc = () => {
  const appended: { id: string; textContent: string }[] = [];
  return {
    title: "Stock Management System",
    appended,
    createElement: () => ({ id: "", textContent: "" }),
    head: { appendChild: (el: { id: string; textContent: string }) => appended.push(el) },
  };
};

const red: Branding = { ...DEFAULT_BRANDING, appName: "Toko Merah", primaryLight: "#E70D4F", primaryDark: "#F8AADC" };
const globalB: Branding = { ...DEFAULT_BRANDING, appName: "Aplikasi Global", primaryLight: "#16A34A" };

describe("cacheEntryFor & writeBrandingCache", () => {
  it("entry = css hasil brandingCss + appName + logo", () => {
    assert.deepEqual(cacheEntryFor(red), { css: brandingCss(red), appName: "Toko Merah", logo: null });
  });

  it("tulis per scope; storage error tidak melempar", () => {
    const s = new FakeStorage();
    writeBrandingCache(s, "public", globalB);
    writeBrandingCache(s, "session", red);
    assert.equal(JSON.parse(s.getItem(BRANDING_CACHE_KEYS.public)!).appName, "Aplikasi Global");
    assert.equal(JSON.parse(s.getItem(BRANDING_CACHE_KEYS.session)!).appName, "Toko Merah");
    const throwing = { getItem: () => null, setItem: () => { throw new Error("quota"); }, removeItem: () => { throw new Error("x"); } };
    assert.doesNotThrow(() => writeBrandingCache(throwing, "public", globalB));
    assert.doesNotThrow(() => clearSessionBrandingCache(throwing));
    assert.doesNotThrow(() => writeBrandingCache(null, "public", globalB));
  });
});

describe("bootBranding (script first paint)", () => {
  it("tanpa token (login, setelah logout) → branding global, bukan sesi brand", () => {
    const s = new FakeStorage();
    writeBrandingCache(s, "public", globalB);
    writeBrandingCache(s, "session", red);
    const doc = fakeDoc();
    bootBranding(s, doc, BRANDING_CACHE_KEYS);
    assert.equal(doc.appended.length, 1);
    assert.equal(doc.appended[0].id, "brand-theme-cache");
    assert.equal(doc.appended[0].textContent, brandingCss(globalB));
    assert.equal(doc.title, "Aplikasi Global");
  });

  it("dengan token → branding sesi; tanpa cache sesi → global", () => {
    const s = new FakeStorage();
    writeBrandingCache(s, "public", globalB);
    writeBrandingCache(s, "session", red);
    s.setItem("token", "t");
    const doc = fakeDoc();
    bootBranding(s, doc, BRANDING_CACHE_KEYS);
    assert.equal(doc.appended[0].textContent, brandingCss(red));
    assert.equal(doc.title, "Toko Merah");
    clearSessionBrandingCache(s);
    const doc2 = fakeDoc();
    bootBranding(s, doc2, BRANDING_CACHE_KEYS);
    assert.equal(doc2.appended[0].textContent, brandingCss(globalB));
  });

  it("cache kosong / rusak / berisi CSS asing → tidak menyisipkan apa pun", () => {
    const doc = fakeDoc();
    bootBranding(new FakeStorage(), doc, BRANDING_CACHE_KEYS);
    const bad = new FakeStorage();
    bad.setItem(BRANDING_CACHE_KEYS.public, "{not json");
    bootBranding(bad, doc, BRANDING_CACHE_KEYS);
    bad.setItem(BRANDING_CACHE_KEYS.public, JSON.stringify({ css: "html:root{}</style><script>alert(1)</script>", appName: "" }));
    bootBranding(bad, doc, BRANDING_CACHE_KEYS);
    assert.equal(doc.appended.length, 0);
    assert.equal(doc.title, "Stock Management System");
  });

  it("script inline mandiri: bisa dievaluasi dengan window/document palsu", () => {
    const s = new FakeStorage();
    writeBrandingCache(s, "public", globalB);
    const doc = fakeDoc();
    new Function("window", "document", bootBrandingScript)({ localStorage: s }, doc);
    assert.equal(doc.appended[0].textContent, brandingCss(globalB));
    // localStorage yang melempar (mode privat) tidak memecah halaman.
    assert.doesNotThrow(() => new Function("window", "document", bootBrandingScript)({ get localStorage() { throw new Error("blocked"); } }, doc));
  });
});
