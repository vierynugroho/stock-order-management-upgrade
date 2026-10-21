import { env } from "@/server/common/utils/envConfig";
import { PrismaClient } from "@prisma/client";

// Disimpan di globalThis agar hot reload Next.js tidak membuat koneksi baru setiap kali modul dimuat ulang.
const globalForPrisma = globalThis as unknown as { appPrismaInstances?: Record<string, PrismaClient> };
const appPrismaInstances = (globalForPrisma.appPrismaInstances ??= {});

export const prismaClient = (): PrismaClient => {
	const dbUrl = env.DATABASE_POOL_URL as string;
	if (!appPrismaInstances[dbUrl]) {
		appPrismaInstances[dbUrl] = new PrismaClient({
			datasources: {
				db: {
					url: dbUrl,
				},
			},
		});
	}
	return appPrismaInstances[dbUrl];
};
