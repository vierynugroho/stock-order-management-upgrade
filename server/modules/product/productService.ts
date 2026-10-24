import { randomUUID } from "node:crypto";
import type { UploadedFile } from "@/server/common/types/uploadedFile";
import type { Readable } from "node:stream";
import type { ProductTypeEnum } from "@/server/common/enums/product/productTypeEnum";
// import { AwsService } from "@/server/common/libs/awsService";
import { ServiceResponse } from "@/server/common/models/serviceResponse";
import { generateBarcode } from "@/server/common/utils/bwipService";
import { exportData } from "@/server/common/utils/dataExporter";
import { buildCreatedAtRange, parseListPaging, stableOrderBy } from "@/server/common/utils/listQuery";
import { importData } from "@/server/common/utils/dataImporter";
import { env } from "@/server/common/utils/envConfig";
import { prismaClient, withBrandConnect } from "@/server/config/prisma";
import { type BrandRefs, asList, asRecord, assertBrandRefs } from "@/server/http/brandRefs";
import { requireBrandId } from "@/server/http/context";
import { StatusCodes } from "http-status-codes";
import {
  type BrandFolderRef,
  type VariantImages,
  deleteProductImages,
  uploadVariantImages,
} from "./productImages";
import chunk from "lodash.chunk";
import type {
  Prisma,
  ProductDiscount,
  ProductDiscountTypes,
} from "@prisma/client";
import type {
  CreateProductType,
  DeleteProductManyType,
  Product,
  RequestQueryProductType,
  UpdateProductType,
} from "./productModel";

type VariantFieldType = {
  size: string[];
  color: string[];
  sku: string[];
  imageUrl: string[];
  stock: number[];
  buy: number[];
  member: number[];
  normal: number[];
  reseller: number[];
  agent: number[];
};

/**
 * Id dari body create/update produk yang ditulis lewat `connect` / where varian (POST: `product.categoryId`;
 * PUT: `categoryId`, `productVariants[].id`, dan `deletedVariantIds[]`).
 */
export const productBrandRefs = (body: unknown): BrandRefs => {
  const b = asRecord(body);
  return {
    category: [b.categoryId, asRecord(b.product).categoryId],
    productVariant: [...asList(b.productVariants).map((v) => asRecord(v).id), ...asList(b.deletedVariantIds)],
  };
};

/** Guard route produk POST/PUT: tolak id milik brand lain. */
export const assertProductBrandRefs = ({ body }: { body: unknown }) => assertBrandRefs(productBrandRefs(body));

class ProductService {
  //   private readonly awsService;

  //   constructor(
  //     initAws = new AwsService({
  //       cloudCubeAccessKey: env.CLOUDCUBE_ACCESS_KEY,
  //       cloudCubeBucket: env.CLOUDCUBE_BUCKET,
  //       cloudCubeRegion: env.CLOUDCUBE_REGION,
  //       cloudCubeSecretKey: env.CLOUDCUBE_SECRET_KEY,
  //       cloudCubeUrl: env.CLOUDCUBE_URL,
  //     })
  //   ) {
  //     this.awsService = initAws;
  //   }

  public getAllProducts = async (query: RequestQueryProductType) => {
    try {
      const {
        page: rawPage = 1,
        limit: rawLimit = 10,
        type,
        categoryId,
        productDiscountId,
        sort,
        order,
        productPrice,
        startDate,
        endDate,
        month,
        week,
        search,
        year,
      } = query;
      const { page, limit, skip } = parseListPaging(rawPage, rawLimit);
      const queryArgs: Prisma.ProductFindManyArgs = {};
      // Field yang boleh dipakai `sort`; urutan selalu diberi tie-breaker id (skip/take stabil).
      const orderBy = stableOrderBy(sort, order, ["createdAt", "updatedAt", "name"]);

      const createdAt = buildCreatedAtRange({ startDate, endDate, month, year, week });
      if (createdAt) {
        queryArgs.where = { ...queryArgs.where, createdAt };
      }

      const searchTerms = search
        ?.trim()
        .toLowerCase()
        .split(/\s+/)
        .filter((term) => term.length > 0);
      // `search` opsional: tanpa parameter ini daftar tidak boleh error.
      if (searchTerms && searchTerms.length > 0) {
        const searchConditions = searchTerms?.map((term) => ({
          OR: [
            {
              name: {
                contains: term,
                mode: "insensitive" as const,
              },
            },
            {
              productVariants: {
                some: {
                  sku: {
                    contains: term,
                    mode: "insensitive" as const,
                  },
                },
              },
            },
          ],
        }));

        queryArgs.where = {
          ...queryArgs.where,
          AND: searchConditions,
        };
      }

      if (type) {
        queryArgs.where = {
          ...queryArgs.where,
          type,
        };
      }

      if (categoryId) {
        queryArgs.where = {
          ...queryArgs.where,
          categoryId,
        };
      }

      if (productDiscountId) {
        queryArgs.where = {
          ...queryArgs.where,
          ProductDiscount: {
            some: {
              id: productDiscountId,
            },
          },
        };
      }

      if (productPrice) {
        queryArgs.where = {
          ...queryArgs.where,
          productVariants: {
            some: {
              productPrices: {
                some: {
                  ...(productPrice.normal && {
                    normal: {
                      ...(productPrice.normal.min && {
                        gte: productPrice.normal.min,
                      }),
                      ...(productPrice.normal.max && {
                        lte: productPrice.normal.max,
                      }),
                    },
                  }),
                  ...(productPrice.buy && {
                    buy: {
                      ...(productPrice.buy.min && {
                        gte: productPrice.buy.min,
                      }),
                      ...(productPrice.buy.max && {
                        lte: productPrice.buy.max,
                      }),
                    },
                  }),
                  ...(productPrice.reseller && {
                    reseller: {
                      ...(productPrice.reseller.min && {
                        gte: productPrice.reseller.min,
                      }),
                      ...(productPrice.reseller.max && {
                        lte: productPrice.reseller.max,
                      }),
                    },
                  }),
                  ...(productPrice.agent && {
                    agent: {
                      ...(productPrice.agent.min && {
                        gte: productPrice.agent.min,
                      }),
                      ...(productPrice.agent.max && {
                        lte: productPrice.agent.max,
                      }),
                    },
                  }),
                  ...(productPrice.member && {
                    member: {
                      ...(productPrice.member.min && {
                        gte: productPrice.member.min,
                      }),
                      ...(productPrice.member.max && {
                        lte: productPrice.member.max,
                      }),
                    },
                  }),
                },
              },
            },
          },
        };
      }

      const [products, total] = await Promise.all([
        prismaClient().product.findMany({
          ...queryArgs,
          skip,
          take: limit,
          orderBy,
          include: {
            category: true,
            productVariants: {
              include: {
                productPrices: true,
              },
            },
          },
        }),
        // total mengikuti filter yang sama agar meta.totalPages benar saat mencari/memfilter
        prismaClient().product.count({ where: queryArgs.where }),
      ]);

      // biome-ignore lint/suspicious/noExplicitAny: <explanation>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const newProduct = products.flatMap((prod: any) =>
        // biome-ignore lint/suspicious/noExplicitAny: <explanation>
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        prod.productVariants.length === 0
          ? // Produk tanpa varian tetap tampil (satu baris) agar halaman tidak kosong/pendek
            // padahal produk itu dihitung di totalItems, dan tetap bisa diedit.
            [{ product: { ...prod, productVariants: undefined }, variant: [], price: null }]
          : // eslint-disable-next-line @typescript-eslint/no-explicit-any
            prod.productVariants.map((variant: any) => {
              const { productVariants, ...restProduct } = prod;
              return {
                product: restProduct,
                variant: productVariants,
                price: variant.productPrices[0],
              };
            }),
      );

      const response: PaginatedResponse<Product> = {
        data: newProduct as unknown as Product[],
        meta: {
          currentPage: page,
          totalPages: Math.ceil(total / limit),
          totalItems: total,
        },
      };

      return ServiceResponse.success(
        "Products retrieved successfully.",
        response,
        StatusCodes.OK,
      );
    } catch (ex) {
      const errorMessage = `Error get all products: ${(ex as Error).message}`;
      return ServiceResponse.failure(
        "An error occurred while get all products.",
        errorMessage,
        StatusCodes.INTERNAL_SERVER_ERROR,
      );
    }
  };

  public getDetailProduct = async (productId: string) => {
    try {
      const foundProduct = await prismaClient().product.findUnique({
        where: { id: productId },
        include: {
          category: true,
          ProductDiscount: true,
          productVariants: {
            include: {
              productPrices: true,
            },
          },
        },
      });
      if (!foundProduct) {
        return ServiceResponse.failure(
          "Product is not exist.",
          null,
          StatusCodes.NOT_FOUND,
        );
      }

      return ServiceResponse.success(
        "Product retrieved successfully.",
        foundProduct,
        StatusCodes.OK,
      );
    } catch (ex) {
      const errorMessage = `Error get all products: ${(ex as Error).message}`;
      return ServiceResponse.failure(
        "An error occurred while get all products.",
        errorMessage,
        StatusCodes.INTERNAL_SERVER_ERROR,
      );
    }
  };

  public createProduct = async (
    req: CreateProductType,
    images: VariantImages,
    brand: BrandFolderRef,
  ) => {
    // Check if product with the same name already exists
    const foundProduct = await prismaClient().product.findFirst({
      where: {
        OR: [
          {
            name: req.product.name,
          },
          {
            productVariants: {
              some: {
                sku: {
                  in: req.productVariants.map((variant) => variant.sku),
                },
              },
            },
          },
        ],
      },
    });

    // check if found product
    if (foundProduct) {
      return ServiceResponse.failure(
        "Product already exists",
        null,
        StatusCodes.BAD_REQUEST,
      );
    }

    const foundCategory = await prismaClient().category.findFirst({
      where: {
        id: req.product.categoryId,
      },
    });
    if (!foundCategory) {
      return ServiceResponse.failure(
        "Category is not found",
        null,
        StatusCodes.NOT_FOUND,
      );
    }

    // Validate pricing: purchase price must be less than normal and reseller prices
    const hasInvalidPrice = req.productVariants?.some(({ productPrices }) => {
      const buy = productPrices?.buy;
      const normal = productPrices?.normal;
      const reseller = productPrices?.reseller;
      return (
        (buy && normal && buy >= normal) || (buy && reseller && buy > reseller)
      );
    });

    if (hasInvalidPrice) {
      return ServiceResponse.failure(
        "The purchase price cannot be greater than the normal or reseller price.",
        null,
        StatusCodes.BAD_REQUEST,
      );
    }

    // Id dibuat di sini agar gambar bisa diunggah ke key final (products/<productId>/<variantId>-…) sebelum transaksi.
    const productId = randomUUID();
    const variantIds = req.productVariants.map(() => randomUUID());
    let imageUrls = new Map<number, string>();

    try {
      imageUrls = await uploadVariantImages(brand, productId, images, (index) => variantIds[index]);
      let newProduct: Partial<Product> = {};
      // Use transaction to ensure data consistency across related tables
      await prismaClient().$transaction(
        async (tx) => {
          // Generate barcode
          let barcodeUrl: string | null = null;
          if (req.product?.name) {
            const barcodeBuffer = await generateBarcode(req.product.name);
            if (barcodeBuffer) {
              const barcodeFile: UploadedFile = {
                fieldname: "barcode",
                originalname: `${req.product.name}-barcode.png`,
                encoding: "7bit",
                mimetype: "image/png",
                size: barcodeBuffer.length,
                buffer: barcodeBuffer,
                destination: "",
                filename: "",
                path: "",
                stream: {} as unknown as Readable,
              };
              barcodeUrl =
                "https://ik.imagekit.io/vieryn/Albana/ALBANA%20PRODUCT.png?updatedAt=1756954124902";
            }
          }

          const { categoryId, ...productDataWithoutCategoryId } = req.product;

          const createDataProduct: Omit<Prisma.ProductCreateInput, "brand"> = {
            ...productDataWithoutCategoryId,
            id: productId,
            isPublish: Boolean(req.product.isPublish),
            category: categoryId ? { connect: { id: categoryId } } : undefined,
            ProductDiscount: req.productDiscount
              ? { create: req.productDiscount }
              : undefined,
          };

          // Create the main product record
          newProduct = (await tx.product.create({
            data: withBrandConnect({
              ...createDataProduct,
              ProductDiscount: { create: req.productDiscount ?? undefined },
            }),
          })) as Product;

          // Create all product variants in parallel for better performance
          await Promise.all(
            req.productVariants.map(async (variant, index) => {
              const { productPrices, sku, stock, size, color } = variant;
              return tx.productVariant.create({
                data: {
                  id: variantIds[index],
                  sku,
                  stock,
                  size,
                  color,
                  imageUrl: imageUrls.get(index) ?? null,
                  barcode: barcodeUrl,
                  product: {
                    connect: {
                      id: newProduct.id,
                    },
                  },
                  // Create related pricing information
                  productPrices: productPrices
                    ? { create: productPrices }
                    : undefined,
                },
              });
            }),
          );
        },
      );

      return ServiceResponse.success(
        "Product created successfully.",
        newProduct,
        StatusCodes.CREATED,
      );
    } catch (ex) {
      // Transaksi / upload gagal: gambar yang sudah terunggah tidak dipakai siapa pun.
      await deleteProductImages(brand, [...imageUrls.values()]);
      const errorMessage = `Error creating product: ${(ex as Error).message}`;
      return ServiceResponse.failure(
        "An error occurred while creating product.",
        errorMessage,
        StatusCodes.INTERNAL_SERVER_ERROR,
      );
    }
  };

  public updateProduct = async (
    req: UpdateProductType,
    productId: string,
    images: VariantImages,
    brand: BrandFolderRef,
  ) => {
    let uploaded = new Map<number, string>();
    try {
      // Verify product exists before attempting update
      const existingProduct = await prismaClient().product.findUnique({
        where: { id: productId },
        include: {
          productVariants: true,
        },
      });

      if (!existingProduct) {
        return ServiceResponse.failure(
          "Product not found",
          null,
          StatusCodes.NOT_FOUND,
        );
      }

      // Validate pricing rules for all variants
      const hasInvalidPrice = req.productVariants?.some(({ productPrices }) => {
        const buy = productPrices?.buy;
        const normal = productPrices?.normal;
        const reseller = productPrices?.reseller;
        return (
          (buy && normal && buy >= normal) ||
          (buy && reseller && buy > reseller)
        );
      });
      if (hasInvalidPrice) {
        return ServiceResponse.failure(
          "The purchase price cannot be greater than the normal or reseller price.",
          null,
          StatusCodes.BAD_REQUEST,
        );
      }

      const variants = req.productVariants ?? [];
      // Kepemilikan & izin stok varian yang dihapus sudah dicek guard validateStock.
      const deletedIds = [...new Set(req.deletedVariantIds ?? [])];
      if (variants.some((v) => v.id && deletedIds.includes(v.id))) {
        return ServiceResponse.failure(
          "Varian yang dihapus tidak boleh sekaligus diubah",
          null,
          StatusCodes.BAD_REQUEST,
        );
      }
      if (deletedIds.length > 0) {
        const used = await prismaClient().orderProduct.findFirst({
          where: { productVariantId: { in: deletedIds } },
          select: { id: true },
        });
        if (used) {
          return ServiceResponse.failure(
            "Varian tidak dapat dihapus karena sudah dipakai di pesanan.",
            null,
            StatusCodes.BAD_REQUEST,
          );
        }
      }

      // Varian baru diberi id di sini agar gambarnya bisa diunggah ke key final sebelum transaksi.
      const variantIds = variants.map((v) => v.id || randomUUID());
      const oldImageById = new Map(existingProduct.productVariants.map((v) => [v.id, v.imageUrl]));
      uploaded = await uploadVariantImages(brand, productId, images, (index) => variantIds[index]);
      // File lama yang dihapus setelah commit: gambar yang diganti / dikosongkan, dan gambar varian yang dihapus.
      const replaced = variants.flatMap((v, index) =>
        v.id && (uploaded.has(index) || v.imageUrl === "") ? [oldImageById.get(v.id)] : [],
      );
      const removed = deletedIds.map((id) => oldImageById.get(id));

      // Use transaction to ensure data consistency during update
      await prismaClient().$transaction(
        async (tx) => {
          // Update main product information
          await tx.product.update({
            where: { id: productId },
            data: {
              ...req.product,
              category: req.categoryId
                ? { connect: { id: req.categoryId } }
                : undefined,
              ProductDiscount: req.productDiscount?.id
                ? {
                    update: {
                      where: { id: req.productDiscount.id },
                      data: req.productDiscount,
                    },
                  }
                : undefined,
            },
          });

          if (deletedIds.length > 0) {
            await tx.productVariant.deleteMany({
              where: { id: { in: deletedIds }, productId },
            });
          }

          if (variants.length) {
            // Update existing variants or create new ones
            await Promise.all(
              variants.map(async (variant, index) => {
                const { id, productPrices, sku, stock, size, color } = variant;
                // Gambar: file baru → URL baru; imageUrl "" → kosong; selain itu tidak berubah.
                const newImage = uploaded.get(index);
                const imageUrl = newImage ?? (variant.imageUrl === "" ? null : undefined);

                if (id) {
                  // Update existing variant
                  await tx.productVariant.update({
                    where: { id },
                    data: {
                      sku,
                      stock,
                      size,
                      color,
                      imageUrl,
                      barcode:
                        "https://ik.imagekit.io/vieryn/Albana/ALBANA%20PRODUCT.png?updatedAt=1756954124902",
                      // Update pricing information
                      productPrices: productPrices?.id
                        ? ({
                            update: {
                              where: { id: productPrices.id },
                              data: productPrices,
                            },
                          } as unknown as Prisma.ProductPriceUncheckedUpdateManyWithoutProductVariantNestedInput)
                        : undefined,
                    },
                  });
                } else {
                  // Create new variant (tertaut ke produk yang di-update)
                  await tx.productVariant.create({
                    data: {
                      id: variantIds[index],
                      sku,
                      stock,
                      size,
                      color,
                      productId,
                      barcode:
                        "https://ik.imagekit.io/vieryn/Albana/ALBANA%20PRODUCT.png?updatedAt=1756954124902",
                      imageUrl: newImage ?? null,
                      productPrices: productPrices
                        ? { create: productPrices }
                        : undefined,
                    },
                  });
                }
              }),
            );
          }
        },
      );

      await deleteProductImages(brand, [...replaced, ...removed]);

      return ServiceResponse.success(
        "Product updated successfully.",
        existingProduct,
        StatusCodes.OK,
      );
    } catch (ex) {
      // Transaksi gagal: gambar baru tidak dipakai, gambar lama tetap.
      await deleteProductImages(brand, [...uploaded.values()]);
      const errorMessage = `Error updating product: ${(ex as Error).message}`;
      return ServiceResponse.failure(
        "An error occurred while updating product.",
        errorMessage,
        StatusCodes.INTERNAL_SERVER_ERROR,
      );
    }
  };

  public deleteProduct = async (
    productId: string,
    req: DeleteProductManyType,
    brand: BrandFolderRef,
  ) => {
    try {
      let foundProducts: Partial<Product>[];
      // Gambar varian produk yang dihapus; filenya dihapus setelah baris DB terhapus.
      const variantImagesOf = async (productIds: string[]) =>
        (
          await prismaClient().productVariant.findMany({
            where: { productId: { in: productIds } },
            select: { imageUrl: true },
          })
        ).map((v) => v.imageUrl);

      // Helper to check if any product is used in orderProduct
      const isProductUsedInOrderProduct = async (productIds: string[]) => {
        const used = await prismaClient().orderProduct.findFirst({
          where: {
            productId: {
              in: productIds,
            },
          },
        });
        return !!used;
      };

      if (req && Array.isArray(req.productIds) && req.productIds?.length > 0) {
        // Delete multiple products
        foundProducts = (await prismaClient().product.findMany({
          where: { id: { in: req.productIds } },
        })) as unknown as Product[];

        if (!foundProducts.length) {
          return ServiceResponse.failure(
            "Products not found.",
            null,
            StatusCodes.NOT_FOUND,
          );
        }

        // Check if any of the products are used in orderProduct
        const used = await isProductUsedInOrderProduct(req.productIds);
        if (used) {
          return ServiceResponse.failure(
            "Cannot delete product(s) because one or more are used in orderProduct.",
            null,
            StatusCodes.BAD_REQUEST,
          );
        }

        const ids = foundProducts.map((p) => p.id as string);
        const imageUrls = await variantImagesOf(ids);
        await prismaClient().product.deleteMany({
          where: { id: { in: ids } },
        });
        await deleteProductImages(brand, imageUrls);
      } else {
        const product = await prismaClient().product.findFirst({
          where: { id: productId },
        });

        if (!product) {
          return ServiceResponse.failure(
            "Product not found.",
            null,
            StatusCodes.NOT_FOUND,
          );
        }

        foundProducts = [product as Product];

        // Check if the product is used in orderProduct
        const used = await isProductUsedInOrderProduct([productId]);
        if (used) {
          return ServiceResponse.failure(
            "Cannot delete product because it is used in orderProduct.",
            null,
            StatusCodes.BAD_REQUEST,
          );
        }

        const imageUrls = await variantImagesOf([productId]);
        await prismaClient().product.delete({
          where: { id: productId },
        });
        await deleteProductImages(brand, imageUrls);
      }

      return ServiceResponse.success(
        "Product deleted successfully.",
        foundProducts,
        StatusCodes.OK,
      );
    } catch (ex) {
      const errorMessage = `Error deleting product: ${(ex as Error).message}`;
      return ServiceResponse.failure(
        "An error occurred while deleting product.",
        errorMessage,
        StatusCodes.INTERNAL_SERVER_ERROR,
      );
    }
  };

  public exportProducts = async (query: RequestQueryProductType) => {
    try {
      const formatter = new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        dateStyle: "short",
      });

      const exportParams = {
        ...query,
        startDate: query.startDate
          ? new Date(query.startDate).toISOString()
          : undefined,
        endDate: query.endDate
          ? new Date(query.endDate).toISOString()
          : undefined,
      };

      return exportData<
        Prisma.ProductGetPayload<{
          include: {
            productVariants: {
              include: {
                productPrices: true;
              };
            };
            category: true;
            ProductDiscount: true;
          };
        }>
      >(
        exportParams,
        async (where) => {
          const products = await prismaClient().product.findMany({
            where: where as Prisma.ProductWhereInput,
            orderBy: { createdAt: "desc" },
            include: {
              productVariants: {
                include: {
                  productPrices: true,
                },
              },
              category: true,
              ProductDiscount: true,
            },
          });

          return products.map((product) => ({
            ...product,
            name: product.name || "",
            description: product.description || "",
            type: product.type as unknown as ProductTypeEnum,
            isPublish: product.isPublish || false,
            weight: product.weight || 0,
          }));
        },
        (product, index) => {
          const variantFields = product.productVariants.reduce(
            (acc, v) => {
              acc.size.push(v.size as string);
              acc.color.push(v.color as string);
              acc.sku.push(v.sku as string);
              acc.imageUrl.push(v.imageUrl as string);
              acc.stock.push(v.stock as number);
              const buys =
                v.productPrices
                  ?.map((p) => p.buy)
                  .filter((b): b is number => b !== null) ?? [];
              acc.buy.push(...buys);
              const members =
                v.productPrices
                  ?.map((p) => p.member)
                  .filter((b): b is number => b !== null) ?? [];
              acc.member.push(...members);
              const agents =
                v.productPrices
                  ?.map((p) => p.agent)
                  .filter((b): b is number => b !== null) ?? [];
              acc.agent.push(...agents);
              const normals =
                v.productPrices
                  ?.map((p) => p.normal)
                  .filter((b): b is number => b !== null) ?? [];
              acc.normal.push(...normals);
              const resellers =
                v.productPrices
                  ?.map((p) => p.reseller)
                  .filter((b): b is number => b !== null) ?? [];
              acc.reseller.push(...resellers);
              return acc;
            },
            {
              size: [],
              color: [],
              sku: [],
              imageUrl: [],
              stock: [],
              buy: [],
              member: [],
              agent: [],
              normal: [],
              reseller: [],
            } as VariantFieldType,
          );

          return {
            No: index + 1,
            "Nama Produk": product.name ?? null,
            Kategori: product.category?.name ?? null,
            Size: variantFields.size.join(", ") ?? null,
            Warna: variantFields.color.join(", ") ?? null,
            Deskripsi: product.description ?? null,
            SKU: variantFields.sku.join(", ") ?? null,
            Gambar: variantFields.imageUrl ?? null,
            "Harga Beli (Harga Modal)": variantFields.buy.join(", ") ?? null,
            "Harga Jual": variantFields.normal.join(", ") ?? null,
            "Harga Member": variantFields.member.join(", ") ?? null,
            "Harga Agent": variantFields.agent.join(", ") ?? null,
            "Harga Reseller": variantFields.reseller.join(", ") ?? null,
            "Jumlah Stok": variantFields.stock.join(", ") ?? null,
            "Diskon Produk": product.ProductDiscount.map(
              (discount: ProductDiscount) => discount.value,
            ).join(","),
            "Tipe Diskon": product.ProductDiscount.map(
              (discount: ProductDiscount) => discount.type,
            ).join(","),
            "Berat (gram)": product.weight ?? null,
          };
        },
        "Produk",
        "Tidak ada data produk untuk di ekspor.",
      );
    } catch (ex) {
      const errorMessage = `Error exporting product: ${(ex as Error).message}`;
      return ServiceResponse.failure(
        "An error occurred while exporting product.",
        errorMessage,
        StatusCodes.INTERNAL_SERVER_ERROR,
      );
    }
  };

  public importProducts = async (file: Buffer) => {
    try {
      const brandId = requireBrandId();
      const importResult = await importData<Omit<Prisma.ProductCreateInput, "brand">>(
        file,
        (row) => {
          const categoryName = row.Kategori as string | undefined;
          const hasPrice =
            row["Harga Jual"] ||
            row["Harga Member"] ||
            row["Harga Reseller"] ||
            row["Harga Beli (Harga Modal)"] ||
            row["Harga Agent"];
          const hasVariant =
            row.SKU ||
            row.Gambar ||
            row.Size ||
            row.Warna ||
            row["Jumlah Stok"];
          const hasDiscount = row["Diskon Produk"] || row["Tipe Diskon"];

          let productVariantData:
            | Prisma.ProductVariantCreateWithoutProductInput
            | undefined = undefined;

          if (hasVariant) {
            productVariantData = {
              sku: row.SKU ? String(row.SKU) : null,
              imageUrl: row.Gambar ? String(row.Gambar).trim() : null,
              size: row.Size ? String(row.Size) : null,
              color: row.Warna ? String(row.Warna) : null,
              stock: row["Jumlah Stok"] ? Number(row["Jumlah Stok"]) : null,
              barcode: null,
              productPrices: hasPrice
                ? {
                    create: {
                      normal: row["Harga Jual"]
                        ? Number(row["Harga Jual"])
                        : null,
                      member: row["Harga Member"]
                        ? Number(row["Harga Member"])
                        : null,
                      reseller: row["Harga Reseller"]
                        ? Number(row["Harga Reseller"])
                        : null,
                      buy: row["Harga Beli (Harga Modal)"]
                        ? Number(row["Harga Beli (Harga Modal)"])
                        : null,
                      agent: row["Harga Agent"]
                        ? Number(row["Harga Agent"])
                        : null,
                    },
                  }
                : undefined,
            };
          }

          const productData: Omit<Prisma.ProductCreateInput, "brand"> = {
            name: row["Nama Produk"] ? String(row["Nama Produk"]) : null,
            // Category unik per (brandId, name): cari/buat kategori milik brand aktif.
            category: categoryName
              ? {
                  connectOrCreate: {
                    create: { name: categoryName, brandId },
                    where: { brandId_name: { brandId, name: categoryName } },
                  },
                }
              : undefined,
            description: row.Deskripsi ? String(row.Deskripsi) : null,
            weight: row["Berat (gram)"] ? Number(row["Berat (gram)"]) : null,
            productVariants: productVariantData
              ? {
                  create: productVariantData,
                }
              : undefined,
            ProductDiscount: hasDiscount
              ? {
                  create: {
                    value: row["Diskon Produk"]
                      ? Number(row["Diskon Produk"])
                      : null,
                    type: row["Tipe Diskon"]
                      ? (row["Tipe Diskon"] as ProductDiscountTypes)
                      : null,
                  },
                }
              : undefined,
          };

          console.log(productVariantData);

          return productData;
        },
        async (data) => {
          const BATCH_SIZE = 100;
          const batches = chunk(data, BATCH_SIZE);
          for (const batch of batches) {
            await Promise.all(
              batch.map((product) =>
                prismaClient().product.create({
                  data: withBrandConnect(product),
                  include: {
                    productVariants: {
                      include: {
                        productPrices: true,
                      },
                    },
                    category: true,
                    ProductDiscount: true,
                  },
                }),
              ),
            );
          }
        },
      );

      return ServiceResponse.success(
        "Berhasil mengimpor data product",
        importResult.responseObject?.length,
        StatusCodes.OK,
      );
    } catch (ex) {
      const errorMessage = `Error exporting product: ${(ex as Error).message}`;
      return ServiceResponse.failure(
        "An error occurred while exporting product.",
        errorMessage,
        StatusCodes.INTERNAL_SERVER_ERROR,
      );
    }
  };
}

export const productService = new ProductService();
