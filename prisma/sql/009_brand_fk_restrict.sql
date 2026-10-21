-- 009: pastikan FK brand_id di 8 tabel ber-brand memakai ON DELETE RESTRICT ON UPDATE CASCADE (= definisi di 006).
-- DB yang pernah `db push` dengan relasi brand opsional bisa punya FK yang sama namanya tetapi ON DELETE SET NULL;
-- 006 tidak menyentuhnya karena constraint-nya sudah ada. FK yang sudah RESTRICT tidak diubah (idempotent).
-- allow-drop: FK brand_id hasil db push lama memakai SET NULL
DO $$
DECLARE
    t text;
    fk text;
BEGIN
    FOREACH t IN ARRAY ARRAY['categories', 'customers', 'delivery_places', 'expenses', 'orders', 'payment_methods', 'products', 'sales_channels']
    LOOP
        fk := t || '_brand_id_fkey';
        IF EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conname = fk AND conrelid = format('public.%I', t)::regclass AND confdeltype <> 'r'
        ) THEN
            -- allow-drop: FK brand_id hasil db push lama memakai SET NULL
            EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', t, fk);
            EXECUTE format(
                'ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE RESTRICT ON UPDATE CASCADE',
                t, fk
            );
        END IF;
    END LOOP;
END $$;
