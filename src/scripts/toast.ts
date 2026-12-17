let toastContainer: HTMLElement;

export function generateToast(
  message: string,
  mode: "success" | "warning",
): void {
  const toast = document.createElement("p");

  toast.classList.add("toast", mode);
  toast.innerText = message;

  toastContainer.insertAdjacentElement("beforeend", toast);

  toast.addEventListener("animationend", () => {
    toast.remove();
  });
}

(function initToast() {
  const container = document.createElement("div");
  container.classList.add("toast-container");

  document.body.insertAdjacentElement("afterbegin", container);

  toastContainer = document.querySelector(".toast-container") as HTMLElement;
})();
