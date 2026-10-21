-- 008: brand_id wajib (NOT NULL) di 8 tabel ber-brand, sesuai schema.prisma (brandId String).
--
-- DEFAULT transisi: backend Express lama masih menulis ke DB yang sama dan tidak mengenal brand_id, jadi kolom ini
-- diberi DEFAULT = id brand `albana-clodi` agar INSERT dari Express otomatis masuk ke brand default.
-- DEFAULT ini tidak bisa dituliskan di schema.prisma (id brand berbeda per DB), sehingga `npm run db:diff` akan
-- menampilkan `ALTER COLUMN "brand_id" DROP DEFAULT` untuk 8 tabel ini — itu disengaja.
-- Setelah Express dimatikan, DEFAULT dicabut lewat file SQL baru (ALTER COLUMN "brand_id" DROP DEFAULT).
DO $$
DECLARE
    default_brand_id uuid;
    t text;
BEGIN
    SELECT "id" INTO default_brand_id FROM "brands" WHERE "slug" = 'albana-clodi';
    IF default_brand_id IS NULL THEN
        RAISE EXCEPTION 'Brand default albana-clodi belum ada (jalankan 007 terlebih dahulu)';
    END IF;

    FOREACH t IN ARRAY ARRAY['categories', 'customers', 'delivery_places', 'expenses', 'orders', 'payment_methods', 'products', 'sales_channels']
    LOOP
        EXECUTE format('ALTER TABLE %I ALTER COLUMN brand_id SET DEFAULT %L', t, default_brand_id);
        EXECUTE format('UPDATE %I SET brand_id = %L WHERE brand_id IS NULL', t, default_brand_id);
        EXECUTE format('ALTER TABLE %I ALTER COLUMN brand_id SET NOT NULL', t);
    END LOOP;
END $$;
