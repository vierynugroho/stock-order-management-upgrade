// Set env server ke database test SEBELUM modul server dimuat (envConfig dibaca saat import).
// Impor modul ini paling awal di test yang memuat kode server secara statis.
import { TEST_DB_URL } from "./db";

process.env.DATABASE_POOL_URL = TEST_DB_URL;
process.env.JWT_SECRET ??= "test-jwt-secret";
