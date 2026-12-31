const MAX_IMAGE_SIZE = 10 * 1024 * 1024;

export async function compressImageToAvifDataUrl(
  file: File,
  maxDimension = 900,
  quality = 0.78
): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Choose a valid image file.");
  }
  if (file.size > MAX_IMAGE_SIZE) {
    throw new Error("Image files must be 10 MB or smaller.");
  }

  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(
      1,
      maxDimension / Math.max(image.width || 1, image.height || 1)
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Could not process image.");
    }

    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/avif", quality);
    if (!dataUrl.startsWith("data:image/avif;")) {
      throw new Error("This browser does not support AVIF image encoding.");
    }
    return dataUrl;
  } finally {
    image.close();
  }
}
