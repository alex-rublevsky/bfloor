import { db } from "@/db";
import { sql } from "drizzle-orm";
import type {
  StorefrontProductDetails,
  StorefrontAttribute,
  VariationPickerLayer,
} from "./types";

type OrderedVariationPickerLayer = VariationPickerLayer & {
  order: number;
};

type OrderedStorefrontAttribute = StorefrontAttribute & {
  order: number;
};

export async function getProductsForSlugPages(): Promise<
  StorefrontProductDetails[]
> {
  const products = await db.query.products.findMany({
    where: { isActive: true },
    with: {
      variations: {
        columns: {
          id: true,
          price: true,
          discountedPrice: true,
          squareMetersPerPack: true,
        },
        orderBy: (variation, { asc }) => [
          asc(sql`coalesce(${variation.discountedPrice}, ${variation.price})`),
          asc(variation.id),
        ],
        with: {
          variationAttributeValues: {
            columns: { attributeValueId: true, attributeId: true },
            with: {
              attribute: {
                columns: {
                  name: true,
                  order: true,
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
      category: { columns: { name: true, slug: true } },
      brand: {
        columns: { name: true, slug: true, image: true, countryId: true },
      },
      collection: { columns: { name: true, slug: true } },
      storeLocations: { columns: { storeLocationId: true } },
      productAttributeValues: {
        columns: {
          attributeId: true,
          attributeValueId: true,
        },
        with: {
          attribute: {
            columns: {
              name: true,
              order: true,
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
  });

  return products.map((product) => {
    const orderedAttributes = product.productAttributeValues
      .reduce<OrderedStorefrontAttribute[]>((groups, row) => {
        let group = groups.find(
          (attribute) => attribute.name === row.attribute.name,
        );

        if (!group) {
          group = {
            name: row.attribute.name,
            order: row.attribute.order,
            values: [],
          };
          groups.push(group);
        }

        group.values.push({ name: row.attributeValue.name });
        return groups;
      }, [])
      .sort((a, b) => a.order - b.order);

    const attributes: StorefrontAttribute[] = orderedAttributes.map(
      ({ order, ...attribute }) => attribute,
    );

    const layerMap = new Map<number, OrderedVariationPickerLayer>();
    for (const variation of product.variations) {
      for (const item of variation.variationAttributeValues) {
        let layer = layerMap.get(item.attributeId);
        if (!layer) {
          layer = {
            attributeId: item.attributeId,
            attributeName: item.attribute.name,
            order: item.attribute.order,
            values: [],
          };
          layerMap.set(item.attributeId, layer);
        }
        if (
          !layer.values.some((value) => value.valueId === item.attributeValueId)
        ) {
          layer.values.push({
            valueId: item.attributeValueId,
            valueName: item.attributeValue.name,
          });
        }
      }
    }

    const variationLayers: VariationPickerLayer[] = [...layerMap.values()]
      .sort((a, b) => a.order - b.order)
      .map(({ order, ...layer }) => ({
        ...layer,
        values: layer.values.sort((a, b) => a.valueId - b.valueId),
      }));

    const variations = product.variations.map((variation) => ({
      id: variation.id,
      price: variation.price,
      discountedPrice: variation.discountedPrice,
      squareMetersPerPack: variation.squareMetersPerPack,
      values: variationLayers.flatMap((layer) => {
        const value = variation.variationAttributeValues.find(
          (item) => item.attributeId === layer.attributeId,
        );
        return value ? [value.attributeValueId] : [];
      }),
    }));

    return {
      id: product.id,
      slug: product.slug,
      name: product.name,
      categoryId: product.categoryId,
      brandId: product.brandId,
      collectionId: product.collectionId,
      price: product.price,
      discountedPrice: product.discountedPrice,
      description: product.description,
      importantNote: product.importantNote,
      files: product.files,
      images: product.images,
      updatedAt: product.updatedAt,
      unitOfMeasurement: product.unitOfMeasurement,
      sku: product.sku,
      category: product.category,
      brand: product.brand,
      collection: product.collection,
      variations,
      variationLayers,
      hasVariations: product.variations.length > 0,

      storeLocations: product.storeLocations.map(
        ({ storeLocationId }) => storeLocationId,
      ),

      attributes,
    };
  });
}
