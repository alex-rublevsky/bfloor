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

const initialVariations = JSON.parse(productForm.dataset.variations ?? "[]");

if (initialVariations) {
  for (const variation of initialVariations) {
    createVariation(variation);
  }
}

function createVariation(variation?: any) {
  const newVariation = variationTemplate.content.cloneNode(true) as HTMLElement;
  const priceField = newVariation.querySelector<HTMLInputElement>(
    `input[name="variation-price"]`,
  );
  const discountPriceField = newVariation.querySelector<HTMLInputElement>(
    `input[name="variation-discountedPrice"]`,
  );
  const squareMetersPerPackField = newVariation.querySelector<HTMLInputElement>(
    `input[name="variation-squareMetersPerPack"]`,
  );

  if (!priceField || !discountPriceField || !squareMetersPerPackField) {
    throw new Error("Не были найдены поля вариаций");
  }

  priceField.value = variation.price;
  discountPriceField.value = variation.discountedPrice;
  squareMetersPerPackField.value = variation.squareMetersPerPack;

  variationsBlock.append(newVariation);
}

addVariationButton.onclick = () => {
  createVariation();
};

variationsBlock.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  const deleteButton = target.closest<HTMLButtonElement>(
    '[data-action="delete-variation"]',
  );

  if (!deleteButton) return;

  deleteButton.closest(".variation")?.remove();
});

function getSelectedVariationAttributes() {
  const variationAttributesListBox = document.getElementById(
    "variationAttributesListBox",
  ) as HTMLSelectElement;
  return Array.from(variationAttributesListBox.selectedOptions).map(
    (option) => option.value,
  );
}
