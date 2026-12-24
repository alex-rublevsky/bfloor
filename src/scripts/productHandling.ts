import { generateSlug } from "@/lib/slugGeneration";
import { actions } from "astro:actions";
import { navigate } from "astro:transitions/client";

export const productForm = document.querySelector<HTMLFormElement>(
  "#product-form",
) as HTMLFormElement;

const submitButton =
  productForm.querySelector<HTMLButtonElement>("#submit-button");

const mode = productForm.dataset.mode;
let mediaBlocked = false;

const categorySelect = productForm.elements.namedItem(
  "categoryId",
) as HTMLSelectElement;

const categoryPolicies = JSON.parse(
  productForm.dataset.categoryPolicies ?? "{}",
) as Record<string, number[]>;
const hideAttributeDialog = document.querySelector<HTMLDialogElement>(
  "#hide-attribute-dialog",
);
const hideAttributeForm = document.querySelector<HTMLFormElement>(
  "#hide-attribute-form",
);
const hideAttributeMessage = document.querySelector<HTMLElement>(
  "#hide-attribute-message",
);
const confirmHideAttributeButton = document.querySelector<HTMLButtonElement>(
  "#confirm-hide-attribute",
);
const hideAttributeErrorBlock =
  hideAttributeDialog?.querySelector<HTMLElement>(".errorBlock");
const hideAttributeErrorMessage =
  hideAttributeErrorBlock?.querySelector<HTMLElement>("#error-message");
const createValueDialog = document.querySelector<HTMLDialogElement>(
  "#create-attribute-value-dialog",
);
const createValueForm = document.querySelector<HTMLFormElement>(
  "#create-attribute-value-form",
);
const createValueTitle = document.querySelector<HTMLElement>(
  "#create-attribute-value-title",
);
const confirmCreateValueButton = document.querySelector<HTMLButtonElement>(
  "#confirm-create-attribute-value",
);
const createValueErrorBlock =
  createValueDialog?.querySelector<HTMLElement>(".errorBlock");
const createValueErrorMessage =
  createValueErrorBlock?.querySelector<HTMLElement>("#error-message");

function showCreateValueError(message: string) {
  if (!createValueErrorBlock || !createValueErrorMessage) return;
  createValueErrorMessage.textContent = message;
  createValueErrorBlock.hidden = false;
}

function clearCreateValueError() {
  if (!createValueErrorBlock || !createValueErrorMessage) return;
  createValueErrorMessage.textContent = "";
  createValueErrorBlock.hidden = true;
}

function showHideAttributeError(message: string) {
  if (!hideAttributeErrorBlock || !hideAttributeErrorMessage) return;
  hideAttributeErrorMessage.textContent = message;
  hideAttributeErrorBlock.hidden = false;
}

function clearHideAttributeError() {
  if (!hideAttributeErrorBlock || !hideAttributeErrorMessage) return;
  hideAttributeErrorMessage.textContent = "";
  hideAttributeErrorBlock.hidden = true;
}

productForm.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;
  const addValueButton = event.target.closest<HTMLButtonElement>(
    ".add-attribute-value-button",
  );
  if (
    addValueButton &&
    createValueDialog &&
    createValueForm &&
    createValueTitle
  ) {
    clearCreateValueError();
    createValueForm.reset();
    (
      createValueForm.elements.namedItem("attributeId") as HTMLInputElement
    ).value = addValueButton.dataset.attributeId ?? "";
    createValueTitle.textContent = `Добавить значение для «${addValueButton.dataset.attributeName ?? ""}»`;
    createValueDialog.showModal();
    (createValueForm.elements.namedItem("name") as HTMLInputElement).focus();
    return;
  }

  const hideButton = event.target.closest<HTMLButtonElement>(
    ".hide-attribute-button",
  );
  if (
    !hideButton ||
    !hideAttributeDialog ||
    !hideAttributeForm ||
    !hideAttributeMessage
  ) {
    return;
  }

  clearHideAttributeError();
  const categoryId = categorySelect.value;
  const categoryName = categorySelect.selectedOptions[0]?.textContent?.trim();
  const idInput = hideAttributeForm.elements.namedItem(
    "id",
  ) as HTMLInputElement;
  const attributeIdInput = hideAttributeForm.elements.namedItem(
    "attributeId",
  ) as HTMLInputElement;
  idInput.value = categoryId;
  attributeIdInput.value = hideButton.dataset.attributeId ?? "";

  const attributeName = hideButton.dataset.attributeName ?? "";
  hideAttributeMessage.textContent =
    categoryId && categoryName
      ? `Скрыть атрибут «${attributeName}» для категории «${categoryName}»?`
      : "Сначала выберите категорию товара.";
  if (confirmHideAttributeButton) {
    confirmHideAttributeButton.disabled = !categoryId;
  }
  hideAttributeDialog.showModal();
});

const createValueNameInput = createValueForm?.elements.namedItem(
  "name",
) as HTMLInputElement | null;
const createValueSlugInput = createValueForm?.elements.namedItem(
  "slug",
) as HTMLInputElement | null;
createValueNameInput?.addEventListener("input", () => {
  if (createValueSlugInput) {
    createValueSlugInput.value = generateSlug(createValueNameInput.value);
  }
});

createValueForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (
    createValueForm.hasAttribute("data-busy") ||
    !confirmCreateValueButton ||
    !createValueNameInput ||
    !createValueSlugInput
  )
    return;

  clearCreateValueError();
  createValueForm.setAttribute("data-busy", "");
  confirmCreateValueButton.disabled = true;
  confirmCreateValueButton.setAttribute("aria-busy", "true");
  try {
    const result = await actions.attributeValue.createAttributeValue(
      new FormData(createValueForm),
    );
    if (result.error) {
      showCreateValueError(result.error.message);
      return;
    }

    window.location.reload();
  } catch (error) {
    console.error(error);
    showCreateValueError("Произошла ошибка. Попробуйте ещё раз.");
  } finally {
    createValueForm.removeAttribute("data-busy");
    confirmCreateValueButton.disabled = false;
    confirmCreateValueButton.removeAttribute("aria-busy");
  }
});

hideAttributeForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (
    hideAttributeForm.hasAttribute("data-busy") ||
    !confirmHideAttributeButton
  ) {
    return;
  }

  clearHideAttributeError();
  hideAttributeForm.setAttribute("data-busy", "");
  confirmHideAttributeButton.disabled = true;
  confirmHideAttributeButton.setAttribute("aria-busy", "true");

  try {
    const result = await actions.category.hideAttribute(
      new FormData(hideAttributeForm),
    );
    if (result.error) {
      showHideAttributeError(result.error.message);
      return;
    }

    window.location.reload();
  } catch (error) {
    console.error(error);
    showHideAttributeError("Произошла ошибка. Попробуйте ещё раз.");
  } finally {
    hideAttributeForm.removeAttribute("data-busy");
    const categoryIdInput = hideAttributeForm.elements.namedItem(
      "id",
    ) as HTMLInputElement;
    confirmHideAttributeButton.disabled = !categoryIdInput.value;
    confirmHideAttributeButton.removeAttribute("aria-busy");
  }
});

const attributeSelects = productForm.querySelectorAll<HTMLSelectElement>(
  "select[data-attribute-id]",
);
const variationAttributeList = productForm.querySelector<HTMLSelectElement>(
  "#variationAttributesListBox",
);

const generalPriceInput = productForm.querySelector<HTMLInputElement>(
  'input[name="price"]',
);

const generalDiscountedPriceInput = productForm.querySelector<HTMLInputElement>(
  'input[name="discountedPrice"]',
);

const brandSelect = productForm.elements.namedItem(
  "brandId",
) as HTMLSelectElement;

const collectionSelect = productForm.elements.namedItem(
  "collectionId",
) as HTMLSelectElement;

type CollectionOption = {
  value: string;
  label: string;
};

const collectionsByBrand = JSON.parse(
  productForm.dataset.collectionsByBrand ?? "{}",
) as Record<string, CollectionOption[]>;

function syncCollectionOptions() {
  const brandId = brandSelect.value;
  const currentCollectionId = collectionSelect.value;
  const collections = brandId ? (collectionsByBrand[brandId] ?? []) : [];

  for (const option of Array.from(collectionSelect.options)) {
    option.remove();
  }

  collectionSelect.append(
    new Option(brandId ? "Выбрать" : "Выберите производителя", ""),
  );

  for (const collection of collections) {
    collectionSelect.append(new Option(collection.label, collection.value));
  }

  collectionSelect.disabled = !brandId;

  const collectionStillBelongsToBrand = collections.some(
    (collection) => collection.value === currentCollectionId,
  );

  collectionSelect.value = collectionStillBelongsToBrand
    ? currentCollectionId
    : "";
}

function syncAttributeState() {
  const categoryId = categorySelect.value;
  const hiddenIds = new Set(categoryPolicies[categoryId] ?? []);

  const selectedVariationAttributeIds = new Set(
    Array.from(variationAttributeList?.selectedOptions ?? [], (option) =>
      Number(option.value),
    ),
  );

  // Category policies apply to both general attributes and the variation
  // attribute picker. Hidden options are retained in the DOM so a category
  // change can make them available again.
  for (const option of Array.from(variationAttributeList?.options ?? [])) {
    const hiddenByCategory = hiddenIds.has(Number(option.value));
    option.hidden = hiddenByCategory;
    if (hiddenByCategory) option.selected = false;
  }

  for (const select of attributeSelects) {
    const attributeId = Number(select.dataset.attributeId);
    const hiddenByCategory = hiddenIds.has(attributeId);
    const controlledByVariation =
      selectedVariationAttributeIds.has(attributeId);
    const control = select.closest<HTMLElement>(".attribute-control");

    if (controlledByVariation) {
      for (const option of Array.from(select.options)) {
        option.selected = false;
      }
    }

    select.dataset.hiddenByCategory = String(hiddenByCategory);
    select.disabled = hiddenByCategory || controlledByVariation;
    control?.toggleAttribute("hidden", hiddenByCategory);
  }
}

function syncGeneralPriceState() {
  const hasVariations =
    productForm.querySelector("#variationList .variation") !== null;

  for (const input of [generalPriceInput, generalDiscountedPriceInput]) {
    //TODO: this should perhaps give error, since price and discount fields can't be missing...?
    if (!input) continue;

    input.disabled = hasVariations;
    input.required = !hasVariations && input === generalPriceInput;

    if (hasVariations) {
      input.value = "";
    }
  }
}

function syncVariationDependentFields() {
  syncAttributeState();
  syncGeneralPriceState();
}

productForm.addEventListener("product-form-variations-changed", () => {
  syncVariationDependentFields();
});

syncVariationDependentFields();

function getFormState() {
  //TODO: This has several edge cases:
  // - checkbox order matters;
  // - missing unchecked values differ from explicit false values;
  // - empty select values may differ from null;
  // - whitespace differences count as changes even if the server trims them;
  // - generated slug changes are treated as changes;
  // - future file fields are represented only by filename, not file contents;
  // - field order changes can produce false differences.
  // Recommended solution:
  // - Normalize fields into a typed form-state object.
  // - Normalize numeric empty values to null.
  // - Represent checkboxes explicitly as booleans or sorted arrays.
  // - Compare semantic values rather than raw FormData.
  //
  // TODO: TEST FOR:
  // active checked;
  // active unchecked;
  // empty SKU;
  // empty discounted price;
  // empty square meters;
  // empty country;
  // no collection;
  // no brand.
  return JSON.stringify(
    [...new FormData(productForm).entries()].map(([key, value]) => [
      key,
      value instanceof File ? value.name : value,
    ]),
  );
}

let initialFormState: string | undefined;

function updateSubmitButton() {
  if (!submitButton) return;

  if (initialFormState === undefined) {
    submitButton.disabled = true;
    return;
  }

  const unchanged = getFormState() === initialFormState;
  const variationValidity = getVariationValidity();
  // const canSubmit = !unchanged && !mediaBlocked;
  const canSubmit = !unchanged && !mediaBlocked && variationValidity.valid;

  submitButton.disabled = !canSubmit;
  // TODO: what is this submitButton.title?
  submitButton.title = mediaBlocked
    ? "Дождитесь завершения загрузки или удалите фото с ошибкой"
    : variationValidity.message;

  const submitText = submitButton.querySelector(".submit-text");
  if (submitText) {
    submitText.textContent = mediaBlocked
      ? "Обновляем фото..."
      : variationValidity.valid
        ? mode === "edit"
          ? unchanged && !mediaBlocked
            ? "Нет изменений"
            : "Сохранить"
          : "Добавить"
        : variationValidity.message;
  }
}

productForm.addEventListener("product-form-ready", () => {
  initialFormState = getFormState();
  updateSubmitButton();
});

// Auto-generate slug from name
const nameInput = productForm.querySelector<HTMLInputElement>('[name="name"]');
const slugInput = productForm.querySelector<HTMLInputElement>('[name="slug"]');

function updateSlug() {
  if (!nameInput || !slugInput) return;
  slugInput.value = generateSlug(nameInput.value);
}

nameInput?.addEventListener("input", updateSlug);

import { PRODUCT_FORM_DRAFT_PREFIX } from "@/lib/formDrafts";
const formStorageKey = `${PRODUCT_FORM_DRAFT_PREFIX}${location.pathname}`;
let draftPersistenceWarningShown = false;

function trySaveDraft(key: string, state: Record<string, string[]>) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(state));
    return true;
  } catch (error) {
    if (!draftPersistenceWarningShown) {
      console.warn("Product form draft persistence is unavailable", error);
      draftPersistenceWarningShown = true;
    }
  }
}
function saveDraft() {
  const state: Record<string, string[]> = {};
  for (const [name, value] of new FormData(productForm)) {
    // Files cannot be restored from sessionStorage.
    if (typeof value !== "string") continue;

    state[name] ??= [];
    state[name].push(value);
  }

  for (const select of productForm.querySelectorAll<HTMLSelectElement>(
    "select[data-attribute-id]:disabled",
  )) {
    if (!select.name) continue;

    for (const option of Array.from(select.selectedOptions)) {
      (state[select.name] ??= []).push(option.value);
    }
  }

  trySaveDraft(formStorageKey, state);
}

let saveTimer: number | undefined;
function scheduleDraftSave() {
  window.clearTimeout(saveTimer);

  saveTimer = window.setTimeout(() => {
    saveDraft();
  }, 400);
}
function flushDraftSave() {
  window.clearTimeout(saveTimer);
  saveTimer = undefined;
  saveDraft();
}
function readDraft(key: string): Record<string, string[]> | null {
  let rawState: string | null;

  try {
    rawState = window.sessionStorage.getItem(key);
  } catch (error) {
    console.warn("Unable to read product form draft", error);
    return null;
  }

  if (!rawState) return null;

  try {
    const parsed: unknown = JSON.parse(rawState);

    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return null;
    }

    const state: Record<string, string[]> = {};

    for (const [key, value] of Object.entries(parsed)) {
      if (
        !Array.isArray(value) ||
        !value.every((item) => typeof item === "string")
      ) {
        return null;
      }

      state[key] = value;
    }

    return state;
  } catch (error) {
    console.warn("Unable to parse product form draft", error);
    return null;
  }
}
function restoreDraft() {
  const state = readDraft(formStorageKey);

  if (!state) return;

  for (const element of Array.from(productForm.elements)) {
    if (!(
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement ||
      element instanceof HTMLSelectElement
    )) {
      continue;
    }

    if (!element.name) continue;

    const values = state[element.name] ?? [];

    if (
      element instanceof HTMLInputElement &&
      (element.type === "checkbox" || element.type === "radio")
    ) {
      element.checked = values.includes(element.value);
    } else if (element instanceof HTMLSelectElement && element.multiple) {
      for (const option of Array.from(element.options)) {
        option.selected = values.includes(option.value);
      }
    } else if (
      element instanceof HTMLInputElement &&
      ["submit", "button", "reset", "file"].includes(element.type)
    ) {
      continue;
    } else {
      element.value = values[0] ?? "";
    }
  }

  syncCollectionOptions();
  syncAttributeState();

  productForm.dispatchEvent(new Event("product-form-restore-images"));
  productForm.dispatchEvent(new Event("product-form-restore-variations"));
  productForm.dispatchEvent(new Event("product-form-restore-pdfs"));
  updateSubmitButton();
}

productForm.addEventListener("input", () => {
  updateSubmitButton();
  scheduleDraftSave();
});
productForm.addEventListener("change", (event) => {
  if (event.target === categorySelect) {
    syncAttributeState();
    productForm.dispatchEvent(
      new Event("product-form-category-attributes-changed"),
    );
  }
  if (event.target === brandSelect) {
    syncCollectionOptions();
  }
  updateSubmitButton();
  scheduleDraftSave();
});

productForm.addEventListener("media-state-change", (event) => {
  const { uploading } = (event as CustomEvent<{ uploading: boolean }>).detail;

  mediaBlocked = uploading;
  productForm.setAttribute("aria-busy", String(uploading));
  updateSubmitButton();
});

// TODO: perhaps make this to be the case only for errored actions? i.e. for e.g. a page refresh not to be affected by this
window.addEventListener("pageshow", restoreDraft);

//event listeners
productForm.addEventListener("submit", async (event) => {
  if (!submitButton || submitButton.disabled) {
    event.preventDefault();
    return;
  }
  flushDraftSave();
  submitButton.setAttribute("disabled", "");
  submitButton.setAttribute("aria-busy", "true");
});

//TODO: like in submit button this should get spinner
const deleteButton = document.querySelector<HTMLButtonElement>(
  "#delete-button",
) as HTMLButtonElement;
if (deleteButton) {
  deleteButton.addEventListener("click", async () => {
    const formData = new FormData(productForm) as FormData;
    const name = formData.get("name") as string;
    if (!confirm(`Удалить товар ${name}?`)) {
      return;
    }

    try {
      deleteButton.disabled = true;
      deleteButton.setAttribute("aria-busy", "true");
      const { error } = await actions.product.deleteProduct(formData);
      if (error) {
        confirm(`Не удалось удалить товар: ${error.message}`);
        throw new Error(`Не удалось удалить товар: ${error.message}`);
      } else {
        navigate(productForm.dataset.returnTo ?? "/dashboard/");
      }
    } catch (error) {
      console.log(error);
      deleteButton.disabled = false;
      deleteButton.setAttribute("aria-busy", "false");
    }
  });
}

function getVariationValidity() {
  const variations = Array.from(
    productForm.querySelectorAll<HTMLElement>("#variationList .variation"),
  );

  const somePriceIsUnset = Array.from(
    productForm.querySelectorAll<HTMLInputElement>(
      `input[name="variation-price"]`,
    ),
  ).some((input) => !input.value);

  if (somePriceIsUnset) {
    return { valid: false, message: "Дозаполните цены вариаций" };
  }

  if (!variationAttributeList || variations.length === 0) {
    return { valid: true, message: "" };
  }

  const selectedAttributeIds = Array.from(
    variationAttributeList.selectedOptions,
    (option) => option.value,
  );

  if (selectedAttributeIds.length === 0) {
    return {
      valid: false,
      message: "Для вариаций выберите хотя бы один отличительный атрибут",
    };
  }

  for (const [variationIndex, variation] of variations.entries()) {
    for (const attributeId of selectedAttributeIds) {
      const select = variation.querySelector<HTMLSelectElement>(
        `select[data-attribute-id="${CSS.escape(attributeId)}"]`,
      );

      // TODO: show variation number on the actual variation
      if (!select || !select.value) {
        return {
          valid: false,
          message: `Заполните все атрибуты вариации №${variationIndex + 1}`,
        };
      }
    }
  }

  return { valid: true, message: "" };
}
