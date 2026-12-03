import type {
  NewProduct,
  Product,
  StoreLocation,
  AttributeValue,
  Attribute,
  Variation,
} from "@/db/schema";

type StoreLocationId = StoreLocation["storeLocationId"];

export type AttributeSelection = {
  attributeId: Attribute["id"];
  attributeValueId: AttributeValue["id"];
};

export type ProductFormVariation = Pick<
  Variation,
  "id" | "price" | "discountedPrice" | "squareMetersPerPack"
> & {
  attributes: {
    attributeId: Attribute["id"];
    attributeValueId: AttributeValue["id"];
    attributeName: Attribute["name"];
    valueName: AttributeValue["name"];
  }[];
};
export type ProductFormData = Partial<Product> & {
  storeLocationIds?: StoreLocationId[];
  attributeValueIds?: AttributeValue["id"][];
  variations?: ProductFormVariation[];
};

export type ProductVariationInput = {
  id: number | null;
  price: number;
  discountedPrice: number | null;
  squareMetersPerPack: number | null;
  attributes: {
    attributeId: number;
    attributeValueId: number;
  }[];
};

type ProductRelations = {
  storeLocationIds: StoreLocationId[];
  productAttributeValues: AttributeSelection[];
  variations: ProductVariationInput[];
};

export type ProductWithRelations = Product & ProductRelations;

export type CreateProductInput = NewProduct & ProductRelations;

export type UpdateProductInput = Partial<Product> & {
  id: Product["id"];
} & ProductRelations;

export type DeleteProductInput = {
  id: Product["id"];
};
