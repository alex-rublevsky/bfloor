import { db } from "@/db/index";
import { categories } from "@/db/schema";
import { eq } from "drizzle-orm";
import type { Category } from "@/db/schema";

type UpdateCategoryHiddenAttributesInput = Pick<
  Category,
  "id" | "hiddenAttributes"
>;

export async function updateCategoryHiddenAttributes(
  category: UpdateCategoryHiddenAttributesInput,
): Promise<Category | null> {
  const [updatedCategory] = await db
    .update(categories)
    .set({ hiddenAttributes: category.hiddenAttributes })
    .where(eq(categories.id, category.id))
    .returning();

  return updatedCategory ?? null;
}
