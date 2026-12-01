const MAX_AVATAR_BYTES = 1.5 * 1024 * 1024;
const MAX_AVATAR_DIMENSION = 1024;

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error("Could not process this image."));
        }
      },
      "image/jpeg",
      quality
    );
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the processed image."));
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Could not read the processed image."));
      }
    };
    reader.readAsDataURL(blob);
  });
}

export async function compressAvatarImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Choose a valid image file.");
  }

  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(
      1,
      MAX_AVATAR_DIMENSION / Math.max(image.width, image.height)
    );
    let width = Math.max(1, Math.round(image.width * scale));
    let height = Math.max(1, Math.round(image.height * scale));
    let quality = 0.85;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Could not process this image.");
    }

    for (let attempt = 0; attempt < 8; attempt += 1) {
      canvas.width = width;
      canvas.height = height;
      context.drawImage(image, 0, 0, width, height);

      const blob = await canvasToBlob(canvas, quality);
      if (blob.size <= MAX_AVATAR_BYTES) {
        return blobToDataUrl(blob);
      }

      if (quality > 0.55) {
        quality = Math.max(0.55, quality - 0.1);
      } else {
        width = Math.max(1, Math.floor(width * 0.85));
        height = Math.max(1, Math.floor(height * 0.85));
        quality = 0.8;
      }
    }

    throw new Error("This image could not be reduced below 1.5 MB. Choose a smaller image.");
  } finally {
    image.close();
  }
}
