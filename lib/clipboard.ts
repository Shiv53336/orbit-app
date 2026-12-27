import { nativeShareText } from "./native";
import { canShareText } from "./share";

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    /* fall back below */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/** The share sheet where this device shares (WhatsApp etc.), otherwise copy: lib/share.ts decides, as it does for the button's words. */
export async function shareOrCopy(data: { title: string; text: string }): Promise<"shared" | "copied" | "failed"> {
  if (await nativeShareText(data.title, data.text)) return "shared";
  if (canShareText() && typeof navigator.share === "function") {
    try {
      await navigator.share(data);
      return "shared";
    } catch (err) {
      if ((err as DOMException)?.name === "AbortError") return "shared";
    }
  }
  return (await copyText(data.text)) ? "copied" : "failed";
}
