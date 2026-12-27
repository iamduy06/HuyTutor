export interface ImageOptimizeOptions {
  maxWidth?: number;
  quality?: number;
}

const MIN_OPTIMIZE_BYTES_RASTER = 60 * 1024;
const MIN_OPTIMIZE_BYTES_WEBP = 400 * 1024;

function isSkippableFile(file: File): boolean {
  const type = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();

  if (
    type === 'image/svg+xml' ||
    type === 'image/gif' ||
    type === 'application/pdf' ||
    name.endsWith('.svg') ||
    name.endsWith('.gif') ||
    name.endsWith('.pdf')
  ) {
    return true;
  }

  const isWebp = type === 'image/webp' || name.endsWith('.webp');
  const isPngOrJpeg =
    type === 'image/png' ||
    type === 'image/jpeg' ||
    type === 'image/jpg' ||
    name.endsWith('.png') ||
    name.endsWith('.jpg') ||
    name.endsWith('.jpeg');

  if (!isWebp && !isPngOrJpeg) {
    return true;
  }

  if (isWebp && file.size <= MIN_OPTIMIZE_BYTES_WEBP) {
    return true;
  }

  if (isPngOrJpeg && file.size <= MIN_OPTIMIZE_BYTES_RASTER) {
    return true;
  }

  return false;
}

function replaceExtWithWebp(filename: string): string {
  const base = filename.replace(/\.[^/.]+$/, '');
  return `${base || 'image'}.webp`;
}

async function encodeCanvasToWebp(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  quality: number
): Promise<Blob | null> {
  if (typeof OffscreenCanvas !== 'undefined' && canvas instanceof OffscreenCanvas) {
    return canvas.convertToBlob({ type: 'image/webp', quality });
  }
  const htmlCanvas = canvas as HTMLCanvasElement;
  return new Promise<Blob | null>((resolve) => {
    htmlCanvas.toBlob((blob) => resolve(blob), 'image/webp', quality);
  });
}

export async function optimizeImageForR2Upload(
  file: File,
  options?: ImageOptimizeOptions
): Promise<File> {
  if (typeof window === 'undefined' || !file || isSkippableFile(file)) {
    return file;
  }

  const maxWidth = options?.maxWidth ?? 1600;
  const quality = options?.quality ?? 0.85;

  let bitmap: ImageBitmap | null = null;
  try {
    if (typeof createImageBitmap !== 'function') {
      return file;
    }

    bitmap = await createImageBitmap(file);
    const srcWidth = bitmap.width;
    const srcHeight = bitmap.height;
    if (!srcWidth || !srcHeight) {
      return file;
    }

    const scale = srcWidth > maxWidth ? maxWidth / srcWidth : 1;
    const targetWidth = Math.max(1, Math.round(srcWidth * scale));
    const targetHeight = Math.max(1, Math.round(srcHeight * scale));

    let canvas: HTMLCanvasElement | OffscreenCanvas;
    if (typeof OffscreenCanvas !== 'undefined') {
      canvas = new OffscreenCanvas(targetWidth, targetHeight);
    } else if (typeof document !== 'undefined') {
      const el = document.createElement('canvas');
      el.width = targetWidth;
      el.height = targetHeight;
      canvas = el;
    } else {
      return file;
    }

    const ctx = canvas.getContext('2d') as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;
    if (!ctx) {
      return file;
    }

    ctx.clearRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);

    const webpBlob = await encodeCanvasToWebp(canvas, quality);
    if (!webpBlob || webpBlob.type !== 'image/webp') {
      return file;
    }

    if (webpBlob.size >= file.size) {
      return file;
    }

    return new File([webpBlob], replaceExtWithWebp(file.name), {
      type: 'image/webp',
      lastModified: file.lastModified || Date.now(),
    });
  } catch {
    return file;
  } finally {
    if (bitmap && typeof bitmap.close === 'function') {
      bitmap.close();
    }
  }
}
