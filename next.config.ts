import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Paket native / berat yang dipakai API route, jangan di-bundle
  serverExternalPackages: ["bcrypt", "bwip-js", "xlsx"],
};

export default nextConfig;
