/**
 * Downscales large uploaded disaster photos on a canvas before base64 upload
 * when dimensions exceed maxDimension (default 1920px), reducing bandwidth and
 * Gemini inference latency while preserving bounding-box geometry.
 */
export async function optimizeUploadedImage(
  file: File,
  maxDimension = 1920
): Promise<{ dataUrl: string; mimeType: 'image/jpeg' | 'image/png' }> {
  const targetMime: 'image/jpeg' | 'image/png' =
    file.type === 'image/png' ? 'image/png' : 'image/jpeg';

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('Failed to read image file.'));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  // Skip re-encoding if file is already compact (< 1.2 MB)
  if (file.size < 1.2 * 1024 * 1024) {
    return { dataUrl: rawDataUrl, mimeType: targetMime };
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image file.'));
    el.src = rawDataUrl;
  });

  const { width, height } = img;
  if (width <= maxDimension && height <= maxDimension) {
    return { dataUrl: rawDataUrl, mimeType: targetMime };
  }

  const scale = Math.min(maxDimension / width, maxDimension / height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { dataUrl: rawDataUrl, mimeType: targetMime };
  }

  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const optimizedUrl = canvas.toDataURL(
    targetMime,
    targetMime === 'image/jpeg' ? 0.88 : undefined
  );
  return { dataUrl: optimizedUrl, mimeType: targetMime };
}
