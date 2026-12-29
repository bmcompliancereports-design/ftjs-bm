import type { StoredPhoto } from '../types';

export interface CompressedImageResult {
  photo: StoredPhoto;
  base64Raw: string;
}

function loadImage(source: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(source);
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Image could not be decoded.'));
    el.src = url;
  }).finally(() => URL.revokeObjectURL(url));
}

/** Opens a photo, converting iPhone HEIC files when the browser cannot read them itself. */
async function decodePhoto(file: File): Promise<HTMLImageElement> {
  try {
    return await loadImage(file);
  } catch {
    try {
      const { heicTo, isHeic } = await import('heic-to');
      if (await isHeic(file)) {
        return await loadImage(await heicTo({ blob: file, type: 'image/jpeg', quality: 0.92 }));
      }
    } catch (err) {
      console.error('[Form Photo Prep] HEIC conversion failed', err);
    }
    throw new Error(
      `Could not open "${file.name}". Use a JPG, PNG, or HEIC photo. For PDF or Word files, use Upload Files.`
    );
  }
}

/**
 * Client-side canvas resize & JPEG compression (max 1600px on longest side)
 * before sending Applicant Info Data Sheet photos to Gemini Vision OCR.
 */
export async function compressImageForOcr(
  file: File,
  maxDimension = 1600,
  quality = 0.84
): Promise<CompressedImageResult> {
  const img = await decodePhoto(file);

  let { width, height } = img;
  if (width > maxDimension || height > maxDimension) {
    const ratio = Math.min(maxDimension / width, maxDimension / height);
    width = Math.max(1, Math.round(width * ratio));
    height = Math.max(1, Math.round(height * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas context unavailable.');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const base64Raw = dataUrl.split(',')[1] ?? '';
  const approxBytes = Math.round((base64Raw.length * 3) / 4);

  const photo: StoredPhoto = {
    id: crypto.randomUUID(),
    fileName: file.name,
    mimeType: 'image/jpeg',
    dataUrl,
    width,
    height,
    sizeBytes: approxBytes,
    createdAt: new Date().toISOString(),
  };

  return { photo, base64Raw };
}

export function base64ToBlob(base64: string, mimeType: string): Blob {
  const bytes = Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0));
  return new Blob([bytes], { type: mimeType });
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error(`Could not read file "${file.name}"`));
    reader.readAsDataURL(file);
  });
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error(`Could not read image "${file.name}"`));
    reader.readAsDataURL(file);
  });
}
