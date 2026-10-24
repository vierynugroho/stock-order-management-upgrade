import { z } from "zod/v3";


export type ProductVariant = z.infer<typeof ProductVariantSchema>;
export const ProductVariantSchema = z.object({
	id: z.string(),
	productId: z.string(),
	sku: z.string(),
	stock: z.coerce.number(),
	size: z.string(),
	color: z.string(),
	// Hanya "" yang berarti (update: kosongkan gambar); file baru lewat field `variantImages[<i>]`.
	imageUrl: z.string().optional(),
	barcode: z.string().optional(),
	createdAt: z.date(),
	updatedAt: z.date(),
});

export const CreateProductVariantSchema = ProductVariantSchema.omit({
	id: true,
	productId: true,
	createdAt: true,
	updatedAt: true,
});

// `id` kosong/tidak diisi = varian baru yang dibuat saat update produk.
export const UpdateProductVariantSchema = ProductVariantSchema.omit({
	productId: true,
	createdAt: true,
	updatedAt: true,
}).extend({ id: z.string().optional() });
