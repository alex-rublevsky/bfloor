import {
  deleteProduct,
  updateProduct,
  bulkUpdateProducts,
  createProduct,
} from "@/db/dashboard/products/index";
import { requireAdmin } from "@/lib/api/requireAdmin";
import { z } from "astro/zod";
import { ActionError, defineAction } from "astro:actions";
// import {
//   finalizeMedia,
//   prepareMedia,
//   rollbackPreparedMedia,
// } from "@/lib/update-media";
// import { deleteObjects } from "@/lib/storage";
import { STORE_LOCATIONS } from "@/lib/storeLocations";
import { UNITS_OF_MEASUREMENT } from "@/lib/units";
import { db } from "@/db";
import {
  attributes,
  attributeValues,
  brands,
  categories,
  collections,
  products,
} from "@/db/schema";
import { and, eq, inArray, ne, or } from "drizzle-orm";
import type { AttributeSelection } from "@/db/dashboard/products/index";
import {
  cleanNameAndValidateSlug,
  description,
  id,
  name,
  nullableNumber,
  slug,
} from "./helpers";
import { duplicateProducts } from "@/db/dashboard/products/duplicateProducts";
import { STAGING_PREFIX } from "@/constants";
import { s3 } from "@/lib/s3";
import {
  CopyObjectCommand,
  DeleteObjectsCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";
import { S3_BUCKET_NAME } from "astro:env/server";

type UnitOfMeasurement = (typeof UNITS_OF_MEASUREMENT)[number]["id"];
const unitOfMeasurementIds = UNITS_OF_MEASUREMENT.map(({ id }) => id) as [
  UnitOfMeasurement,
  ...UnitOfMeasurement[],
];
const unitOfMeasurement = z.enum(
  unitOfMeasurementIds,
  "Единица измерения указана некорректно",
);

const storeLocationId = z
  .int("ID магазина должно быть целым числом")
  .nonnegative("ID магазина не может быть отрицательным числом")
  .refine(
    (id) => STORE_LOCATIONS.some((location) => location.id === id),
    "Выбран несуществующий магазин",
  );

//TODO: how exactly does the superRefine work?
const storeLocationIds = z
  .array(storeLocationId, "Список магазинов должен быть массивом")
  .min(1, "Необходимо выбрать хотя бы один магазин")
  .superRefine((ids, ctx) => {
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({
        code: "custom",
        message: "Нельзя выбрать один и тот же магазин несколько раз",
      });
    }
  });

const sku = z
  .string()
  .trim()
  .normalize()
  .toUpperCase()
  .transform((value) => (value === "" ? null : value))
  .nullable();

const attributeValueIds = z
  .array(
    z
      .int("ID значения атрибута должно быть целым числом")
      .positive("ID значения атрибута должен быть больше нуля"),
    "Список значений атрибутов должен быть массивом",
  )
  .refine((items) => new Set(items).size === items.length, {
    message: "Нельзя выбрать одно и то же значение атрибута несколько раз",
  });

const variationSchema = z
  .object({
    price: z.coerce
      .number("Цена вариации должна быть числом")
      .positive("Цена вариации должна быть больше нуля"),
    discountedPrice: nullableNumber("Скидочная цена"),
    squareMetersPerPack: nullableNumber("Площадь упаковки"),
    attributes: z.array(
      z.object({
        attributeId: z.coerce.number().int().positive(),
        attributeValueId: z.coerce
          .number()
          .int("ID значения атрибута должно быть целым числом")
          .positive("Выберите значение атрибута"),
      }),
    ),
  })
  .superRefine((variation, ctx) => {
    if (
      variation.discountedPrice !== null &&
      variation.discountedPrice >= variation.price
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["discountedPrice"],
        message: "Скидочная цена вариации должна быть меньше основной",
      });
    }
  });

type ParsedVariation = z.infer<typeof variationSchema>;

const variations = z
  .string()
  .transform((raw, ctx) => {
    try {
      return JSON.parse(raw);
    } catch {
      ctx.addIssue({ code: "custom", message: "Некорректные данные вариаций" });
      return z.NEVER;
    }
  })
  .pipe(z.array(variationSchema));

// TODO: Currently, if uploaded quickly, the same file can be submitted once,
//   and after saving the product, there is no error showing up, though
//   the saving doesn't go through. Make sure to implement error component
//   state to the image drop zone for zot validation to show the error in there
//
//look into relevant TODOS in the dropzone file
const images = z
  .string()
  .transform((raw, ctx) => {
    try {
      return JSON.parse(raw);
    } catch {
      ctx.addIssue({
        code: "custom",
        message: "Некорректный список изображений",
      });
      return z.NEVER;
    }
  })
  .pipe(
    z
      .array(z.string().min(1))
      .max(20, "Можно добавить не более 20 изображений")
      .refine((keys) => new Set(keys).size === keys.length, {
        message: "Нельзя добавлять изображения с одинаковыми названиями",
      }),
  );

const files = z
  .string()
  .transform((raw, ctx) => {
    try {
      return JSON.parse(raw);
    } catch {
      ctx.addIssue({
        code: "custom",
        message: "Некорректный список PDF-файлов",
      });
      return z.NEVER;
    }
  })
  .pipe(
    z
      .array(z.string().min(1))
      .max(30, "Можно добавить не более 30 файлов")
      .refine((keys) => new Set(keys).size === keys.length, {
        message: "Нельзя добавлять файлы с одинаковыми названиями",
      }),
  );

const productFields = {
  isActive: z.coerce.boolean(
    "Статус активности товара должен иметь логическое значение",
  ),
  name,
  slug,
  sku,
  categoryId: z
    .int({
      error: (iss) =>
        iss.input === null
          ? "Категория обязательна"
          : "ID категории должно быть целым числом",
    })
    .positive("ID категории должен быть больше нуля"),
  brandId: z
    .int("ID производителя должно быть целым числом")
    .positive("ID производителя должен быть больше нуля")
    .nullable(),
  collectionId: z
    .int("ID коллекции должно быть целым числом")
    .positive("ID коллекции должен быть больше нуля")
    .nullable(),
  price: nullableNumber("Цена"),
  discountedPrice: nullableNumber("Скидка"),
  description,
  importantNote: description,
  dimensions: description,
  storeLocationIds,
  unitOfMeasurement,
  squareMetersPerPack: nullableNumber("Площадь упаковки"),
  attributeValueIds,
  variations,
  images,
  files,
};

const bulkUpdateInput = z
  .object({
    mode: z.enum(
      ["preview", "apply"],
      "Ошибка типа запроса для группового изменения товара",
    ),
    ids: z.array(id("товара")).min(1, "Выберите хотя бы один товар"),

    price: z.preprocess(
      (value) => (value === null || value === "" ? undefined : value),
      z.coerce
        .number(`Цена должна быть числом`)
        .positive(
          `Благотворительностью не занимаемся, нулевую цену не указываем!`,
        )
        .optional(),
    ),
    discountedPrice: z.preprocess(
      (value) => (value === null || value === "" ? undefined : value),
      z.coerce
        .number(`Скидочная цена должна быть числом`)
        .nonnegative(`Скидочная цена не может быть отрицательной`)
        .optional(),
    ),

    storeLocationIds: z.array(storeLocationId).optional(),
  })
  .superRefine((input, ctx) => {
    if (
      input.price === undefined &&
      input.discountedPrice === undefined &&
      !input.storeLocationIds?.length
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["price"],
        message: "Укажите хотя бы одно значение для изменения",
      });
    }
  });

const duplicateInput = z.object({
  ids: z
    .string()
    .transform((raw, ctx) => {
      try {
        return JSON.parse(raw);
      } catch {
        ctx.addIssue({
          code: "custom",
          message: "Некорректный список товаров",
        });
        return z.NEVER;
      }
    })
    .pipe(
      z
        .array(id("товара"))
        .min(1, "Выберите хотя бы один товар")
        .max(25, "За один раз можно выбрать не более 25 товаров")
        .refine((ids) => new Set(ids).size === ids.length, {
          message: "Нельзя выбрать один и тот же товар несколько раз",
        }),
    ),
  quantity: z
    .number()
    .int()
    .min(1)
    .max(25, "За один раз можно создать не более 25 копий каждого товара"),
});

export const product = {
  deleteStagedImage: defineAction({
    accept: "json",
    input: z.object({ key: z.string().startsWith(STAGING_PREFIX) }),
    handler: async ({ key }, { locals }) => {
      requireAdmin(locals);
      await deleteMedia([key]);
    },
  }),
  duplicateProducts: defineAction({
    accept: "form",
    input: duplicateInput,

    handler: async (input, { locals }) => {
      requireAdmin(locals);

      const duplicatedCount = await duplicateProducts(
        input.ids,
        input.quantity,
      );
      return { duplicatedCount };
    },
  }),
  bulkUpdateProducts: defineAction({
    accept: "form",
    input: bulkUpdateInput,

    handler: async (input, { locals }) => {
      requireAdmin(locals);

      const ids = [...new Set(input.ids)];
      const discountedPrice =
        input.discountedPrice === 0 ? null : input.discountedPrice;

      const changes: {
        price?: number | null;
        discountedPrice?: number | null;
        storeLocationIds?: number[];
      } = {
        ...(input.price !== undefined ? { price: input.price } : {}),
        ...(input.discountedPrice !== undefined
          ? { discountedPrice: input.discountedPrice }
          : {}),
        ...(input.storeLocationIds?.length
          ? { storeLocationIds: input.storeLocationIds }
          : {}),
      };

      if (input.price === 0) {
        throw new ActionError({
          code: "BAD_REQUEST",
          message:
            "Благотворительностью не занимаемся, нулевую цену не указываем!",
        });
      }

      if (discountedPrice !== undefined && discountedPrice !== null) {
        validateDiscount(changes.price ?? null, discountedPrice);
      }

      if (input.mode === "preview") {
        return {
          mode: "preview" as const,
          ids,
          count: ids.length,
          changes,
        };
      }

      await bulkUpdateProducts({ ids, changes });

      return {
        mode: "applied" as const,
        updatedCount: ids.length,
      };
    },
  }),
  createProduct: defineAction({
    accept: "form",
    input: z.object(productFields),
    handler: async (input, { locals }) => {
      requireAdmin(locals);
      // const cleanName = cleanNameAndValidateSlug(input.name, input.slug);
      const cleanName = input.name.replace(/\s+/g, " ");

      const uniqueSlug = generateUniqueSlug(input.slug, input.collectionId);

      await validateProductUniqueness(
        cleanName,
        uniqueSlug,
        input.collectionId,
      );

      const { price, discountedPrice } = validateProductPricing(
        input.price,
        input.discountedPrice,
        input.variations,
      );

      await validateSKU(input.sku, input.collectionId);

      await validateBrandAndCollection(input.brandId, input.collectionId);

      const {
        selections: submittedProductAttributeValues,
        hiddenAttributeIds,
      } = await resolveCategoryAndAllowedAttributeValues(
        input.categoryId,
        input.attributeValueIds,
      );

      // TODO: if we put validateVariationAttributeIds to run before validateVariations, can validateVariations be simplified in its logic?
      const variationAttributeIds = getVariationAttributeIds(input.variations);
      validateVariations(input.variations);
      await validateVariationAttributeIds(variationAttributeIds);
      validateVariationAttributesAllowedForCategory(
        hiddenAttributeIds,
        variationAttributeIds,
      );
      await validateVariationAttributeValues(input.variations);

      const productAttributeValues = mergeVariationValuesIntoProductAttributes(
        submittedProductAttributeValues,
        variationAttributeIds,
        input.variations,
      );

      const media = await prepareMedia(input.images);

      let createdResult;
      try {
        createdResult = await createProduct({
          isActive: input.isActive,
          name: cleanName,
          slug: uniqueSlug,
          sku: input.sku,
          categoryId: input.categoryId,
          brandId: input.brandId,
          collectionId: input.collectionId,
          price: price,
          discountedPrice: discountedPrice,
          description: input.description,
          importantNote: input.importantNote,
          dimensions: input.dimensions,
          storeLocationIds: input.storeLocationIds,
          unitOfMeasurement: input.unitOfMeasurement,
          squareMetersPerPack: input.squareMetersPerPack,
          productAttributeValues: productAttributeValues,
          variations: input.variations,
          images: media.finalImages,
          files: input.files,
        });
      } catch (error) {
        await deleteMedia([...media.copiedKeysToRollback]).catch(
          (cleanupError) => {
            console.error("Unable to roll back product media", cleanupError);
          },
        );

        throw error;
      }

      await deleteMedia(media.stagingKeysToDelete).catch((error) => {
        console.error("Unable to delete staged product media", error);
      });

      return createdResult;
    },
  }),
  deleteProduct: defineAction({
    accept: "form",
    input: z.object({
      id: id("товара"),
    }),
    handler: async (input, { locals }) => {
      requireAdmin(locals);

      const [{ imagesToBeDeleted }] = await db
        .select({ imagesToBeDeleted: products.images })
        .from(products)
        .where(eq(products.id, input.id))
        .limit(1);

      const deletionResult = await deleteProduct({
        id: input.id,
      });
      if (deletionResult === null) {
        throw new ActionError({
          code: "NOT_FOUND",
          message: "Товар не найден",
        });
      } else {
        await deleteMedia(imagesToBeDeleted).catch((error) => {
          console.error("Unable to delete product media", error);
        });
        return deletionResult;
      }
    },
  }),
  updateProduct: defineAction({
    accept: "form",
    input: z.object({
      ...productFields,
      id: id("товара"),
    }),
    handler: async (input, { locals }) => {
      requireAdmin(locals);

      const [existingProduct] = await db
        .select({ id: products.id, alreadyExistingImages: products.images })
        .from(products)
        .where(eq(products.id, input.id))
        .limit(1);

      if (!existingProduct) {
        throw new ActionError({
          code: "NOT_FOUND",
          message: "Товар не найден",
        });
      }

      // TODO: slug CAN be different than the name, since the slug is
      // globally unique while the name is unique within a collection.
      // Though it should still be 1:1 in the context of all entities other than products
      // const cleanName = cleanNameAndValidateSlug(input.name, input.slug);
      const cleanName = input.name.replace(/\s+/g, " ");
      const uniqueSlug = generateUniqueSlug(input.slug, input.collectionId);

      await validateProductUniqueness(
        cleanName,
        uniqueSlug,
        input.collectionId,
        input.id,
      );

      const { price, discountedPrice } = validateProductPricing(
        input.price,
        input.discountedPrice,
        input.variations,
      );

      await validateSKU(input.sku, input.collectionId, input.id);

      await validateBrandAndCollection(input.brandId, input.collectionId);

      const {
        selections: submittedProductAttributeValues,
        hiddenAttributeIds,
      } = await resolveCategoryAndAllowedAttributeValues(
        input.categoryId,
        input.attributeValueIds,
      );

      const variationAttributeIds = getVariationAttributeIds(input.variations);
      validateVariations(input.variations);
      await validateVariationAttributeIds(variationAttributeIds);
      validateVariationAttributesAllowedForCategory(
        hiddenAttributeIds,
        variationAttributeIds,
      );
      await validateVariationAttributeValues(input.variations);

      const productAttributeValues = mergeVariationValuesIntoProductAttributes(
        submittedProductAttributeValues,
        variationAttributeIds,
        input.variations,
      );

      const media = await prepareMedia(
        input.images,
        existingProduct.alreadyExistingImages,
      );

      let updateResult;
      try {
        updateResult = await updateProduct({
          id: input.id,
          isActive: input.isActive,
          name: cleanName,
          slug: uniqueSlug,
          sku: input.sku,
          importantNote: input.importantNote,
          price: price,
          discountedPrice: discountedPrice,
          categoryId: input.categoryId,
          brandId: input.brandId,
          collectionId: input.collectionId,
          description: input.description,
          storeLocationIds: input.storeLocationIds,
          unitOfMeasurement: input.unitOfMeasurement,
          squareMetersPerPack: input.squareMetersPerPack,
          dimensions: input.dimensions,
          productAttributeValues: productAttributeValues,
          variations: input.variations,
          images: media.finalImages,
          files: input.files,
        });
        if (updateResult === null) {
          throw new ActionError({
            code: "NOT_FOUND",
            message: "Товар не найден",
          });
        }
      } catch (error) {
        await deleteMedia(media.copiedKeysToRollback).catch((cleanupError) => {
          console.error("Unable to roll back product media", cleanupError);
        });

        throw error;
      }

      await deleteMedia([
        ...media.imagesToDelete,
        ...media.stagingKeysToDelete,
      ]).catch((error) => {
        console.error(
          "Unable to delete removed images and staged product media",
          error,
        );
      });

      return updateResult;
    },
  }),
};

async function deleteMedia(imagesToDelete: string[]) {
  if (imagesToDelete.length === 0) return;

  const toS3Key = (path: string) =>
    path.startsWith("images/") ? path : `images/${path}`;

  const uniqueImagesToDelete = new Set(imagesToDelete);
  const s3KeysToDelete = [...uniqueImagesToDelete].map(toS3Key);

  const response = await s3.send(
    new DeleteObjectsCommand({
      Bucket: S3_BUCKET_NAME,
      Delete: {
        Objects: s3KeysToDelete.map((Key) => ({ Key })),
        Quiet: false,
      },
    }),
  );

  if (response.Errors?.length) {
    throw new Error(
      `Failed to delete media: ${response.Errors.map(
        ({ Key, Code }) =>
          `${Key ?? "(unknown key)"} (${Code ?? "unknown error"})`,
      ).join(", ")}`,
    );
  }
}

async function prepareMedia(
  submittedImages: string[],
  alreadyExistingImages?: string[],
) {
  const existing = new Set(alreadyExistingImages ?? []);
  let finalImages: string[] = [];
  const stagingKeysToDelete: string[] = [];
  const copiedKeysToRollback: string[] = [];

  // Reject invalid keys before creating any final objects.
  for (const key of submittedImages) {
    if (!existing.has(key) && !key.startsWith(STAGING_PREFIX)) {
      throw new ActionError({
        code: "BAD_REQUEST",
        message: "Список изображений содержит недопустимый ключ",
      });
    }
  }

  try {
    for (const key of submittedImages) {
      if (existing.has(key)) {
        finalImages.push(key);
        continue;
      }

      const destinationKey = await moveStagingImageToFinalDestination(key);
      stagingKeysToDelete.push(key);
      copiedKeysToRollback.push(destinationKey);
      finalImages.push(destinationKey.replace(/^images\//, ""));
    }
  } catch (error) {
    await deleteMedia(copiedKeysToRollback).catch((cleanupError) => {
      console.error("Unable to roll back product media", cleanupError);
    });
    throw error;
  }

  const imagesToDelete = (alreadyExistingImages ?? []).filter(
    (key) => !finalImages.includes(key),
  );

  return {
    finalImages,
    imagesToDelete,
    stagingKeysToDelete,
    copiedKeysToRollback,
  };
}

async function moveStagingImageToFinalDestination(key: string) {
  // this check is required since when uploading files to staging, the expectedSize is only a client claim
  // but in this project we can trust it
  //   const source = await s3.send(
  //     new HeadObjectCommand({ Bucket: S3_BUCKET_NAME, Key: key }),
  //   );
  //
  //   if (!source.ContentLength || head.ContentLength > MAX_SIZE) {
  //     throw new ActionError({
  //       code: "BAD_REQUEST",
  //       message: "Изображение имеет недопустимый формат или размер",
  //     });
  //   }

  const now = new Date();
  const directory = `images/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}`;

  const fileName = key.slice(key.lastIndexOf("/") + 1);
  const lastDot = fileName.lastIndexOf(".");
  const stem = fileName.slice(0, lastDot);
  const extension = fileName.slice(lastDot);
  const encodedCopySource = `${S3_BUCKET_NAME}/${key
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;

  for (let suffix = 0; ; suffix++) {
    const candidateName =
      suffix === 0 ? fileName : `${stem}-${suffix}${extension}`;
    const destinationKey = `${directory}/${candidateName}`;

    try {
      await s3.send(
        new HeadObjectCommand({
          Bucket: S3_BUCKET_NAME,
          Key: destinationKey,
        }),
      );

      // This key already exists. Try the next suffix.
      continue;
    } catch (error) {
      if (!isS3NotFound(error)) {
        throw error;
      }
    }

    await s3.send(
      new CopyObjectCommand({
        Bucket: S3_BUCKET_NAME,
        CopySource: encodedCopySource,
        Key: destinationKey,
      }),
    );

    return destinationKey;
  }
}

function isS3NotFound(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;

  const candidate = error as {
    name?: string;
    $metadata?: { httpStatusCode?: number };
  };

  return (
    candidate.$metadata?.httpStatusCode === 404 ||
    candidate.name === "NotFound" ||
    candidate.name === "NoSuchKey"
  );
}

function validateProductPricing(
  price: number | null,
  discountedPrice: number | null,
  variations: ParsedVariation[],
) {
  if (variations.length > 0) {
    return {
      price: null,
      discountedPrice: null,
    };
  }

  if (price === null) {
    throw new ActionError({
      code: "BAD_REQUEST",
      message: "Необходимо указать цену",
    });
  }

  if (discountedPrice !== null && discountedPrice >= price) {
    throw new ActionError({
      code: "BAD_REQUEST",
      message: "Скидочная цена должна быть меньше основной",
    });
  }
  return { price, discountedPrice };
}

function generateUniqueSlug(slug: string, collectionId: number | null) {
  if (collectionId) {
    return slug + "-" + collectionId;
  } else {
    return slug;
  }
}

async function validateProductUniqueness(
  name: string,
  slug: string,
  collectionId: number | null,
  id: number = 0,
) {
  const [suchProductSlugAlreadyExists] = await db
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.slug, slug), ne(products.id, id)))
    .limit(1);

  if (suchProductSlugAlreadyExists) {
    throw new ActionError({
      code: "CONFLICT",
      message: "Товар с таким ярлыком уже существует",
    });
  }
  if (collectionId) {
    const [suchProductNameAlreadyExists] = await db
      .select({ id: products.id })
      .from(products)
      .where(
        and(
          eq(products.collectionId, collectionId),
          eq(products.name, name),
          ne(products.id, id),
        ),
      )
      .limit(1);

    if (suchProductNameAlreadyExists) {
      throw new ActionError({
        code: "CONFLICT",
        message: "Товар с таким названием уже существует в этой коллекции",
      });
    }
  }
}

async function validateBrandAndCollection(
  brandId: number | null,
  collectionId: number | null,
) {
  // TODO: does it make sense to parallelize fetch of brand and collection if both a present?
  if (!brandId && collectionId) {
    throw new ActionError({
      code: "BAD_REQUEST",
      message: "Коллекция не может быть выбрана без производителя",
    });
  }

  if (brandId) {
    const [existingBrand] = await db
      .select({
        id: brands.id,
      })
      .from(brands)
      .where(eq(brands.id, brandId))
      .limit(1);
    if (!existingBrand) {
      throw new ActionError({
        code: "NOT_FOUND",
        message: "Выбранного производителя не существует",
      });
    }
  }

  if (collectionId) {
    const [collection] = await db
      .select({
        id: collections.id,
        brandId: collections.brandId,
      })
      .from(collections)
      .where(eq(collections.id, collectionId))
      .limit(1);
    if (!collection) {
      throw new ActionError({
        code: "NOT_FOUND",
        message: "Выбранной коллекции не существует",
      });
    }

    if (collection.brandId !== brandId) {
      throw new ActionError({
        code: "BAD_REQUEST",
        message: "Выбранная коллекция не принадлежит выбранному производителю",
      });
    }
  }
}

async function resolveProductAttributeValues(
  ids: number[],
): Promise<AttributeSelection[]> {
  const existingAttributeValues = await db
    .select({
      attributeId: attributeValues.attributeId,
      attributeValueId: attributeValues.id,
    })
    .from(attributeValues)
    .where(inArray(attributeValues.id, ids));

  if (existingAttributeValues.length !== ids.length) {
    throw new ActionError({
      code: "BAD_REQUEST",
      message: "Выбрано несуществующее значение атрибута",
    });
  }

  return existingAttributeValues;
}

async function resolveCategoryAndAllowedAttributeValues(
  categoryId: number,
  attributeValueIds: number[],
): Promise<{
  selections: AttributeSelection[];
  hiddenAttributeIds: Set<number>;
}> {
  const [category] = await db
    .select({
      id: categories.id,
      hiddenAttributes: categories.hiddenAttributes,
    })
    .from(categories)
    .where(eq(categories.id, categoryId))
    .limit(1);

  if (!category) {
    throw new ActionError({
      code: "NOT_FOUND",
      message: "Выбранной категории не существует",
    });
  }

  const hiddenAttributeIds = new Set(category.hiddenAttributes);

  if (attributeValueIds.length === 0) {
    return {
      selections: [],
      hiddenAttributeIds,
    };
  }

  const resolvedSelections =
    await resolveProductAttributeValues(attributeValueIds);

  const selections = resolvedSelections.filter(
    ({ attributeId }) => !hiddenAttributeIds.has(attributeId),
  );

  return {
    selections,
    hiddenAttributeIds,
  };
}

//used in bulk price updates
function validateDiscount(
  price: number | null,
  discountedPrice: number | null,
) {
  if (discountedPrice === null) return;
  if (price === null) {
    throw new ActionError({
      code: "BAD_REQUEST",
      message: "Скидочная цена не может быть установлена без основной",
    });
  }
  if (discountedPrice >= price) {
    throw new ActionError({
      code: "BAD_REQUEST",
      message: "Скидочная цена должна быть меньше основной",
    });
  }
}

async function validateSKU(
  sku: string | null,
  collectionId: number | null,
  productId: number = 0,
) {
  if (!sku) return;

  const conditions = collectionId
    ? and(
        eq(products.collectionId, collectionId),
        eq(products.sku, sku),
        ne(products.id, productId),
      )
    : and(eq(products.sku, sku), ne(products.id, productId));

  const [existingSKU] = await db
    .select({ id: products.id })
    .from(products)
    .where(conditions)
    .limit(1);

  if (!existingSKU) return;

  throw new ActionError({
    code: "CONFLICT",
    message: collectionId
      ? "Такой артикул уже существует в выбранной коллекции"
      : "Такой артикул уже существует среди всех товаров. Если выбрать определённого производителя, то артикул должен будет быть уникальным лишь в контексте выбранного бренда",
  });
}

function validateVariationAttributesAllowedForCategory(
  hiddenAttributeIds: Set<number>,
  variationAttributeIds: number[],
): void {
  if (
    variationAttributeIds.some((attributeId) =>
      hiddenAttributeIds.has(attributeId),
    )
  ) {
    throw new ActionError({
      code: "BAD_REQUEST",
      message:
        "У вариаций используется атрибут не разрешённый у данной категории",
    });
  }
}

async function validateVariationAttributeValues(variations: ParsedVariation[]) {
  const selections = variations.flatMap((variation) => variation.attributes);

  const valueIds = [
    ...new Set(selections.map(({ attributeValueId }) => attributeValueId)),
  ];

  if (valueIds.length === 0) return;

  const rows = await db
    .select({
      attributeId: attributeValues.attributeId,
      attributeValueId: attributeValues.id,
    })
    .from(attributeValues)
    .where(inArray(attributeValues.id, valueIds));

  const actualAttributeByValueId = new Map(
    rows.map(({ attributeId, attributeValueId }) => [
      attributeValueId,
      attributeId,
    ]),
  );

  for (const selection of selections) {
    if (
      actualAttributeByValueId.get(selection.attributeValueId) !==
      selection.attributeId
    ) {
      throw new ActionError({
        code: "BAD_REQUEST",
        message: "Выбранное значение не принадлежит указанному атрибуту",
      });
    }
  }
}

function mergeVariationValuesIntoProductAttributes(
  generalAttributeSelections: AttributeSelection[],
  variationAttributeIds: number[],
  variations: ParsedVariation[],
): AttributeSelection[] {
  const variationAttributeIdSet = new Set(variationAttributeIds);
  const mergedByPair = new Map<string, AttributeSelection>();

  for (const selection of generalAttributeSelections) {
    if (!variationAttributeIdSet.has(selection.attributeId)) {
      mergedByPair.set(
        `${selection.attributeId}:${selection.attributeValueId}`,
        selection,
      );
    }
  }

  for (const variation of variations) {
    for (const selection of variation.attributes) {
      mergedByPair.set(
        `${selection.attributeId}:${selection.attributeValueId}`,
        selection,
      );
    }
  }

  return [...mergedByPair.values()];
}

function getVariationAttributeIds(variations: ParsedVariation[]): number[] {
  return variations[0]?.attributes.map(({ attributeId }) => attributeId) ?? [];
}

function validateVariations(variations: ParsedVariation[]) {
  const variationAttributeIds = getVariationAttributeIds(variations);

  if (variations.length === 0) {
    return;
  }

  if (variationAttributeIds.length === 0) {
    throw new ActionError({
      code: "BAD_REQUEST",
      message: "Для вариаций выберите хотя бы один отличительный атрибут",
    });
  }

  const selectedIds = [...variationAttributeIds].sort((a, b) => a - b);
  if (new Set(selectedIds).size !== selectedIds.length) {
    throw new ActionError({
      code: "BAD_REQUEST",
      message: "Атрибут нельзя выбрать несколько раз",
    });
  }
  const seenCombinations = new Set<string>();

  for (const [index, variation] of variations.entries()) {
    const submittedIds = variation.attributes.map((item) => item.attributeId);
    const submittedSet = new Set(submittedIds);

    const hasExactlySelectedAttributes =
      submittedIds.length === selectedIds.length &&
      submittedSet.size === submittedIds.length &&
      selectedIds.every((id) => submittedSet.has(id));

    if (!hasExactlySelectedAttributes) {
      throw new ActionError({
        code: "BAD_REQUEST",
        message: `Вариация №${index + 1}: заполните все атрибуты`,
      });
    }

    const signature = variation.attributes
      .map(
        ({ attributeId, attributeValueId }) =>
          [attributeId, attributeValueId] as const,
      )
      .sort(([a], [b]) => a - b)
      .map(
        ([attributeId, attributeValueId]) =>
          `${attributeId}:${attributeValueId}`,
      )
      .join("|");

    if (seenCombinations.has(signature)) {
      throw new ActionError({
        code: "BAD_REQUEST",
        message: "Комбинации атрибутов у вариаций должны быть уникальны",
      });
    }

    seenCombinations.add(signature);
  }
}

async function validateVariationAttributeIds(
  attributeIds: number[],
): Promise<void> {
  if (attributeIds.length === 0) return;

  const rows = await db
    .select({ id: attributes.id })
    .from(attributes)
    .where(inArray(attributes.id, attributeIds));

  if (rows.length !== attributeIds.length) {
    throw new ActionError({
      code: "BAD_REQUEST",
      message: "Выбран несуществующий атрибут вариации",
    });
  }
}
