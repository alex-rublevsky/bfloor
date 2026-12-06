import { z } from "astro/zod";
import { defineAction, ActionError } from "astro:actions";
import { requireAdmin } from "@/lib/api/requireAdmin";
import {
  deleteCategory,
  updateCategory,
  updateCategoryHiddenAttributes,
  createCategory,
} from "@/db/dashboard/categories/index";
import { db } from "@/db";
import {
  attributes,
  categories,
  products,
  productAttributeValues,
  variations,
  variationAttributeValues,
} from "@/db/schema";
import { and, eq, inArray, ne, or } from "drizzle-orm";
import { description, id, name, slug } from "./helpers";

async function validateCategoryUniqueness(
  name: string,
  slug: string,
  id: number = 0,
) {
  const [suchCategoryAlreadyExists] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(
      or(
        and(eq(categories.slug, slug), ne(categories.id, id)),
        and(eq(categories.name, name), ne(categories.id, id)),
      ),
    )
    .limit(1);

  if (suchCategoryAlreadyExists) {
    throw new ActionError({
      code: "CONFLICT",
      message: "Категория с таким названием или ярлыком уже существует",
    });
  }
}

async function validateHiddenAttributeIds(ids: number[]) {
  const existingAttributes = await db
    .select({ id: attributes.id })
    .from(attributes)
    .where(inArray(attributes.id, ids));

  if (existingAttributes.length !== ids.length) {
    throw new ActionError({
      code: "BAD_REQUEST",
      message: "Выбран несуществующий атрибут",
    });
  }
}

async function validateNewlyHiddenAttributesAreUnused(
  categoryId: number,
  attributeIds: number[],
) {
  if (attributeIds.length === 0) return;

  const [productAttributeUsage, variationAttributeUsage] = await Promise.all([
    db
      .selectDistinct({ attributeId: productAttributeValues.attributeId })
      .from(productAttributeValues)
      .innerJoin(products, eq(products.id, productAttributeValues.productId))
      .where(
        and(
          eq(products.categoryId, categoryId),
          inArray(productAttributeValues.attributeId, attributeIds),
        ),
      ),
    db
      .selectDistinct({ attributeId: variationAttributeValues.attributeId })
      .from(variationAttributeValues)
      .innerJoin(
        variations,
        eq(variations.id, variationAttributeValues.variationId),
      )
      .innerJoin(products, eq(products.id, variations.productId))
      .where(
        and(
          eq(products.categoryId, categoryId),
          inArray(variationAttributeValues.attributeId, attributeIds),
        ),
      ),
  ]);

  const usedAttributeIds = new Set([
    ...productAttributeUsage.map(({ attributeId }) => attributeId),
    ...variationAttributeUsage.map(({ attributeId }) => attributeId),
  ]);
  if (usedAttributeIds.size === 0) return;

  const usedAttributes = await db
    .select({ name: attributes.name })
    .from(attributes)
    .where(inArray(attributes.id, [...usedAttributeIds]));

  throw new ActionError({
    code: "CONFLICT",
    message: `Нельзя скрыть атрибуты «${usedAttributes
      .map(({ name }) => name)
      .join("», «")}»: в категории есть товары/вариации с этими атрибутами`,
  });
}

const categoryFields = {
  name,
  slug,
  description,
  hiddenAttributes: z
    .array(
      z
        .int("ID атрибута должно быть целым числом")
        .positive("ID атрибута должен быть больше нуля"),
      "Список скрытых атрибутов должен быть массивом",
    )
    .refine((items) => new Set(items).size === items.length, {
      message: "Нельзя выбрать один и тот же атрибут несколько раз",
    }),
  // image: z.instanceof(File),
};

export const category = {
  createCategory: defineAction({
    accept: "form",
    input: z.object(categoryFields),
    handler: async (input, { locals }) => {
      requireAdmin(locals);

      // const cleanName = cleanNameAndValidateSlug(input.name, input.slug);
      const cleanName = input.name.replace(/\s+/g, " ");

      await validateCategoryUniqueness(cleanName, input.slug);

      await validateHiddenAttributeIds(input.hiddenAttributes);

      return await createCategory({
        name: cleanName,
        slug: input.slug,
        description: input.description,
        hiddenAttributes: input.hiddenAttributes,
        // image: input.image,
      });
    },
  }),
  deleteCategory: defineAction({
    accept: "form",
    input: z.object({
      id: id("категории"),
    }),
    handler: async (input, { locals }) => {
      requireAdmin(locals);

      const [productExists] = await db
        .select({ id: products.id })
        .from(products)
        .where(eq(products.categoryId, input.id))
        .limit(1);

      if (productExists) {
        throw new ActionError({
          code: "CONFLICT",
          message: "Перед удалением категории удалите её товары",
        });
      }
      const deletionResult = await deleteCategory({
        id: input.id,
      });
      if (deletionResult === null) {
        throw new ActionError({
          code: "NOT_FOUND",
          message: "Категория не найдена",
        });
      } else {
        return deletionResult;
      }
    },
  }),
  updateCategory: defineAction({
    accept: "form",
    input: z.object({ ...categoryFields, id: id("категории") }),
    handler: async (input, { locals }) => {
      requireAdmin(locals);

      const [currentCategory] = await db
        .select({
          id: categories.id,
          hiddenAttributes: categories.hiddenAttributes,
        })
        .from(categories)
        .where(eq(categories.id, input.id))
        .limit(1);

      if (!currentCategory) {
        throw new ActionError({
          code: "NOT_FOUND",
          message: "Категория не найдена",
        });
      }

      const cleanName = input.name.replace(/\s+/g, " ");
      await validateCategoryUniqueness(cleanName, input.slug, input.id);
      await validateHiddenAttributeIds(input.hiddenAttributes);

      const currentlyHidden = new Set(currentCategory.hiddenAttributes);
      const newlyHidden = input.hiddenAttributes.filter(
        (attributeId) => !currentlyHidden.has(attributeId),
      );
      await validateNewlyHiddenAttributesAreUnused(input.id, newlyHidden);

      const updateResult = await updateCategory({
        id: input.id,
        name: cleanName,
        slug: input.slug,
        description: input.description,
        hiddenAttributes: input.hiddenAttributes,
      });
      if (updateResult === null) {
        throw new ActionError({
          code: "NOT_FOUND",
          message: "Категория не найдена",
        });
      } else {
        return updateResult;
      }
    },
  }),
  hideAttribute: defineAction({
    accept: "form",
    input: z.object({
      id: id("категории"),
      attributeId: id("атрибута"),
    }),
    handler: async (input, { locals }) => {
      requireAdmin(locals);

      const [currentCategory] = await db
        .select()
        .from(categories)
        .where(eq(categories.id, input.id))
        .limit(1);

      if (!currentCategory) {
        throw new ActionError({
          code: "NOT_FOUND",
          message: "Категория не найдена",
        });
      }

      await validateHiddenAttributeIds([input.attributeId]);
      if (currentCategory.hiddenAttributes.includes(input.attributeId)) {
        return currentCategory;
      }

      await validateNewlyHiddenAttributesAreUnused(input.id, [
        input.attributeId,
      ]);

      const updateResult = await updateCategoryHiddenAttributes({
        id: input.id,
        hiddenAttributes: [
          ...currentCategory.hiddenAttributes,
          input.attributeId,
        ],
      });
      if (updateResult === null) {
        throw new ActionError({
          code: "NOT_FOUND",
          message: "Категория не найдена",
        });
      }

      return updateResult;
    },
  }),
};
