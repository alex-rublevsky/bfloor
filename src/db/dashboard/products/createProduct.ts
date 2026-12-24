import { db } from "@/db/index";
import {
  products,
  storeLocations,
  productAttributeValues,
  variations as variationsTable,
  variationAttributeValues,
} from "@/db/schema";
import type {
  CreateProductInput,
  ProductVariationInput,
  ProductWithRelations,
} from "@/db/dashboard/products/types";

import type { LibSQLTransaction } from "drizzle-orm/libsql";
import { relations } from "@/db/relations";

export async function createProduct(
  product: CreateProductInput,
): Promise<ProductWithRelations> {
  return await db.transaction(async (tx) => {
    const [insertedProduct] = await tx
      .insert(products)
      .values({
        isActive: product.isActive,
        slug: product.slug,
        sku: product.sku,
        name: product.name,
        images: product.images,
        files: product.files,
        categoryId: product.categoryId,
        brandId: product.brandId,
        collectionId: product.collectionId,
        price: product.price,
        discountedPrice: product.discountedPrice,
        description: product.description,
        importantNote: product.importantNote,
        unitOfMeasurement: product.unitOfMeasurement,
        squareMetersPerPack: product.squareMetersPerPack,
      })
      .returning();
    if (!insertedProduct) {
      throw new Error("Product was not created");
    }
    const locationRows = product.storeLocationIds.map((storeLocationId) => ({
      productId: insertedProduct.id,
      storeLocationId,
    }));

    if (locationRows.length > 0) {
      await tx.insert(storeLocations).values(locationRows);
    }

    const attributeRows = product.productAttributeValues.map((selection) => ({
      productId: insertedProduct.id,
      attributeId: selection.attributeId,
      attributeValueId: selection.attributeValueId,
    }));

    if (attributeRows.length > 0) {
      await tx.insert(productAttributeValues).values(attributeRows);
    }

    if (product.variations.length > 0) {
      await insertVariations(tx, insertedProduct.id, product.variations);
    }

    return {
      ...insertedProduct,
      storeLocationIds: product.storeLocationIds,
      productAttributeValues: product.productAttributeValues,
      variations: product.variations,
    };
  });
}

export async function insertVariations(
  tx: LibSQLTransaction<typeof relations>,
  productId: number,
  submittedVariations: ProductVariationInput[],
) {
  for (const variation of submittedVariations) {
    const [inserted] = await tx
      .insert(variationsTable)
      .values({
        productId,
        price: variation.price,
        discountedPrice: variation.discountedPrice,
        squareMetersPerPack: variation.squareMetersPerPack,
      })
      .returning({ id: variationsTable.id });

    if (!inserted) {
      throw new Error("Variation was not created");
    }

    await tx.insert(variationAttributeValues).values(
      variation.attributes.map(({ attributeId, attributeValueId }) => ({
        variationId: inserted.id,
        attributeId,
        attributeValueId,
      })),
    );
  }
}
