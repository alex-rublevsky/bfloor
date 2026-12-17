import { BASE_IMAGE_URL } from "@/constants";
import { generateToast } from "./toast";

const dialog = document.querySelector<HTMLDialogElement>("#file-picker-dialog");
const list = dialog?.querySelector<HTMLElement>("#list-of-pdf-files");
const pdfButtonTemplate = list?.querySelector(
  "#pdf-button-template",
) as HTMLTemplateElement;

let filesPromise: Promise<string[]> | undefined;

async function loadFiles() {
  if (!list) return;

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

    if (!files.length) {
      list.textContent = "PDF-файлы не найдены.";
      return;
    }

    for (const key of files) {
      const url = `${BASE_IMAGE_URL}${key}`;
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
    console.error("Failed to load PDF files:", error);

    list.textContent =
      "Не удалось загрузить PDF-файлы. Закройте окно и попробуйте снова.";
  }
}

document
  .querySelector<HTMLButtonElement>('[data-action="filePicker"]')
  ?.addEventListener("click", () => {
    if (!dialog) return;
    dialog.showModal();
    void loadFiles();
  });
