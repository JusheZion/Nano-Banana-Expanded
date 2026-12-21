import { readBlobAsDataUrl } from '@/shared/utils/blobDataUrl';

const REFERENCE_FETCH_TIMEOUT_MS = 90_000;
const DEFAULT_IMAGE_MIME_TYPE = 'image/jpeg';

async function fetchReferenceBlob(url: string): Promise<Blob> {
  const controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), REFERENCE_FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`Failed to fetch reference image (${response.status})`);
    // Fetch resolves at the headers. Keep the abort signal active for the body.
    return await response.blob();
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(url.startsWith('blob:')
        ? 'Reference image (blob) load timed out'
        : 'Reference image download timed out');
    }
    throw error;
  } finally {
    clearTimeout(deadline);
  }
}

/** Raw base64 payload for Gemini inlineData, without the data URL prefix. */
export async function readBlobAsImageBase64(blob: Blob): Promise<string> {
  const dataUrl = await readBlobAsDataUrl(blob);
  const base64 = dataUrl.split(',')[1];
  if (!base64) throw new Error('Failed to read image as base64');
  return base64;
}

export async function urlToBase64(url: string): Promise<string> {
  return (await urlToBase64WithMime(url)).base64;
}

export async function urlToBase64WithMime(url: string): Promise<{ base64: string; mimeType: string }> {
  if (url.startsWith('data:')) {
    const mimeMatch = /^data:([^;]+);base64,/.exec(url);
    const mimeType = mimeMatch?.[1]?.trim() || DEFAULT_IMAGE_MIME_TYPE;
    const base64 = url.split(',')[1];
    if (!base64) throw new Error('Invalid data URL');
    return { base64, mimeType };
  }

  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('blob:')) {
    const blob = await fetchReferenceBlob(url);
    const base64 = await readBlobAsImageBase64(blob);
    return { base64, mimeType: blob.type || DEFAULT_IMAGE_MIME_TYPE };
  }

  throw new Error('Unsupported URL type; use data:, blob:, or http(s)');
}
