import type { ProductFormVariation } from "@/db/dashboard/products/types";
type AttributeDefinition = {
  id: number;
  name: string;
  attributeValues: {
    id: number;
    name: string;
  }[];
};

import { productForm } from "./productHandling";
const listOfVariations =
  productForm.querySelector<HTMLElement>("#variationList")!;
const addVariationButton = productForm.querySelector(
  "#addVariationButton",
) as HTMLButtonElement;
const variationTemplate = productForm.querySelector(
  "#variationEntry",
) as HTMLTemplateElement;
const attributeTemplate = productForm.querySelector(
  "#variation-attribute-template",
) as HTMLTemplateElement;
const attributeList = productForm.querySelector<HTMLSelectElement>(
  "#variationAttributesListBox",
)!;
const attributeDefinitions = JSON.parse(
  productForm.dataset.variationAttributes ?? "[]",
) as AttributeDefinition[];
const allVariations =
  listOfVariations.querySelectorAll<HTMLElement>(".variation");

const definitionById = new Map(
  attributeDefinitions.map((definition) => [definition.id, definition]),
);

const initialVariations = JSON.parse(
  productForm.dataset.variations ?? "[]",
) as ProductFormVariation[];

const initiallySelectedAttributeIds = new Set(
  initialVariations.flatMap((variation: any) =>
    variation.attributes.map((attribute: any) => attribute.attributeId),
  ),
);

for (const option of Array.from(attributeList.options)) {
  option.selected = initiallySelectedAttributeIds.has(Number(option.value));
}

for (const [index, variation] of initialVariations.entries()) {
  addVariation(variation, index);
}

function addVariation(variation?: any, index?: number) {
  const newVariation = variationTemplate.content.cloneNode(
    true,
  ) as DocumentFragment;
  const idField = newVariation.querySelector<HTMLInputElement>(
    `input[name="variation-price"]`,
  );
  const priceField = newVariation.querySelector<HTMLInputElement>(
    `input[name="variation-price"]`,
  );
  const discountPriceField = newVariation.querySelector<HTMLInputElement>(
    `input[name="variation-discountedPrice"]`,
  );
  const squareMetersPerPackField = newVariation.querySelector<HTMLInputElement>(
    `input[name="variation-squareMetersPerPack"]`,
  );

  if (
    !idField ||
    !priceField ||
    !discountPriceField ||
    !squareMetersPerPackField
  ) {
    throw new Error("Не были найдены поля вариаций");
  }
  index ??= allVariations.length;

  if (variation) {
    idField.value = variation.id;
    priceField.value = variation.price;
    discountPriceField.value = variation.discountedPrice;
    squareMetersPerPackField.value = variation.squareMetersPerPack;
    populateVariationAttributes(variation.attributes, newVariation, index);
    // newVariation.append(String(index));
  }

  listOfVariations.append(newVariation);
}

function populateVariationAttributes(
  variationAttibutes: any,
  variation: any,
  variationIndex: number,
) {
  const attributesElement = variation.querySelector(
    "#variation-attributes",
  ) as HTMLElement;
  // const oldValues = getAttributeValues(variation);
  attributesElement.replaceChildren();

  variationAttibutes.forEach((attribute: any) => {
    const select = createAttributeControl(
      variationIndex,
      attribute.attributeId,
      attribute.attributeValueId,
    );
    if (select) attributesElement.append(select);
  });
}

function createAttributeControl(
  variationIndex: number,
  attributeId: number,
  attributeValueId = "",
): DocumentFragment | null {
  const definition = definitionById.get(attributeId);
  if (!definition) return null;

  const fragment = attributeTemplate.content.cloneNode(
    true,
  ) as DocumentFragment;

  const select = fragment.querySelector("select") as HTMLSelectElement;
  const label = fragment.querySelector("label") as HTMLLabelElement;

  if (!label || !select) return null;

  const selectId = `variation-${variationIndex}-attribute-${attributeId}`;

  label.textContent = definition.name;
  label.htmlFor = selectId;

  select.id = selectId;
  //  select.name =

  for (const value of definition.attributeValues) {
    select.add(new Option(value.name, String(value.id)));
  }

  select.value = attributeValueId;

  return fragment;
}

function getSelectedAttributeIds(): number[] {
  return Array.from(attributeList.selectedOptions, (option) =>
    Number(option.value),
  );
}

function renderAttributesForAllVariations() {}

addVariationButton.onclick = () => {
  addVariation();
};

listOfVariations.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  const deleteButton = target.closest<HTMLButtonElement>("#delete-variation");

  if (!deleteButton) return;

  deleteButton.closest(".variation")?.remove();
});

attributeList.addEventListener("change", renderAttributesForAllVariations);
