import { db } from "@/db/index";
import { attributes } from "@/db/schema";
import type { CreateAttributeInput } from "./types";
import type { Attribute } from "@/db/schema";
import { sql } from "drizzle-orm";

export async function createAttribute(
  attribute: CreateAttributeInput,
): Promise<Attribute> {
  const insertedAttribute = await db
    .insert(attributes)
    .values({
      slug: attribute.slug,
      name: attribute.name,
      order: sql`(select coalesce(max(${attributes.order}), 0) + 1 from ${attributes})`,
    })
    .returning()
    .then((res) => res[0]);

  return { ...insertedAttribute };
}
