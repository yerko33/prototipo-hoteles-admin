export interface OptimizedImageResult {
  dataBase64: string;
  contentType: 'image/webp' | 'image/jpeg';
  originalBytes: number;
  optimizedBytes: number;
}

export async function optimizeImageFile(
  file: File,
  maxDimension = 1400,
  quality = 0.82
): Promise<OptimizedImageResult> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada'));
      el.src = bitmapUrl;
    });

    let { width, height } = img;
    if (width > maxDimension || height > maxDimension) {
      if (width >= height) {
        height = Math.round((height * maxDimension) / width);
        width = maxDimension;
      } else {
        width = Math.round((width * maxDimension) / height);
        height = maxDimension;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo inicializar el procesador de imágenes');
    }
    ctx.drawImage(img, 0, 0, width, height);

    let contentType: 'image/webp' | 'image/jpeg' = 'image/webp';
    let dataUrl = canvas.toDataURL('image/webp', quality);
    if (!dataUrl.startsWith('data:image/webp')) {
      contentType = 'image/jpeg';
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }

    const base64 = dataUrl.split(',')[1] || '';
    const optimizedBytes = Math.round((base64.length * 3) / 4);

    return {
      dataBase64: base64,
      contentType,
      originalBytes: file.size,
      optimizedBytes,
    };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}
