import { BASE_PDF_URL } from "@/constants";
import { generateToast } from "./toast";

const dialog = document.querySelector<HTMLDialogElement>("#file-picker-dialog");
const listWrapper = dialog?.querySelector<HTMLElement>(
  "#list-of-pdf-files-wrapper",
);
const list = listWrapper?.querySelector<HTMLElement>("#list-of-pdf-files");
const skeleton = listWrapper?.querySelector<HTMLElement>(".pdfButtonsSkeleton");
const uploadStatus = listWrapper?.querySelector<HTMLElement>(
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
const uploadButton = dialog?.querySelector<HTMLButtonElement>("#upload-pdf");
const uploadInput =
  dialog?.querySelector<HTMLInputElement>("#pdf-upload-input");
const pdfButtonTemplate = listWrapper?.querySelector<HTMLTemplateElement>(
  "#pdf-button-template",
);
const errorBlock = listWrapper?.querySelector<HTMLElement>(".errorBlock");
const errorMessage = errorBlock?.querySelector<HTMLElement>("#error-message");

let filesPromise: Promise<string[]> | undefined;

uploadButton?.addEventListener("click", () => uploadInput?.click());

uploadInput?.addEventListener("change", async () => {
  const file = uploadInput.files?.[0];
  if (!file || !list) return;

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
  .querySelectorAll<HTMLButtonElement>('[data-action="filePicker"]')
  .forEach((button) => {
    button.addEventListener("click", () => {
      if (!dialog) return;
      dialog.showModal();
      void loadFiles();
    });
  });

async function loadFiles() {
  // TODO: are all of these checks needed?
  if (!list || !skeleton || !pdfButtonTemplate || !errorBlock || !errorMessage)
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

    list.replaceChildren();
    errorBlock.hidden = true;
    errorMessage.textContent = "";

    if (!files.length) {
      errorBlock.hidden = false;
      errorMessage.textContent = "PDF-файлы не найдены.";
      return;
    }

    for (const key of files) {
      const url = `${BASE_PDF_URL}${encodeURIComponent(key)}`;
      const fragment = pdfButtonTemplate.content.cloneNode(
        true,
      ) as DocumentFragment;
      const button = fragment.querySelector("button") as HTMLButtonElement;
      const buttonText = button.querySelector(
        "[data-pdf-name]",
      ) as HTMLSpanElement;

      buttonText.textContent = key.split("/").at(-1) ?? key;

      button.setAttribute("aria-label", `Скопировать ссылку: ${key}`);

      button.addEventListener("click", async () => {
        await navigator.clipboard.writeText(url);
        generateToast("Ссылка файла скопирована ✅", "success");
        dialog?.close();
      });

      list.append(button);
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
    !dialog ||
    !list ||
    !uploadButton ||
    !uploadStatus ||
    !uploadingStatusText
  ) {
    throw new Error("Элементы компонента статуса не найдены");
  }

  if (mode === "loading") {
    dialog.setAttribute("aria-busy", "true");
    uploadButton.disabled = true;

    for (const button of list.querySelectorAll<HTMLButtonElement>("button")) {
      button.disabled = true;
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
  if (!dialog || !list || !uploadButton || !uploadStatus) {
    throw new Error("Элементы компонента статуса не найдены");
  }

  dialog.setAttribute("aria-busy", "false");
  uploadButton.disabled = false;

  for (const button of list.querySelectorAll<HTMLButtonElement>("button")) {
    button.disabled = false;
  }
  uploadStatus.hidden = true;

  uploadStatus.className = "";

  if (uploadingErrorButton) uploadingErrorButton.onclick = null;
}
