/**
 * A picture that can't be had, such as one never seen before with no signal, shows the plain colour behind it and not the
 * browser's torn picture mark. One place for every picture on the page: each img is marked while it has none to show
 * (`img[data-lost]` in app/globals.css), and asked for again when the signal is back.
 */
export function followLostPictures(page: Document = document, phone: Pick<Window, "addEventListener" | "removeEventListener"> = window): () => void {
  const img = (e: Event) => ((e.target as Element | null)?.nodeName === "IMG" ? (e.target as HTMLImageElement) : null);
  const lost = (e: Event) => void img(e)?.setAttribute("data-lost", "");
  const found = (e: Event) => void img(e)?.removeAttribute("data-lost");
  const again = () => {
    for (const one of page.querySelectorAll<HTMLImageElement>("img[data-lost]")) {
      const src = one.getAttribute("src");
      if (src) one.setAttribute("src", src); // the same address: that alone makes the browser try again
    }
  };
  // Neither event rises from the img to the page, but both pass the page on their way down to it
  page.addEventListener("error", lost, true);
  page.addEventListener("load", found, true);
  phone.addEventListener("online", again);
  return () => {
    page.removeEventListener("error", lost, true);
    page.removeEventListener("load", found, true);
    phone.removeEventListener("online", again);
  };
}
