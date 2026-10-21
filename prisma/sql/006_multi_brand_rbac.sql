-- 006: skema multi-brand + RBAC dinamis.
-- Diturunkan dari `prisma migrate diff` antara schema.prisma sebelum multi-brand (albana-clodi-backend ac383ea~1)
-- dan schema.prisma sekarang. Ditulis idempotent karena kondisi DB produksi tidak pasti (bisa jadi pernah `db push`):
-- aman dijalankan di DB yang sudah maupun belum punya tabel multi-brand.
-- Kolom brand_id sengaja ditambahkan nullable di sini; diisi di 007 lalu dijadikan NOT NULL di 008.

-- allow-drop: Category kini unik per (brand_id, name)
DROP INDEX IF EXISTS "categories_name_key";

-- AlterTable
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "is_platform_admin" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "brand_id" UUID;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "brand_id" UUID;
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "brand_id" UUID;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "brand_id" UUID;
ALTER TABLE "payment_methods" ADD COLUMN IF NOT EXISTS "brand_id" UUID;
ALTER TABLE "delivery_places" ADD COLUMN IF NOT EXISTS "brand_id" UUID;
ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "brand_id" UUID;
ALTER TABLE "sales_channels" ADD COLUMN IF NOT EXISTS "brand_id" UUID;

-- CreateTable
CREATE TABLE IF NOT EXISTS "brands" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "email" TEXT,
    "phone_number" TEXT,
    "address" TEXT,
    "owner" TEXT,
    "logo" TEXT,
    "banner" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "brands_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "permissions" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "resource" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "roles" (
    "id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "role_permissions" (
    "role_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_id","permission_id")
);

CREATE TABLE IF NOT EXISTS "user_brand_roles" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_brand_roles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "brands_slug_key" ON "brands"("slug");
CREATE UNIQUE INDEX IF NOT EXISTS "permissions_code_key" ON "permissions"("code");
CREATE INDEX IF NOT EXISTS "permissions_resource_idx" ON "permissions"("resource");
CREATE UNIQUE INDEX IF NOT EXISTS "roles_brand_id_name_key" ON "roles"("brand_id", "name");
CREATE UNIQUE INDEX IF NOT EXISTS "user_brand_roles_user_id_brand_id_key" ON "user_brand_roles"("user_id", "brand_id");
CREATE INDEX IF NOT EXISTS "categories_brand_id_idx" ON "categories"("brand_id");
CREATE UNIQUE INDEX IF NOT EXISTS "categories_brand_id_name_key" ON "categories"("brand_id", "name");
CREATE INDEX IF NOT EXISTS "products_brand_id_idx" ON "products"("brand_id");
CREATE INDEX IF NOT EXISTS "customers_brand_id_idx" ON "customers"("brand_id");
CREATE INDEX IF NOT EXISTS "orders_brand_id_idx" ON "orders"("brand_id");
CREATE INDEX IF NOT EXISTS "payment_methods_brand_id_idx" ON "payment_methods"("brand_id");
CREATE INDEX IF NOT EXISTS "delivery_places_brand_id_idx" ON "delivery_places"("brand_id");
CREATE INDEX IF NOT EXISTS "expenses_brand_id_idx" ON "expenses"("brand_id");
CREATE INDEX IF NOT EXISTS "sales_channels_brand_id_idx" ON "sales_channels"("brand_id");

-- AddForeignKey (RBAC)
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'roles_brand_id_fkey') THEN
        ALTER TABLE "roles" ADD CONSTRAINT "roles_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'role_permissions_role_id_fkey') THEN
        ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'role_permissions_permission_id_fkey') THEN
        ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_brand_roles_user_id_fkey') THEN
        ALTER TABLE "user_brand_roles" ADD CONSTRAINT "user_brand_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_brand_roles_brand_id_fkey') THEN
        ALTER TABLE "user_brand_roles" ADD CONSTRAINT "user_brand_roles_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_brand_roles_role_id_fkey') THEN
        ALTER TABLE "user_brand_roles" ADD CONSTRAINT "user_brand_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

-- AddForeignKey (8 tabel ber-brand). ON DELETE RESTRICT sesuai relasi wajib di schema.prisma (brandId String).
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'categories_brand_id_fkey') THEN
        ALTER TABLE "categories" ADD CONSTRAINT "categories_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_brand_id_fkey') THEN
        ALTER TABLE "products" ADD CONSTRAINT "products_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customers_brand_id_fkey') THEN
        ALTER TABLE "customers" ADD CONSTRAINT "customers_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_brand_id_fkey') THEN
        ALTER TABLE "orders" ADD CONSTRAINT "orders_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'payment_methods_brand_id_fkey') THEN
        ALTER TABLE "payment_methods" ADD CONSTRAINT "payment_methods_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'delivery_places_brand_id_fkey') THEN
        ALTER TABLE "delivery_places" ADD CONSTRAINT "delivery_places_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'expenses_brand_id_fkey') THEN
        ALTER TABLE "expenses" ADD CONSTRAINT "expenses_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sales_channels_brand_id_fkey') THEN
        ALTER TABLE "sales_channels" ADD CONSTRAINT "sales_channels_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;
