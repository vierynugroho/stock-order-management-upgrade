-- 011: index brand_id pada user_brand_roles untuk daftar anggota per brand (GET /api/members) dan hitung anggota
-- per role. Unique (user_id, brand_id) dari 006 diawali user_id sehingga tidak melayani filter brand_id saja.
--
-- PERHATIAN: dijalankan di dalam transaksi oleh runner sehingga TIDAK memakai CONCURRENTLY; CREATE INDEX mengunci
-- tulis tabelnya selama index dibangun (tabel ini kecil).

CREATE INDEX IF NOT EXISTS "user_brand_roles_brand_id_idx" ON "user_brand_roles"("brand_id");
