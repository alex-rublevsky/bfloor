import { ActionError } from "astro:actions";
import { and, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import { products } from "@/db/schema";
import { generateSlug } from "@/lib/slugGeneration";

export async function resolveProductSlug(
  name: string,
  collectionName: string | null,
  brandName: string | null,
  productId?: number,
): Promise<string> {
  const candidates = getProductSlugCandidates(name, collectionName, brandName);
  if (!candidates.length) {
    throw new ActionError({
      code: "BAD_REQUEST",
      message: "Не удалось создать ярлык из названия товара",
    });
  }

  const existing = await db
    .select({ slug: products.slug })
    .from(products)
    .where(
      and(
        inArray(products.slug, candidates),
        productId !== undefined ? ne(products.id, productId) : undefined,
      ),
    );
  const taken = new Set(existing.map(({ slug }) => slug));
  const available = candidates.find((slug) => !taken.has(slug));
  if (!available) {
    throw new ActionError({
      code: "CONFLICT",
      message:
        "Не удалось создать уникальный ярлык товара — измените название товара, такое уже существует",
    });
  }
  return available;
}

function getProductSlugCandidates(
  name: string,
  collectionName: string | null,
  brandName: string | null,
): string[] {
  const base = generateSlug(name);
  if (!base) return [];

  const candidates = [base];
  const collectionSlug = collectionName ? generateSlug(collectionName) : "";
  const brandSlug = brandName ? generateSlug(brandName) : "";

  if (collectionSlug) {
    candidates.push(`${base}-${collectionSlug}`);
  }

  if (brandSlug) {
    candidates.push(
      collectionSlug
        ? `${base}-${collectionSlug}-${brandSlug}`
        : `${base}-${brandSlug}`,
    );
  }

  return [...new Set(candidates)];
}
