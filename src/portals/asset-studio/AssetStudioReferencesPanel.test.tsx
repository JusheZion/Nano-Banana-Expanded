import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAssetStudioStore } from '@/stores/assetStudioStore';
import { readBlobAsDataUrl } from '@/shared/utils/blobDataUrl';
import { AssetStudioReferencesPanel } from './AssetStudioReferencesPanel';

vi.mock('@/shared/utils/blobDataUrl', () => ({ readBlobAsDataUrl: vi.fn() }));

function deferredRead() {
  let resolve!: (url: string) => void;
  const promise = new Promise<string>((done) => { resolve = done; });
  vi.mocked(readBlobAsDataUrl).mockReturnValueOnce(promise);
  return resolve;
}

function renderPanel() {
  const uploadInputRef = { current: null as HTMLInputElement | null };
  const uploadSlotIndexRef = { current: null as number | null };
  useAssetStudioStore.setState({ referenceImageUrls: [], currentLiveImageUrl: null });
  render(
    <AssetStudioReferencesPanel
      uploadInputRef={uploadInputRef}
      uploadSlotIndexRef={uploadSlotIndexRef}
      focusedReferenceSlotIndex={0}
      setFocusedReferenceSlotIndex={vi.fn()}
      setRecallSlotIndex={vi.fn()}
      setRefHoverPreview={vi.fn()}
    />,
  );
  return { uploadInputRef, uploadSlotIndexRef };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('Asset Studio reference intake', () => {
  it('uses the first empty slot at clipboard completion, preserving a newly added reference', async () => {
    const finish = deferredRead();
    vi.stubGlobal('navigator', {
      clipboard: {
        read: async () => [{ types: ['image/png'], getType: async () => new Blob() }],
      },
    });
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Paste first empty' }));
    await waitFor(() => expect(readBlobAsDataUrl).toHaveBeenCalledTimes(1));
    act(() => useAssetStudioStore.getState().setReferenceImageAt(0, 'https://example.test/existing.png'));
    await act(async () => finish('https://example.test/paste.png'));
    expect(useAssetStudioStore.getState().referenceImageUrls.slice(0, 2)).toEqual([
      'https://example.test/existing.png', 'https://example.test/paste.png',
    ]);
  });

  it('does not let a finishing upload clear the next picker destination', async () => {
    const finish = deferredRead();
    const { uploadSlotIndexRef, uploadInputRef } = renderPanel();
    const input = uploadInputRef.current;
    if (!input) throw new Error('Missing upload input');
    uploadSlotIndexRef.current = 0;
    fireEvent.change(input, { target: { files: [new File(['a'], 'a.png', { type: 'image/png' })] } });
    uploadSlotIndexRef.current = 1;
    await act(async () => finish('https://example.test/upload.png'));
    expect(uploadSlotIndexRef.current).toBe(1);
    expect(useAssetStudioStore.getState().referenceImageUrls[0]).toBe('https://example.test/upload.png');
  });
});
