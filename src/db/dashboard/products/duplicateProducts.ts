import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db/index";
import {
  products,
  storeLocations,
  productAttributeValues,
  variations,
  variationAttributeValues,
} from "@/db/schema";
import { generateSlug } from "@/lib/slugGeneration";
import { ActionError } from "astro:actions";

export async function duplicateProducts(
  productIds: number[],
  quantity: number,
) {
  return db.transaction(async (tx) => {
    const sources = await tx
      .select()
      .from(products)
      .where(inArray(products.id, productIds));

    if (sources.length !== productIds.length) {
      throw new ActionError({
        code: "NOT_FOUND",
        message: "Некоторые выбранные товары более не существуют",
      });
    }
    const locations = await tx
      .select()
      .from(storeLocations)
      .where(inArray(storeLocations.productId, productIds));
    const attributes = await tx
      .select()
      .from(productAttributeValues)
      .where(inArray(productAttributeValues.productId, productIds));
    const sourceVariations = await tx
      .select()
      .from(variations)
      .where(inArray(variations.productId, productIds));
    const variationIds = sourceVariations.map(({ id }) => id);
    const variationAttributes = variationIds.length
      ? await tx
          .select()
          .from(variationAttributeValues)
          .where(inArray(variationAttributeValues.variationId, variationIds))
      : [];

    const copied = [];
    for (const source of sources) {
      for (let copyNumber = 1; copyNumber <= quantity; copyNumber++) {
        let nameNumber = copyNumber;
        let name = `копия-${nameNumber} ${source.name}`;
        if (source.collectionId !== null) {
          while (
            (
              await tx
                .select({ id: products.id })
                .from(products)
                .where(
                  and(
                    eq(products.collectionId, source.collectionId),
                    eq(products.name, name),
                  ),
                )
            ).length
          ) {
            nameNumber++;
            name = `копия-${nameNumber} ${source.name}`;
          }
        }
        const baseSlug =
          generateSlug(name) +
          (source.collectionId ? `-${source.collectionId}` : "");
        let slug = baseSlug;
        let slugSuffix = 1;
        while (
          (
            await tx
              .select({ id: products.id })
              .from(products)
              .where(inArray(products.slug, [slug]))
          ).length
        ) {
          slug = `${baseSlug}-${slugSuffix++}`;
        }

        const [copy] = await tx
          .insert(products)
          .values({
            isActive: source.isActive,
            sku: null,
            name,
            slug,
            images: [],
            files: source.files,
            dimensions: source.dimensions,
            categoryId: source.categoryId,
            brandId: source.brandId,
            collectionId: source.collectionId,
            price: source.price,
            discountedPrice: source.discountedPrice,
            unitOfMeasurement: source.unitOfMeasurement,
            squareMetersPerPack: source.squareMetersPerPack,
            description: source.description,
            importantNote: source.importantNote,
          })
          .returning();
        if (!copy)
          throw new ActionError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Ошибка копирования товара",
          });
        copied.push(copy);

        const sourceLocations = locations.filter(
          (row) => row.productId === source.id,
        );
        if (sourceLocations.length)
          await tx.insert(storeLocations).values(
            sourceLocations.map(({ storeLocationId }) => ({
              productId: copy.id,
              storeLocationId,
            })),
          );
        const sourceAttributes = attributes.filter(
          (row) => row.productId === source.id,
        );
        if (sourceAttributes.length)
          await tx.insert(productAttributeValues).values(
            sourceAttributes.map(({ attributeId, attributeValueId }) => ({
              productId: copy.id,
              attributeId,
              attributeValueId,
            })),
          );

        for (const variation of sourceVariations.filter(
          (row) => row.productId === source.id,
        )) {
          const [newVariation] = await tx
            .insert(variations)
            .values({
              productId: copy.id,
              price: variation.price,
              discountedPrice: variation.discountedPrice,
              squareMetersPerPack: variation.squareMetersPerPack,
            })
            .returning({ id: variations.id });
          if (!newVariation)
            throw new ActionError({
              code: "INTERNAL_SERVER_ERROR",
              message: "Копия вариации товара не смогла быть создана",
            });
          const values = variationAttributes.filter(
            (row) => row.variationId === variation.id,
          );
          if (values.length)
            await tx.insert(variationAttributeValues).values(
              values.map(({ attributeId, attributeValueId }) => ({
                variationId: newVariation.id,
                attributeId,
                attributeValueId,
              })),
            );
        }
      }
    }
    return copied.length;
  });
}
