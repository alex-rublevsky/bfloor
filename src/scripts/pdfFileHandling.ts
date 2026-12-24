import { BASE_PDF_URL } from "@/constants";

//dialog
const filePickerDialog = document.querySelector<HTMLDialogElement>(
  "#file-picker-dialog",
);
if (!filePickerDialog) throw new Error("File picker dialog was not found");

const dialogListWrapper = filePickerDialog.querySelector<HTMLElement>(
  "#list-of-pdf-files-wrapper",
);
if (!dialogListWrapper)
  throw new Error(
    "dialogPdfList wrapper of the file picker dialog was not found",
  );

const dialogPdfList =
  dialogListWrapper.querySelector<HTMLElement>("#list-of-pdf-files");
if (!dialogPdfList)
  throw new Error(
    "dialogPdfList of files of the file picker dialog was not found",
  );

const skeleton = dialogListWrapper.querySelector<HTMLElement>(
  ".pdfButtonsSkeleton",
);
const uploadStatus = filePickerDialog.querySelector<HTMLElement>(
  "#fileUploadingStatus",
);
const statusTimerCircle =
  uploadStatus?.querySelector<SVGCircleElement>(".circle");
const uploadingErrorButton = uploadStatus?.querySelector<HTMLButtonElement>(
  "#status-error-button",
);
const uploadingStatusText = uploadStatus?.querySelector<HTMLSpanElement>(
  "#uploadingStatusText",
);
const uploadButton =
  filePickerDialog.querySelector<HTMLButtonElement>("#upload-pdf");
const uploadInput =
  filePickerDialog.querySelector<HTMLInputElement>("#pdf-upload-input");
const dialogPdfCheckboxTemplate =
  dialogListWrapper.querySelector<HTMLTemplateElement>(
    "#pdf-checkbox-template",
  );
const errorBlock = dialogListWrapper.querySelector<HTMLElement>(".errorBlock");
const errorMessage = errorBlock?.querySelector<HTMLElement>("#error-message");

//section
const pdfSection = document.querySelector(
  "fieldset#filePicker",
) as HTMLFieldSetElement;
const pdfSectionList = pdfSection.querySelector(".fileList") as HTMLElement;
const selectedPdfFileTemplate =
  pdfSectionList.querySelector<HTMLTemplateElement>("#selectedPdfFile");

const selectedPdfFilesInput = pdfSection.querySelector<HTMLInputElement>(
  'input[name="files"]',
);

const emptyPdfMessage = pdfSection.querySelector<HTMLElement>(".emptyWrapper");

let filesPromise: Promise<string[]> | undefined;

uploadButton?.addEventListener("click", () => uploadInput?.click());

uploadInput?.addEventListener("change", async () => {
  const file = uploadInput.files?.[0];
  if (!file || !dialogPdfList) return;

  if (
    file.type !== "application/pdf" &&
    !file.name.toLowerCase().endsWith(".pdf")
  ) {
    //TODO: showing a toast would make no sense since it's shown under the modal.
    // generateToast("Выберите PDF-файл", "warning");
    uploadInput.value = "";
    return;
  }

  setUploadStatus("loading");
  try {
    const response = await fetch("/api/files/initiate-put/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "pdf",
        fileName: file.name,
        contentType: "application/pdf",
        expectedSize: file.size,
      }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(result.error ?? `Ошибка запроса: ${response.status}`);
    }

    const uploadResponse = await fetch(result.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": "application/pdf" },
      body: file,
    });
    if (!uploadResponse.ok)
      throw new Error(`Ошибка загрузки файла (${uploadResponse.status})`);

    filesPromise = undefined;
    setUploadStatus("success");
    await loadFiles();
  } catch (error) {
    setUploadStatus(
      "warning",
      error instanceof Error
        ? `Ошибка: ${error.message}`
        : "Ошибка загрузки файла",
    );
  } finally {
    // setUploading(false);
    uploadInput.value = "";
  }
});

document
  .querySelector<HTMLButtonElement>('[data-action="filePicker"]')
  ?.addEventListener("click", () => {
    if (!filePickerDialog) return;
    filePickerDialog.showModal();
    void loadFiles();
  });

dialogPdfList.addEventListener("change", (event) => {
  const checkbox = event.target;

  if (
    !(checkbox instanceof HTMLInputElement) ||
    checkbox.type !== "checkbox" ||
    filePickerDialog.getAttribute("aria-busy") === "true"
  ) {
    return;
  }

  if (checkbox.checked) {
    addSelectedPdf(checkbox.value);
  } else {
    removeSelectedPdf(checkbox.value);
  }
  syncSelectedPdfFiles();
  //for draft restoration
  selectedPdfFilesInput?.dispatchEvent(new Event("input", { bubbles: true }));
});

dialogPdfList.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return;

  const deleteButton = target.closest<HTMLButtonElement>(
    "button[data-delete-pdf]",
  );
  if (!deleteButton) return;

  // event.preventDefault();

  if (filePickerDialog.getAttribute("aria-busy") === "true") return;

  const pdfName = deleteButton
    .closest(".checkbox-wrapper")
    ?.querySelector<HTMLSpanElement>(".pdf-name")?.innerText;
  if (!pdfName) return;

  // TODO:
  // - ask for confirmation
  // - check whether any products have this file selected
  // - if none do, run do api request to delete the file

  console.log(pdfName);
});

pdfSection
  .closest("form")
  ?.addEventListener("product-form-restore-pdfs", restoreSelectedPdfs);

function addSelectedPdf(pdfName: string) {
  if (!selectedPdfFileTemplate)
    throw new Error("Selected Pdf file template was not found");

  const fragment = selectedPdfFileTemplate.content.cloneNode(
    true,
  ) as DocumentFragment;

  const item = fragment.querySelector(".selectedPdfFile") as HTMLElement;
  const link = item.querySelector<HTMLLinkElement>("a")!;

  item.dataset.fileKey = pdfName;
  item.querySelector("span")!.innerText = pdfName.replace(/\.pdf$/i, "");
  link.href = BASE_PDF_URL + encodeURIComponent(pdfName);
  link.ariaLabel = `Посмотреть файл ${pdfName.replace(/\.pdf$/i, "")}`;

  pdfSectionList.append(item);
  // syncSelectedPdfFiles();
}

function removeSelectedPdf(pdfName: string) {
  const item = Array.from(
    pdfSectionList.querySelectorAll<HTMLElement>(".selectedPdfFile"),
  ).find((element) => element.dataset.fileKey === pdfName);

  item?.remove();
  // syncSelectedPdfFiles();
}

function syncSelectedPdfFiles() {
  if (!selectedPdfFilesInput) return;

  const files = Array.from(
    pdfSectionList.querySelectorAll<HTMLElement>(".selectedPdfFile"),
    (item) => item.dataset.fileKey!,
  );

  selectedPdfFilesInput.value = JSON.stringify(files);

  updateEmptyPdfMessage();
}

function restoreSelectedPdfs() {
  if (!selectedPdfFilesInput) return;

  let files: unknown;

  try {
    files = JSON.parse(selectedPdfFilesInput.value || "[]");
  } catch {
    return;
  }

  if (
    !Array.isArray(files) ||
    !files.every((file): file is string => typeof file === "string")
  ) {
    return;
  }

  pdfSectionList
    .querySelectorAll(".selectedPdfFile")
    .forEach((item) => item.remove());

  for (const file of files) {
    addSelectedPdf(file);
  }

  updateEmptyPdfMessage();
}

function updateEmptyPdfMessage() {
  if (emptyPdfMessage) {
    emptyPdfMessage.hidden =
      pdfSectionList.querySelector(".selectedPdfFile") !== null;
  }
}

async function loadFiles() {
  // TODO: are all of these checks needed?
  if (
    !dialogPdfList ||
    !skeleton ||
    !dialogPdfCheckboxTemplate ||
    !errorBlock ||
    !errorMessage
  )
    throw new Error("Элементы окна загрузки файлов не найдены");
  try {
    filesPromise ??= fetch("/api/files/get-pdfs/")
      .then(async (response) => {
        if (!response.ok) throw new Error("Не удалось загрузить список файлов");
        const data: { files: string[] } = await response.json();
        return data.files;
      })
      .catch((error) => {
        filesPromise = undefined; // Allow retry after failure.
        throw error;
      });

    const files = await filesPromise;

    dialogPdfList.replaceChildren();
    errorBlock.hidden = true;
    errorMessage.textContent = "";

    if (!files.length) {
      errorBlock.hidden = false;
      errorMessage.textContent = "PDF-файлы не найдены.";
      return;
    }

    const initiallySelectedFiles = new Set(
      Array.from(
        document.querySelectorAll<HTMLElement>("#filePicker [data-file-key]"),
        (element) => element.dataset.fileKey,
      ).filter((key): key is string => key !== undefined),
    );

    for (const key of files) {
      // const url = `${BASE_PDF_URL}${encodeURIComponent(key)}`;
      const fragment = dialogPdfCheckboxTemplate.content.cloneNode(
        true,
      ) as DocumentFragment;

      const checkboxWrapper = fragment.querySelector(
        ".checkbox-wrapper",
      ) as HTMLElement;

      const checkbox = checkboxWrapper.querySelector(
        "input",
      ) as HTMLInputElement;
      const checkboxLabel = checkboxWrapper.querySelector(
        ".pdf-name",
      ) as HTMLSpanElement;

      checkbox.value = key;
      checkbox.checked = initiallySelectedFiles.has(key);
      checkboxLabel.innerText = key.replace(/\.pdf$/i, "");

      checkboxWrapper.setAttribute("aria-label", `Скопировать ссылку: ${key}`);

      dialogPdfList.append(checkboxWrapper);
    }
  } catch (error) {
    // TODO: test and style the error block in and all other scenarios
    errorBlock.hidden = false;
    errorMessage.textContent =
      error instanceof Error ? `Ошибка загрузки: ${error}` : "Ошибка загрузки";
  } finally {
    skeleton.hidden = true;
  }
}

function setUploadStatus(
  mode: "loading" | "success" | "warning",
  errorMessage?: string,
) {
  if (
    !filePickerDialog ||
    !dialogPdfList ||
    !uploadButton ||
    !uploadStatus ||
    !uploadingStatusText
  ) {
    throw new Error("Элементы компонента статуса не найдены");
  }

  filePickerDialog.style.pointerEvents = "none";

  if (mode === "loading") {
    filePickerDialog.setAttribute("aria-busy", "true");
    uploadButton.disabled = true;

    // TODO: perhaps make the parent disabled for it to be inherited by children? since the delete button should also be disabled
    for (const checkbox of dialogPdfList.querySelectorAll<HTMLInputElement>(
      `input[type="checkbox"]`,
    )) {
      checkbox.disabled = true;
    }
    uploadStatus.className = "loading";
    uploadStatus.hidden = false;

    uploadingStatusText.textContent = "Загружаем файл...";
  } else if (mode === "success") {
    uploadStatus.className = "success";
    uploadingStatusText.textContent = "Файл успешно загружен!";
    const timerAnimation = statusTimerCircle
      ?.getAnimations()
      .find(
        (animation) =>
          animation instanceof CSSAnimation &&
          animation.animationName === "circle-timer",
      );

    timerAnimation?.cancel();
    timerAnimation?.play();
    setTimeout(() => {
      removeStatus();
    }, 3000);
  } else if (mode === "warning") {
    if (!uploadingErrorButton) {
      throw new Error("Кнопка закрытия проблемного статуса не найдена");
    }
    // TODO: provoke a fake error to test and style this
    uploadStatus.className = "warning";
    uploadingStatusText.textContent = `Ошибка загрузки: ${errorMessage}`;

    uploadingErrorButton.onclick = () => {
      removeStatus();
    };
  }
}

function removeStatus() {
  if (!filePickerDialog || !dialogPdfList || !uploadButton || !uploadStatus) {
    throw new Error("Элементы компонента статуса не найдены");
  }

  filePickerDialog.style.pointerEvents = "auto";

  filePickerDialog.setAttribute("aria-busy", "false");
  uploadButton.disabled = false;

  // TODO: perhaps make the parent disabled for it to be inherited by children? since the delete button should also be disabled
  for (const checkbox of dialogPdfList.querySelectorAll<HTMLInputElement>(
    `input[type="checkbox"]`,
  )) {
    checkbox.disabled = false;
  }
  uploadStatus.hidden = true;

  uploadStatus.className = "";

  if (uploadingErrorButton) uploadingErrorButton.onclick = null;
}
