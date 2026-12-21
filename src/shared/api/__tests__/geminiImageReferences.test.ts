import { afterEach, describe, expect, it, vi } from 'vitest';
import { readBlobAsImageBase64, urlToBase64, urlToBase64WithMime } from '../geminiImageApi';
import { readBlobAsDataUrl } from '@/shared/utils/blobDataUrl';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('reference image preparation', () => {
  it('keeps the download deadline active while the body is stalled', async () => {
    vi.useFakeTimers();
    let downloadSignal: AbortSignal | undefined;
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      const signal = init.signal;
      if (!signal) throw new Error('Expected a download signal');
      downloadSignal = signal;
      return {
        ok: true,
        blob: () => new Promise<Blob>((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
        }),
      };
    }));

    const result = urlToBase64('https://example.test/reference.png').catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(90_000);
    expect(downloadSignal?.aborted).toBe(true);
    expect(await result).toEqual(new Error('Reference image download timed out'));
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not encode an unsuccessful blob response', async () => {
    const blob = vi.fn(async () => new Blob(['not an image']));
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404, blob })));
    await expect(urlToBase64WithMime('blob:reference')).rejects.toThrow('(404)');
    expect(blob).not.toHaveBeenCalled();
  });

  it('rejects an aborted file read', async () => {
    const read = FileReader.prototype.readAsDataURL;
    vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(function (this: FileReader, blob) {
      read.call(this, blob);
      this.abort();
    });
    const result = readBlobAsDataUrl(new Blob(['abc'])).catch((error: unknown) => error);
    expect(await Promise.race([result, Promise.resolve().then(() => 'pending')])).toMatchObject({
      name: 'AbortError',
    });
  });

  it('returns the base64 payload without the data URL header', async () => {
    await expect(readBlobAsImageBase64(new Blob(['abc'], { type: 'image/png' }))).resolves.toBe('YWJj');
  });
});
