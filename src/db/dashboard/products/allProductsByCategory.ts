import { db } from "@/db/index";
import { and, asc, count, eq, sql } from "drizzle-orm";
import { products, type Product } from "@/db/schema";

export type DashboardProductCardData = Omit<
  Product,
  "price" | "discountedPrice"
> & {
  price: number | null;
  discountedPrice: number | null;
  hasVariations: boolean;
  hasDimensions: boolean;
};

interface ProductFilters {
  brandId?: number | null;
  collectionId?: number | null;
  problematic?: boolean;
}

const DEFAULT_PAGE_SIZE = 50;

// TODO: would it be more efficient to get the count in the getAllProductsByCategory function to reduce db calls from 2 to 1?
export async function getDashboardProductCount(
  categoryId: number | null,
  filters: ProductFilters = {},
): Promise<number> {
  const [result] = await db
    .select({ count: count() })
    .from(products)
    .where(andFilters(categoryId, filters));
  return result.count;
}

function andFilters(categoryId: number | null, filters: ProductFilters) {
  const conditions = [];
  if (categoryId) conditions.push(eq(products.categoryId, categoryId));
  if (filters.brandId) conditions.push(eq(products.brandId, filters.brandId));
  if (filters.collectionId) {
    conditions.push(eq(products.collectionId, filters.collectionId));
  }
  if (filters.problematic) {
    conditions.push(sql`${products.name} like ${"%!%"}`);
  }
  return conditions.length ? and(...conditions) : undefined;
}

export async function getAllProductsByCategory(
  categoryId: number | null,
  page: number,
  filters: ProductFilters = {},
  pageSize = DEFAULT_PAGE_SIZE,
): Promise<DashboardProductCardData[]> {
  const safePage = Math.max(1, Math.floor(page));
  const safePageSize = Math.max(1, Math.floor(pageSize));
  const offset = (safePage - 1) * safePageSize;
  const rows = await db.query.products.findMany({
    where: {
      ...(categoryId ? { categoryId } : {}),
      ...(filters.brandId ? { brandId: filters.brandId } : {}),
      ...(filters.collectionId ? { collectionId: filters.collectionId } : {}),
      ...(filters.problematic ? { name: { like: "%!%" } } : {}),
    },
    with: {
      variations: {
        columns: {
          id: true,
          price: true,
          discountedPrice: true,
        },
        orderBy: (variation) => [
          asc(sql`coalesce(${variation.discountedPrice}, ${variation.price})`),
          asc(variation.id),
        ],
        limit: 1,
      },
    },
    orderBy: (product) => [asc(product.id)],
    limit: safePageSize,
    offset,
  });

  return rows.map(({ variations, ...product }) => {
    const cheapestVariation = variations[0];
    return {
      ...product,
      price: cheapestVariation?.price ?? product.price,
      discountedPrice: cheapestVariation
        ? cheapestVariation.discountedPrice
        : product.discountedPrice,
      hasVariations: Boolean(cheapestVariation),
      hasDimensions: Boolean(product.dimensions?.trim()),
    };
  });
}
