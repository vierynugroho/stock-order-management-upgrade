// Test seeder default: idempoten, multi-brand aware, dan melempar error saat gagal.
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { migrateTestDb, TEST_DB_URL, withClient } from "../helpers/db";

process.env.DATABASE_POOL_URL = TEST_DB_URL;

const count = (sql: string, params: unknown[] = []) =>
  withClient(async (c) => Number((await c.query(sql, params)).rows[0].n));

describe("runSeed", () => {
  before(async () => {
    await migrateTestDb();
  });

  it("dua kali berturut-turut tanpa error, hasil identik", async () => {
    const { runSeed } = await import("../../prisma/seeders/main");
    await runSeed();
    const snapshot = async () => ({
      brands: await count(`SELECT count(*) n FROM brands`),
      users: await count(`SELECT count(*) n FROM users`),
      roles: await count(`SELECT count(*) n FROM roles`),
      ubr: await count(`SELECT count(*) n FROM user_brand_roles`),
      products: await count(`SELECT count(*) n FROM products`),
      categories: await count(`SELECT count(*) n FROM categories`),
      customers: await count(`SELECT count(*) n FROM customers`),
      paymentMethods: await count(`SELECT count(*) n FROM payment_methods`),
      deliveryPlaces: await count(`SELECT count(*) n FROM delivery_places`),
      salesChannels: await count(`SELECT count(*) n FROM sales_channels`),
    });
    const first = await snapshot();
    await runSeed();
    assert.deepEqual(await snapshot(), first);
  });

  it("1 brand, 11 user, 3 role (Brand Admin & Brand User bawaan, Admin kustom), tautan user benar", async () => {
    assert.equal(await count(`SELECT count(*) n FROM brands`), 1);
    assert.equal(await count(`SELECT count(*) n FROM users`), 11);
    assert.deepEqual(
      (await withClient((c) => c.query("SELECT name, is_default FROM roles ORDER BY name"))).rows,
      [
        { name: "Admin", is_default: false },
        { name: "Brand Admin", is_default: true },
        { name: "Brand User", is_default: true },
      ],
    );
    const link = (email: string) =>
      withClient(
        async (c) =>
          (
            await c.query(
              `SELECT r.name, u.is_platform_admin FROM users u JOIN user_brand_roles ubr ON ubr.user_id = u.id
               JOIN roles r ON r.id = ubr.role_id WHERE u.email = $1`,
              [email],
            )
          ).rows,
      );
    assert.deepEqual(await link("superadmin@albana.com"), [{ name: "Brand Admin", is_platform_admin: true }]);
    assert.deepEqual(await link("admin3@albana.com"), [{ name: "Admin", is_platform_admin: false }]);
  });

  it("semua data contoh milik brand default", async () => {
    for (const t of ["products", "orders", "categories", "customers", "payment_methods", "delivery_places", "sales_channels"]) {
      assert.equal(
        await count(`SELECT count(*) n FROM ${t} WHERE brand_id <> (SELECT id FROM brands WHERE slug = 'albana-clodi')`),
        0,
        t,
      );
    }
    assert.ok((await count(`SELECT count(*) n FROM products`)) > 0);
  });

  it("seed ulang tidak menimpa tautan role yang sudah diubah", async () => {
    const { runSeed } = await import("../../prisma/seeders/main");
    const roleOf = (email: string) =>
      withClient(async (c) =>
        (
          await c.query(
            `SELECT r.name FROM users u JOIN user_brand_roles ubr ON ubr.user_id = u.id
             JOIN roles r ON r.id = ubr.role_id WHERE u.email = $1`,
            [email],
          )
        ).rows.map((r) => r.name),
      );
    await runSeed(); // mandiri: tidak bergantung pada test sebelumnya
    assert.deepEqual(await roleOf("admin3@albana.com"), ["Admin"]);
    await withClient((c) =>
      c.query(
        `UPDATE user_brand_roles SET role_id = (SELECT id FROM roles WHERE name = 'Brand User' AND brand_id = user_brand_roles.brand_id)
         WHERE user_id = (SELECT id FROM users WHERE email = 'admin3@albana.com')`,
      ),
    );
    assert.deepEqual(await roleOf("admin3@albana.com"), ["Brand User"]);
    await runSeed();
    assert.deepEqual(await roleOf("admin3@albana.com"), ["Brand User"]);
  });

  it("user dengan role NULL tidak ditautkan ke brand", async () => {
    const { runSeed } = await import("../../prisma/seeders/main");
    await runSeed(); // mandiri: brand & role default harus ada agar test ini bermakna
    await withClient((c) =>
      c.query(`INSERT INTO users (id, email, role) VALUES (gen_random_uuid(), 'tanpa-role@albana.com', NULL)`),
    );
    await runSeed();
    assert.ok((await count(`SELECT count(*) n FROM user_brand_roles`)) > 0);
    assert.equal(
      await count(
        `SELECT count(*) n FROM user_brand_roles WHERE user_id = (SELECT id FROM users WHERE email = 'tanpa-role@albana.com')`,
      ),
      0,
    );
  });

  it("melempar error bila gagal (tidak menelan)", async () => {
    await withClient((c) => c.query(`DROP TABLE categories CASCADE`));
    const { runSeed } = await import("../../prisma/seeders/main");
    await assert.rejects(runSeed());
  });
});
