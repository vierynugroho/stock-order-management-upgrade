-- 014: branding per brand (warna primary/secondary untuk tema light & dark) + pengaturan global aplikasi.
-- - brands: 4 kolom warna, NULL = pakai nilai app_settings (fallback per field). Logo brand tetap kolom "logo" (URL).
-- - app_settings: tabel singleton (id selalu 1) untuk nama aplikasi, logo umum, dan palet default. Default warna =
--   palet tema aktif di app/globals.css (lihat server/modules/app-settings/defaults.ts).
-- Idempoten: kolom/constraint/tabel dibuat hanya bila belum ada; baris id = 1 tidak ditimpa bila sudah ada.

ALTER TABLE "brands" ADD COLUMN IF NOT EXISTS "primary_light" VARCHAR(7);
ALTER TABLE "brands" ADD COLUMN IF NOT EXISTS "secondary_light" VARCHAR(7);
ALTER TABLE "brands" ADD COLUMN IF NOT EXISTS "primary_dark" VARCHAR(7);
ALTER TABLE "brands" ADD COLUMN IF NOT EXISTS "secondary_dark" VARCHAR(7);

DO $$
DECLARE
    col TEXT;
BEGIN
    FOREACH col IN ARRAY ARRAY['primary_light', 'secondary_light', 'primary_dark', 'secondary_dark'] LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'brands_' || col || '_hex_check') THEN
            EXECUTE format(
                'ALTER TABLE "brands" ADD CONSTRAINT %I CHECK (%I IS NULL OR %I ~ ''^#[0-9A-Fa-f]{6}$'')',
                'brands_' || col || '_hex_check', col, col
            );
        END IF;
    END LOOP;
END $$;

CREATE TABLE IF NOT EXISTS "app_settings" (
    "id" SMALLINT NOT NULL DEFAULT 1,
    "app_name" VARCHAR(100) NOT NULL DEFAULT 'Stock Management',
    "logo" TEXT,
    "primary_light" VARCHAR(7) NOT NULL DEFAULT '#6065F0',
    "secondary_light" VARCHAR(7) NOT NULL DEFAULT '#F3F4F6',
    "primary_dark" VARCHAR(7) NOT NULL DEFAULT '#7377F2',
    "secondary_dark" VARCHAR(7) NOT NULL DEFAULT '#0F1629',
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "app_settings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "app_settings_singleton_check" CHECK ("id" = 1),
    CONSTRAINT "app_settings_primary_light_hex_check" CHECK ("primary_light" ~ '^#[0-9A-Fa-f]{6}$'),
    CONSTRAINT "app_settings_secondary_light_hex_check" CHECK ("secondary_light" ~ '^#[0-9A-Fa-f]{6}$'),
    CONSTRAINT "app_settings_primary_dark_hex_check" CHECK ("primary_dark" ~ '^#[0-9A-Fa-f]{6}$'),
    CONSTRAINT "app_settings_secondary_dark_hex_check" CHECK ("secondary_dark" ~ '^#[0-9A-Fa-f]{6}$')
);

INSERT INTO "app_settings" ("id") VALUES (1) ON CONFLICT ("id") DO NOTHING;
