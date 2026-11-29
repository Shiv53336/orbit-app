import qrcode from "qrcode-generator";

/** A real, scannable QR code as one SVG path (module grid units). */
export function qrPath(text: string, ecc: "L" | "M" | "Q" | "H" = "M"): { size: number; d: string } {
  const qr = qrcode(0, ecc);
  qr.addData(text, "Byte");
  qr.make();
  const n = qr.getModuleCount();
  let d = "";
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
    }
  }
  return { size: n, d };
}
