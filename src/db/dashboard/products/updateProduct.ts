import { db } from "@/db/index";
import {
  products,
  storeLocations,
  productAttributeValues,
  variations,
} from "@/db/schema";
import { eq, inArray } from "drizzle-orm";
import type {
  ProductWithRelations,
  UpdateProductInput,
} from "@/db/dashboard/products/types";
import { insertVariations } from "./createProduct";

export async function bulkUpdateProducts(input: {
  ids: number[];
  changes: {
    price?: number | null;
    discountedPrice?: number | null;
    storeLocationIds?: number[];
  };
}) {
  return await db.transaction(async (tx) => {
    const { storeLocationIds, ...productChanges } = input.changes;
    if (Object.keys(productChanges).length > 0) {
      await tx
        .update(products)
        .set(productChanges)
        .where(inArray(products.id, input.ids));
    }

    if (storeLocationIds !== undefined) {
      await tx
        .delete(storeLocations)
        .where(inArray(storeLocations.productId, input.ids));
      if (storeLocationIds.length > 0) {
        await tx.insert(storeLocations).values(
          input.ids.flatMap((productId) =>
            storeLocationIds.map((storeLocationId) => ({
              productId,
              storeLocationId,
            })),
          ),
        );
      }
    }
  });
}

//TODO: is it appropriate to have UpdateProductInput as a return type?
// same for the createProduct function
export async function updateProduct(
  product: UpdateProductInput,
): Promise<ProductWithRelations> {
  return await db.transaction(async (tx) => {
    const [updatedProduct] = await tx
      .update(products)
      .set({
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
        dimensions: product.dimensions,
      })
      .where(eq(products.id, product.id))
      .returning();

    if (!updatedProduct) {
      throw new Error("Product was not found");
    }

    await tx
      .delete(storeLocations)
      .where(eq(storeLocations.productId, product.id));

    const locationRows = product.storeLocationIds.map((storeLocationId) => ({
      productId: product.id,
      storeLocationId,
    }));

    if (locationRows.length > 0) {
      await tx.insert(storeLocations).values(locationRows);
    }

    await tx
      .delete(productAttributeValues)
      .where(eq(productAttributeValues.productId, product.id));

    const attributeRows = product.productAttributeValues.map((selection) => ({
      productId: updatedProduct.id,
      attributeId: selection.attributeId,
      attributeValueId: selection.attributeValueId,
    }));

    if (attributeRows.length > 0) {
      await tx.insert(productAttributeValues).values(attributeRows);
    }

    await tx.delete(variations).where(eq(variations.productId, product.id));

    if (product.variations.length > 0) {
      await insertVariations(tx, updatedProduct.id, product.variations);
    }

    return {
      ...updatedProduct,
      storeLocationIds: product.storeLocationIds,
      productAttributeValues: product.productAttributeValues,
      variations: product.variations,
    };
  });
}
