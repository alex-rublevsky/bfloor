import { db } from "@/db/index";
import type { ProductFormData } from "@/db/dashboard/products/types";

export async function getProductBySlug(
  slug?: string,
): Promise<ProductFormData | null> {
  if (!slug) throw new Error("slug is required");

  const row = await db.query.products.findFirst({
    where: {
      slug: slug,
    },
    with: {
      productAttributeValues: {
        with: {
          attribute: true,
          attributeValue: true,
        },
      },
      storeLocations: {
        columns: {
          storeLocationId: true,
        },
      },
      variations: {
        columns: {
          id: true,
          price: true,
          discountedPrice: true,
          squareMetersPerPack: true,
        },
        with: {
          variationAttributeValues: {
            columns: { attributeValueId: true, attributeId: true },
            with: {
              attribute: {
                columns: {
                  name: true,
                },
              },
              attributeValue: {
                columns: {
                  name: true,
                },
              },
            },
          },
        },
      },
    },
  });
  if (!row) return null;
  const variations = row.variations.map(
    ({ variationAttributeValues, ...variation }) => ({
      ...variation,
      attributes: variationAttributeValues.map(
        ({ attributeId, attributeValueId, attribute, attributeValue }) => ({
          attributeId,
          attributeValueId,
          attributeName: attribute.name,
          valueName: attributeValue.name,
        }),
      ),
    }),
  );

  return {
    ...row,
    variations,
    storeLocationIds: row.storeLocations.map(
      ({ storeLocationId }) => storeLocationId,
    ),
    attributeValueIds: row.productAttributeValues.map(
      ({ attributeValueId }) => attributeValueId,
    ),
  };
}
