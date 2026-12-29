import { isHeic } from "./image";
import { heicToJpeg } from "./native";

/** Draws a picture this phone can read as a JPEG, for the ones another phone can't. Null when it can't read it either. */
async function drawn(file: Blob): Promise<Blob | null> {
  try {
    const bmp = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    canvas.getContext("2d")!.drawImage(bmp, 0, 0);
    bmp.close();
    return await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.95));
  } catch {
    return null;
  }
}

/** An iPhone photo (HEIC) as a JPEG, or null when this phone can't turn it into one. */
export const heicPicture = async (file: Blob): Promise<Blob | null> => (await heicToJpeg(file).catch(() => null)) ?? (await drawn(file));

/**
 * A file as it goes into the Vault: as it came, so a scanner finds its code sharp. Only an iPhone's HEIC photo is turned
 * into a JPEG, because an Android phone shows it as an empty card. Null when that can't be done here.
 */
export async function forVault(file: File): Promise<File | null> {
  if (!(file.type.startsWith("image/") || !file.type) || !(await isHeic(file).catch(() => false))) return file;
  const jpeg = await heicPicture(file);
  return jpeg && new File([jpeg], `${file.name.replace(/\.hei[cf]$/i, "")}.jpg`, { type: "image/jpeg" });
}
