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

  it('keeps the newest upload for the same slot when reads finish out of order', async () => {
    const finishOlder = deferredRead();
    const finishNewer = deferredRead();
    const { uploadSlotIndexRef, uploadInputRef } = renderPanel();
    const input = uploadInputRef.current;
    if (!input) throw new Error('Missing upload input');
    for (const name of ['older.png', 'newer.png']) {
      uploadSlotIndexRef.current = 0;
      fireEvent.change(input, { target: { files: [new File(['image'], name, { type: 'image/png' })] } });
    }
    const newer = 'https://example.test/newer.png';
    await act(async () => finishNewer(newer));
    await act(async () => finishOlder('https://example.test/older.png'));
    expect(useAssetStudioStore.getState().referenceImageUrls[0]).toBe(newer);
    expect(useAssetStudioStore.getState().currentLiveImageUrl).toBe(newer);
  });

  it('does not replace a reference added to the destination while an upload reads', async () => {
    const finish = deferredRead();
    const { uploadSlotIndexRef, uploadInputRef } = renderPanel();
    const input = uploadInputRef.current;
    if (!input) throw new Error('Missing upload input');
    uploadSlotIndexRef.current = 0;
    fireEvent.change(input, { target: { files: [new File(['image'], 'upload.png', { type: 'image/png' })] } });
    const replacement = 'https://example.test/recall.png';
    act(() => {
      const state = useAssetStudioStore.getState();
      state.setReferenceImageAt(0, replacement);
      state.setCurrentLiveImageUrl(replacement);
    });
    await act(async () => finish('https://example.test/upload.png'));
    expect(useAssetStudioStore.getState().referenceImageUrls[0]).toBe(replacement);
    expect(useAssetStudioStore.getState().currentLiveImageUrl).toBe(replacement);
  });
});
