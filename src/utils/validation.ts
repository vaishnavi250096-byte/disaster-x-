export const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png'] as const;

export interface ImageValidationResult {
  valid: boolean;
  mimeType?: 'image/jpeg' | 'image/png';
  cleanBase64?: string;
  byteLength?: number;
  error?: string;
}

/**
 * Strips HTML tags and control characters from untrusted text fields.
 */
export function sanitizeText(value: unknown, maxLength = 300): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLength);
}

/**
 * Validates WGS84 latitude and longitude bounds.
 */
export function validateCoordinates(lat: unknown, lng: unknown): {
  valid: boolean;
  lat?: number;
  lng?: number;
  error?: string;
} {
  const parsedLat = Number(lat);
  const parsedLng = Number(lng);
  if (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90) {
    return { valid: false, error: 'Latitude must be between -90 and 90 degrees.' };
  }
  if (!Number.isFinite(parsedLng) || parsedLng < -180 || parsedLng > 180) {
    return { valid: false, error: 'Longitude must be between -180 and 180 degrees.' };
  }
  return { valid: true, lat: parsedLat, lng: parsedLng };
}

/**
 * Validates base64 image payloads by MIME type, decoded size, and magic-byte header
 * (JPEG FF D8 FF or PNG 89 50 4E 47) to prevent spoofed file uploads.
 */
export function validateBase64Image(
  rawBase64: unknown,
  declaredMime?: unknown
): ImageValidationResult {
  if (typeof rawBase64 !== 'string' || rawBase64.trim().length === 0) {
    return { valid: false, error: 'Image payload is empty.' };
  }

  let inferredMime: string | undefined =
    typeof declaredMime === 'string' ? declaredMime.toLowerCase() : undefined;

  const dataUrlMatch = rawBase64.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/);
  if (dataUrlMatch) {
    inferredMime = dataUrlMatch[1].toLowerCase();
  }

  if (inferredMime === 'image/jpg') {
    inferredMime = 'image/jpeg';
  }

  if (inferredMime && inferredMime !== 'image/jpeg' && inferredMime !== 'image/png') {
    return { valid: false, error: 'Only JPG and PNG image types are allowed.' };
  }

  const cleanBase64 = rawBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
  if (!/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
    return { valid: false, error: 'Image data is not valid base64 encoding.' };
  }

  const approxBytes = Math.floor((cleanBase64.length * 3) / 4);
  if (approxBytes > MAX_IMAGE_BYTES) {
    return { valid: false, error: 'Uploaded image exceeds the 12 MB size limit.' };
  }
  if (approxBytes < 16) {
    return { valid: false, error: 'Uploaded image is too small or corrupted.' };
  }

  // Decode initial bytes safely in both Node and browser environments
  let headerBytes: number[] = [];
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(cleanBase64.slice(0, 24), 'base64');
    headerBytes = [buf[0], buf[1], buf[2], buf[3]];
  } else {
    const bin = atob(cleanBase64.slice(0, 24));
    headerBytes = [bin.charCodeAt(0), bin.charCodeAt(1), bin.charCodeAt(2), bin.charCodeAt(3)];
  }

  const isJpeg =
    headerBytes[0] === 0xff && headerBytes[1] === 0xd8 && headerBytes[2] === 0xff;
  const isPng =
    headerBytes[0] === 0x89 &&
    headerBytes[1] === 0x50 &&
    headerBytes[2] === 0x4e &&
    headerBytes[3] === 0x47;

  if (!isJpeg && !isPng) {
    return {
      valid: false,
      error: 'Invalid image signature. Only genuine JPG and PNG files are accepted.',
    };
  }

  const detectedMime = isPng ? 'image/png' : 'image/jpeg';
  return {
    valid: true,
    mimeType: detectedMime,
    cleanBase64,
    byteLength: approxBytes,
  };
}
