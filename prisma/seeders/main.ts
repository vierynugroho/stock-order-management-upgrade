import { PrismaClient } from "@prisma/client";
import { ensureDefaultRoles } from "../../server/rbac/defaultRoles";
import { OrderSeeder } from "./orderSeeder";
import { ProductsSeeder } from "./productSeeder";
import { RegionSeeder } from "./regionSeeder";
import { ensureDefaultBrand, ensureLegacyAdminRole, linkUsersToBrand } from "./rolePermissionSeeder";
import { UserSeeder } from "./userSeeder";

/** Jalankan seeder default. Idempoten; melempar error bila ada langkah yang gagal. */
export async function runSeed(): Promise<void> {
	const prisma = new PrismaClient();

	try {
		console.log("Starting seeder....");

		await UserSeeder(prisma);

		const brand = await ensureDefaultBrand(prisma);
		const roles = await ensureDefaultRoles(prisma, brand.id);
		const legacyAdmin = await ensureLegacyAdminRole(prisma, brand.id);
		await linkUsersToBrand(prisma, brand.id, roles, legacyAdmin);

		await RegionSeeder(prisma);
		await OrderSeeder(prisma, brand.id);
		await ProductsSeeder(prisma, brand.id);

		console.log("Completed seeder....");
	} finally {
		await prisma.$disconnect();
	}
}

if (process.argv[1]?.endsWith("seeders/main.ts")) {
	runSeed().catch((error) => {
		console.error(error);
		process.exit(1);
	});
}
