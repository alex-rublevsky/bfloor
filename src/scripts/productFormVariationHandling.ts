// import type { ProductFormVariation } from "@/db/dashboard/products/types";
import { productForm } from "./productHandling";
const variationsBlock = productForm.querySelector(
  "#variationsBlock",
) as HTMLElement;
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

const initialVariations = JSON.parse(productForm.dataset.variations ?? "[]");

const initiallySelectedAttributeIds = new Set(
  initialVariations.flatMap((variation: any) =>
    variation.attributes.map((attribute: any) => attribute.attributeId),
  ),
);

for (const option of Array.from(attributeList.options)) {
  option.selected = initiallySelectedAttributeIds.has(Number(option.value));
}

if (initialVariations) {
  for (const variation of initialVariations) {
    createVariation(variation);
  }
}

function createVariation(variation?: any) {
  const newVariation = variationTemplate.content.cloneNode(true) as HTMLElement;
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

  if (variation) {
    idField.value = variation.id;
    priceField.value = variation.price;
    discountPriceField.value = variation.discountedPrice;
    squareMetersPerPackField.value = variation.squareMetersPerPack;
    populateVariationAttributes(variation.attributes, newVariation);
  }

  variationsBlock.append(newVariation);
}

function populateVariationAttributes(variationAttibutes: any, variation: any) {
  const attributesElement = variation.querySelector("#variation-attributes");
  variationAttibutes.forEach((attribute: any) => {
    attributesElement.append(String(attribute.attributeName));
    attributesElement.append(String(attribute.valueName));
  });
}

addVariationButton.onclick = () => {
  createVariation();
};

variationsBlock.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  const deleteButton = target.closest<HTMLButtonElement>("#delete-variation");

  if (!deleteButton) return;

  deleteButton.closest(".variation")?.remove();
});

// function getAllActiveVariationAttributes() {
//   const variationAttributesListBox = document.getElementById(
//     "variationAttributesListBox",
//   ) as HTMLSelectElement;
//   return Array.from(variationAttributesListBox.selectedOptions).map(
//     (option) => option.value,
//   );
// }
