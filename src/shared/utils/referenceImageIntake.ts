import { REFERENCE_SLOT_COUNT } from '@/shared/constants/referenceSlots';
import { readBlobAsDataUrl } from './blobDataUrl';

interface ReferenceImageState {
  referenceImageUrls: readonly string[];
  setReferenceImageAt(index: number, url: string): void;
  setCurrentLiveImageUrl(url: string): void;
}

type ReadReferenceState = () => ReferenceImageState;

// Each studio supplies its stable store getter. Pending reads are independent by slot.
const pendingUploads = new WeakMap<ReadReferenceState, Map<number, symbol>>();

function publishReference(state: ReferenceImageState, slot: number, url: string): void {
  state.setReferenceImageAt(slot, url);
  state.setCurrentLiveImageUrl(url);
}

export async function uploadReferenceImage(
  getState: ReadReferenceState,
  input: HTMLInputElement,
  pendingSlot: { current: number | null },
): Promise<void> {
  const file = input.files?.[0];
  const slot = pendingSlot.current;
  // Consume the picker state before suspending so another picker can open safely.
  pendingSlot.current = null;
  input.value = '';
  if (!file || slot == null || !Number.isInteger(slot) || slot < 0 || slot >= REFERENCE_SLOT_COUNT) return;

  const previousUrl = getState().referenceImageUrls[slot] ?? '';
  const uploads = pendingUploads.get(getState) ?? new Map<number, symbol>();
  pendingUploads.set(getState, uploads);
  const request = Symbol();
  uploads.set(slot, request);
  const stillOwnsSlot = (state: ReferenceImageState) =>
    uploads.get(slot) === request && (state.referenceImageUrls[slot] ?? '') === previousUrl;

  try {
    const url = await readBlobAsDataUrl(file);
    const state = getState();
    if (stillOwnsSlot(state)) publishReference(state, slot, url);
  } catch (error) {
    if (stillOwnsSlot(getState())) throw error;
  } finally {
    if (uploads.get(slot) === request) uploads.delete(slot);
    if (uploads.size === 0 && pendingUploads.get(getState) === uploads) pendingUploads.delete(getState);
  }
}

export async function pasteReferenceImage(getState: ReadReferenceState): Promise<void> {
  const items = await navigator.clipboard.read();
  for (const item of items) {
    const type = item.types.find((candidate) => candidate.startsWith('image/'));
    if (!type) continue;
    const url = await readBlobAsDataUrl(await item.getType(type));
    // Resolve the destination at commit time, with no await between lookup and write.
    const state = getState();
    for (let slot = 0; slot < REFERENCE_SLOT_COUNT; slot += 1) {
      if (state.referenceImageUrls[slot]) continue;
      publishReference(state, slot, url);
      break;
    }
    return;
  }
}
