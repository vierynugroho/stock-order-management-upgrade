# prisma/sql — file migrasi SQL

File di folder ini dijalankan oleh runner `npm run db:migrate` (`scripts/migrate.mts`) dan dicatat di tabel
`sql_migrations`. Status: `npm run db:migrate:status`.

## Konvensi

- **Nama file** `NNN_nama.sql` (mis. `011_tambah_kolom_x.sql`). Runner menjalankan file urut nama (numerik), jadi
  pakai nomor berikutnya setelah file terakhir.
- **Satu file = satu transaksi.** Runner membungkus setiap file dengan `BEGIN`/`COMMIT` (beserta pencatatan di
  `sql_migrations`); bila satu statement gagal, seluruh file di-ROLLBACK dan tidak dicatat. Karena itu:
  - jangan menulis `BEGIN` / `COMMIT` / `ROLLBACK` sendiri di dalam file;
  - perintah yang tidak boleh berjalan di dalam transaksi **tidak didukung**: `CREATE INDEX CONCURRENTLY`,
    `ALTER TYPE … ADD VALUE` yang nilainya dipakai di file yang sama, `VACUUM`, dll. Pecah ke file terpisah bila
    memungkinkan, atau jalankan manual oleh DBA.
  - `CREATE INDEX` biasa mengunci tulis tabelnya selama index dibangun — untuk tabel besar jalankan di jam sepi.
- **DROP harus diizinkan eksplisit.** Setiap kata `DROP` di kode ditolak — dan seluruh run dibatalkan sebelum
  eksekusi apa pun — kecuali **baris tepat di atas baris yang memuat DROP** berisi `-- allow-drop: <alasan>`
  (alasan wajib). Aturan ini sama di level atas maupun di dalam blok `DO $$ … $$`, termasuk SQL dinamis di dalam
  blok (`EXECUTE '… DROP …'`, `EXECUTE format('… DROP …')`); komentar di atas `DO` tidak mengizinkan DROP di baris
  lain di dalam blok. DROP di komentar dan di string biasa di luar blok dollar diabaikan.

  ```sql
  -- allow-drop: <alasan singkat>
  DROP INDEX IF EXISTS "contoh_idx";

  DO $$ BEGIN
      -- allow-drop: <alasan singkat>
      EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', 't', 'c');
  END $$;
  ```

- **File yang sudah berjalan jangan diubah.** Runner tidak menjalankannya ulang (hanya memberi peringatan bila
  checksum berubah). Untuk perubahan berikutnya buat file baru.
- **Tulis idempotent bila memungkinkan** (`IF NOT EXISTS`, `ON CONFLICT`, blok `DO` dengan pengecekan katalog), karena
  kondisi DB produksi lama tidak selalu sama dengan DB baru.
- **File yang seluruh isinya di-comment** dianggap ditunda: dilewati dan tidak dicatat.

## Sinkron dengan schema.prisma

`prisma/schema.prisma` **tidak** dibuat otomatis dari file SQL ini — sinkronkan manual (kolom, index dengan nama
konvensi Prisma `<tabel>_<kolom>_..._idx`, relasi). Cek dengan:

```sh
npm run db:diff
```

Diff yang diharapkan hanya `ALTER COLUMN "brand_id" DROP DEFAULT` untuk 8 tabel ber-brand (DEFAULT transisi dari
`008`, lihat komentar di file tersebut) dan `DROP TABLE "sql_migrations"` (tabel milik runner). Test
`tests/migrate/multi-brand.test.ts` memeriksa hal ini.

## Extension yang dibutuhkan

- `pg_trgm` — dibuat oleh `010_brand_query_indexes.sql` (`CREATE EXTENSION IF NOT EXISTS pg_trgm`) untuk index GIN
  trigram pencarian customer (`ILIKE`). Extension ini *trusted* sejak PostgreSQL 13, cukup hak `CREATE` pada
  database; pada versi lebih lama perlu superuser/DBA membuatnya terlebih dahulu.
