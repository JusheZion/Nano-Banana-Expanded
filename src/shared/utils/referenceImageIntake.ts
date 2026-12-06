import { REFERENCE_SLOT_COUNT } from '@/shared/constants/referenceSlots';
import { readBlobAsDataUrl } from './blobDataUrl';

interface ReferenceImageState {
  referenceImageUrls: readonly string[];
  setReferenceImageAt(index: number, url: string): void;
  setCurrentLiveImageUrl(url: string): void;
}

export async function uploadReferenceImage(
  getState: () => ReferenceImageState,
  input: HTMLInputElement,
  pendingSlot: { current: number | null },
): Promise<void> {
  const file = input.files?.[0];
  const slot = pendingSlot.current;
  // Consume the picker state before suspending so another picker can open safely.
  pendingSlot.current = null;
  input.value = '';
  if (!file || slot == null || !Number.isInteger(slot) || slot < 0 || slot >= REFERENCE_SLOT_COUNT) return;

  const url = await readBlobAsDataUrl(file);
  const state = getState();
  state.setReferenceImageAt(slot, url);
  state.setCurrentLiveImageUrl(url);
}

export async function pasteReferenceImage(getState: () => ReferenceImageState): Promise<void> {
  const items = await navigator.clipboard.read();
  for (const item of items) {
    const type = item.types.find((candidate) => candidate.startsWith('image/'));
    if (!type) continue;
    const url = await readBlobAsDataUrl(await item.getType(type));
    // Resolve the destination at commit time, with no await between lookup and write.
    const state = getState();
    for (let slot = 0; slot < REFERENCE_SLOT_COUNT; slot += 1) {
      if (state.referenceImageUrls[slot]) continue;
      state.setReferenceImageAt(slot, url);
      state.setCurrentLiveImageUrl(url);
      break;
    }
    return;
  }
}
