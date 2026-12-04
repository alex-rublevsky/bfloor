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
const variationsField = productForm.querySelector<HTMLInputElement>(
  'input[name="variations"]',
);
const variationAttributeIdsField = productForm.querySelector<HTMLInputElement>(
  'input[name="variationAttributeIds"]',
);
const attributeDefinitions = JSON.parse(
  productForm.dataset.variationAttributes ?? "[]",
) as AttributeDefinition[];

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
  option.selected =
    !option.hidden && initiallySelectedAttributeIds.has(Number(option.value));
}

for (const [index, variation] of initialVariations.entries()) {
  addVariation(variation, index);
}

if (
  getSelectedAttributeIds().length > 0 &&
  listOfVariations.querySelector(".variation") === null
) {
  addVariation();
}

syncVariationPayload();
notifyVariationStateChanged();
productForm.dispatchEvent(new Event("product-form-ready"));

function addVariation(variation?: any, index?: number) {
  const fragment = variationTemplate.content.cloneNode(
    true,
  ) as DocumentFragment;

  const idField = fragment.querySelector<HTMLInputElement>(
    `input[name="variation-id"]`,
  );
  const priceField = fragment.querySelector<HTMLInputElement>(
    `input[name="variation-price"]`,
  );
  const discountPriceField = fragment.querySelector<HTMLInputElement>(
    `input[name="variation-discountedPrice"]`,
  );
  const squareMetersPerPackField = fragment.querySelector<HTMLInputElement>(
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

  const variationIndex = index ?? listOfVariations.children.length;

  if (variation) {
    idField.value = variation.id;
    priceField.value = variation.price;
    discountPriceField.value = variation.discountedPrice;
    squareMetersPerPackField.value = variation.squareMetersPerPack;
    // newVariation.append(String(index));
  }

  renderAttributesForVariation(fragment, variation, variationIndex);
  listOfVariations.append(fragment);
}

function restoreVariationsFromPayload() {
  if (!variationsField || !variationAttributeIdsField) return;

  let parsedVariations: unknown;
  let parsedAttributeIds: unknown;

  try {
    parsedVariations = JSON.parse(variationsField.value || "[]");
    parsedAttributeIds = JSON.parse(variationAttributeIdsField.value || "[]");
  } catch {

    return;
  }

  if (
    !Array.isArray(parsedVariations) ||
    !Array.isArray(parsedAttributeIds) ||
    !parsedAttributeIds.every(
      (id) => Number.isInteger(Number(id)) && definitionById.has(Number(id)),
    )
  ) {
    return;
  }

  const restoredVariations = parsedVariations.filter(
    (variation): variation is Record<string, unknown> =>
      typeof variation === "object" &&
      variation !== null &&
      Array.isArray((variation as { attributes?: unknown }).attributes) &&
      (variation as { attributes: unknown[] }).attributes.every(
        (attribute) =>
          typeof attribute === "object" &&
          attribute !== null &&
          Number.isInteger(
            Number((attribute as { attributeId?: unknown }).attributeId),
          ) &&
          definitionById.has(
            Number((attribute as { attributeId?: unknown }).attributeId),
          ) &&
          (attribute as { attributeValueId?: unknown }).attributeValueId != null,
      ),
  );

  // Do not partially apply a corrupt draft by silently dropping a card.
  if (restoredVariations.length !== parsedVariations.length) return;

  // Restore the picker before constructing controls for each variation.
  const selectedIds = new Set(parsedAttributeIds.map(Number));
  for (const option of Array.from(attributeList.options)) {
    option.selected =
      !option.hidden && selectedIds.has(Number(option.value));
  }

  listOfVariations.replaceChildren();

  for (const [index, variation] of restoredVariations.entries()) {
    // Draft payloads intentionally contain only the fields needed to rebuild
    // the UI; display names are resolved from attributeDefinitions.
    addVariation(variation as unknown as ProductFormVariation, index);
  }

  syncVariationPayload();
  notifyVariationStateChanged();
}

productForm.addEventListener(
  "product-form-restore-variations",
  restoreVariationsFromPayload,
);

function renderAttributesForVariation(
  variationElement: ParentNode,
  variationData: ProductFormVariation | undefined,
  variationIndex: number,
) {
  const attributesElement = variationElement.querySelector(
    "#variation-attributes",
  ) as HTMLElement;

  // TODO: is this check needed, considering "as HTMLElement" above?
  //   if (!attributesElement) {
  //     throw new Error("Не найден контейнер атрибутов вариации");
  //   }

  const existingValueByAttributeId = new Map(
    (variationData?.attributes ?? []).map((attribute) => [
      attribute.attributeId,
      String(attribute.attributeValueId),
    ]),
  );

  const controls = getSelectedAttributeIds().map((attributeId) =>
    createAttributeControl(
      variationIndex,
      attributeId,
      existingValueByAttributeId.get(attributeId) ?? "",
    ),
  );

  // variationAttibutes.forEach((attribute: any) => {
  //   const select = createAttributeControl(
  //     variationIndex,
  //     attribute.attributeId,
  //     attribute.attributeValueId,
  //   );
  //   if (select) attributesElement.append(select);
  // });

  attributesElement.replaceChildren(...controls);
}

function createAttributeControl(
  variationIndex: number,
  attributeId: number,
  attributeValueId = "",
): HTMLElement {
  const definition = definitionById.get(attributeId);

  if (!definition) {
    throw new Error(`Не найден атрибут с ID ${attributeId}`);
  }

  const fragment = attributeTemplate.content.cloneNode(
    true,
  ) as DocumentFragment;

  const wrapper = fragment.querySelector<HTMLElement>("#variation-attribute");
  const select = fragment.querySelector<HTMLSelectElement>("select");
  const label = fragment.querySelector<HTMLLabelElement>("label");

  if (!wrapper || !label || !select) {
    throw new Error("Шаблон атрибута вариации неполный");
  }

  const selectId = `variation-${variationIndex}-attribute-${attributeId}`;

  // TODO: is this dataset attribute id needed? what's the use?
  wrapper.dataset.attributeId = String(attributeId);
  label.textContent = definition.name;
  label.htmlFor = selectId;

  select.id = selectId;
  select.name = `variation-${variationIndex}-attribute-${attributeId}`;
  select.required = true;
  // TODO: is this dataset attribute id needed? what's the use?
  select.dataset.attributeId = String(attributeId);

  for (const value of definition.attributeValues) {
    select.add(new Option(value.name, String(value.id)));
  }

  select.value = attributeValueId;

  return wrapper;
}

function getSelectedAttributeIds(): number[] {
  return Array.from(attributeList.selectedOptions, (option) =>
    Number(option.value),
  );
}

function clearSelectedAttributes() {
  for (const option of Array.from(attributeList.options)) {
    option.selected = false;
  }
}

function renderAttributesForAllVariations() {
  const selectedAttributeIds = getSelectedAttributeIds();

  for (const [variationIndex, variationElement] of Array.from(
    listOfVariations.children,
  ).entries()) {
    const currentValues = new Map(
      Array.from(
        variationElement.querySelectorAll<HTMLSelectElement>(
          "select[data-attribute-id]",
        ),
      ).map((select) => [Number(select.dataset.attributeId), select.value]),
    );

    //TODO: should this attributesElement come before setting currentValues to continue if there is no attributesElement in the first place?
    // moreover, if there is no attributesElement, it most must mean there is an issue, since there is no scenario where it would be missing... (i think..?)
    const attributesElement = variationElement.querySelector<HTMLElement>(
      "#variation-attributes",
    );

    if (!attributesElement) continue;

    const controls = selectedAttributeIds.map((attributeId) =>
      createAttributeControl(
        variationIndex,
        attributeId,
        currentValues.get(attributeId) ?? "",
      ),
    );

    attributesElement.replaceChildren(...controls);
  }
}

function syncVariationPayload() {
  if (!variationsField) {
    throw new Error("Не найдены скрытые поля вариаций");
  }

  const attributeIds = getSelectedAttributeIds();
  if (!variationAttributeIdsField) {
    throw new Error("Не найдено скрытое поле отличительных атрибутов");
  }
  variationAttributeIdsField.value = JSON.stringify(attributeIds);

  const variations = Array.from(
    listOfVariations.querySelectorAll<HTMLElement>(".variation"),
  ).map((variationElement) => {
    const id = variationElement.querySelector<HTMLInputElement>(
      'input[name="variation-id"]',
    )?.value;

    const price =
      variationElement.querySelector<HTMLInputElement>(
        'input[name="variation-price"]',
      )?.value ?? "";

    const discountedPrice =
      variationElement.querySelector<HTMLInputElement>(
        'input[name="variation-discountedPrice"]',
      )?.value ?? "";

    const squareMetersPerPack =
      variationElement.querySelector<HTMLInputElement>(
        'input[name="variation-squareMetersPerPack"]',
      )?.value ?? "";

    const attributes = attributeIds.map((attributeId) => {
      const select = variationElement.querySelector<HTMLSelectElement>(
        `select[data-attribute-id="${CSS.escape(String(attributeId))}"]`,
      );

      return {
        attributeId,
        attributeValueId: select?.value,
      };
    });

    return {
      id,
      price,
      discountedPrice,
      squareMetersPerPack,
      attributes,
    };
  });

  variationsField.value = JSON.stringify(variations);
  //this input event is registered by the submit button which updates its label
  variationsField.dispatchEvent(new Event("input", { bubbles: true }));
}

addVariationButton.onclick = () => {
  addVariation();
  syncVariationPayload();
  notifyVariationStateChanged();
};

listOfVariations.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  const deleteButton = target.closest<HTMLButtonElement>("#delete-variation");

  if (!deleteButton) return;

  deleteButton.closest(".variation")?.remove();

  if (listOfVariations.querySelector(".variation") === null) {
    clearSelectedAttributes();
    renderAttributesForAllVariations();
  }

  syncVariationPayload();
  notifyVariationStateChanged();
});

attributeList.addEventListener("change", () => {
  if (
    getSelectedAttributeIds().length > 0 &&
    listOfVariations.querySelector(".variation") === null
  ) {
    addVariation();
  }

  renderAttributesForAllVariations();
  syncVariationPayload();
  notifyVariationStateChanged();
});

productForm.addEventListener(
  "product-form-category-attributes-changed",
  () => {
    renderAttributesForAllVariations();
    syncVariationPayload();
    notifyVariationStateChanged();
  },
);

function notifyVariationStateChanged() {
  productForm.dispatchEvent(
    new Event("product-form-variations-changed", { bubbles: true }),
  );
}

listOfVariations.addEventListener("input", syncVariationPayload);
listOfVariations.addEventListener("change", syncVariationPayload);

productForm.addEventListener("submit", syncVariationPayload);
