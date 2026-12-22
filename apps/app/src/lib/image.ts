const MAX_SIDE = 1280;
const QUALITY = 0.72;
/** Limite de l'API par photo. */
export const MAX_BYTES = 2 * 1024 * 1024;

/** Réglages pour une pièce à lire (pièce d'identité, plaque) : plus de détails qu'une photo de dépôt. */
export const DOCUMENT_PHOTO = { maxSide: 1600, quality: 0.82 };

/**
 * Réduit une photo avant l'envoi : 1280 px au plus, JPEG. Sur un réseau 3G, une photo de
 * téléphone de 4 Mo devient environ 200 Ko. Le passage par le canevas retire aussi les
 * données EXIF, dont la position GPS de la prise de vue.
 * Lève "unreadable" si le fichier n'est pas une image lisible, "tooBig" s'il reste trop lourd.
 */
export async function compressPhoto(file: Blob, { maxSide = MAX_SIDE, quality = QUALITY }: { maxSide?: number; quality?: number } = {}): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("unreadable");
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("unreadable");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  if (!blob) throw new Error("unreadable");
  if (blob.size > MAX_BYTES) throw new Error("tooBig");
  return blob;
}
