import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ImageshopImportPanel } from '@/portals/storyline/ImageshopImportPanel';

const persistenceMocks = vi.hoisted(() => ({
  saveImportedImageToCharacterVault: vi.fn(),
  saveImportedImageToAssetVault: vi.fn(),
}));

const imageMocks = vi.hoisted(() => ({
  generateImage: vi.fn(),
}));

const generationMocks = vi.hoisted(() => ({
  saveGeneration: vi.fn(),
}));

const vaultMocks = vi.hoisted(() => ({
  getCharacterAlbums: vi.fn(),
  getAssetAlbums: vi.fn(),
}));

vi.mock('@/shared/api/arcsPersistence', () => persistenceMocks);

vi.mock('@/shared/api/geminiImageApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api/geminiImageApi')>();
  return { ...actual, generateImage: imageMocks.generateImage };
});

vi.mock('@/shared/utils/generationOutputRouter', () => generationMocks);

vi.mock('@/shared/lib/supabase', () => ({
  isSupabaseConfigured: () => true,
}));

vi.mock('@/shared/api/arcsVault', () => ({ getCharacterAlbums: vaultMocks.getCharacterAlbums }));

vi.mock('@/shared/api/arcsAssetVault', () => ({ getAssetAlbums: vaultMocks.getAssetAlbums }));

vi.mock('@/components/ui/ArcsStorageImg', () => ({
  ArcsStorageImg: ({ alt = '' }: { alt?: string }) => <img alt={alt} />,
}));

vi.mock('@/shared/components/Tooltip', () => ({
  Tooltip: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock('@/shared/components/SearchableVaultSelect', () => ({
  SearchableVaultSelect: ({
    label,
    value,
    onChange,
    options,
    loading,
  }: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    options: string[];
    loading?: boolean;
  }) => (
    <input
      aria-label={label}
      value={value}
      data-options={options.join('|')}
      data-loading={loading ? 'true' : 'false'}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}));

beforeEach(() => {
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    value: vi.fn(() => 'blob:imageshop-import-test'),
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    value: vi.fn(),
  });
  imageMocks.generateImage.mockReset();
  imageMocks.generateImage.mockResolvedValue({
    ok: true,
    imageDataUrl: 'data:image/png;base64,processed',
  });
  persistenceMocks.saveImportedImageToCharacterVault.mockReset();
  persistenceMocks.saveImportedImageToCharacterVault.mockResolvedValue({
    ok: true,
    id: 'character-image-id',
    imageUrl: 'data:image/png;base64,saved',
  });
  generationMocks.saveGeneration.mockReset();
  vaultMocks.getCharacterAlbums.mockReset();
  vaultMocks.getCharacterAlbums.mockResolvedValue([]);
  vaultMocks.getAssetAlbums.mockReset();
  vaultMocks.getAssetAlbums.mockResolvedValue([]);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function deferred<T>() {
  let settle: ((value: T) => void) | undefined;
  const promise = new Promise<T>((resolve) => {
    settle = resolve;
  });
  return {
    promise,
    resolve(value: T) {
      if (!settle) throw new Error('Deferred promise was not initialized');
      settle(value);
    },
  };
}

describe('ImageshopImportPanel', () => {
  it('does not publish a processed result after the source file changes', async () => {
    const oldRequest = deferred<{ ok: true; imageDataUrl: string }>();
    imageMocks.generateImage.mockReturnValueOnce(oldRequest.promise);
    render(<ImageshopImportPanel />);
    const input = screen.getByLabelText(/Choose file/);
    const pick = (name: string) => fireEvent.change(input, {
      target: { files: [new File(['image'], name, { type: 'image/png' })] },
    });
    pick('first.png');
    fireEvent.click(screen.getByRole('button', { name: 'Process' }));
    expect(imageMocks.generateImage).toHaveBeenCalledTimes(1);
    pick('second.png');
    await act(async () => oldRequest.resolve({ ok: true, imageDataUrl: 'data:image/png;base64,old' }));
    expect((screen.getByRole('button', { name: 'Save to vault' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('second.png')).toBeTruthy();
  });

  it('clears the previous source when a replacement is invalid', () => {
    render(<ImageshopImportPanel />);
    const input = screen.getByLabelText(/Choose file/);
    fireEvent.change(input, {
      target: { files: [new File(['image'], 'first.png', { type: 'image/png' })] },
    });
    fireEvent.change(input, {
      target: { files: [new File(['text'], 'invalid.txt', { type: 'text/plain' })] },
    });
    expect((screen.getByRole('button', { name: 'Process' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('No file selected')).toBeTruthy();
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
  });

  it('keeps the newest profile options when an older vault request finishes last', async () => {
    const older = deferred<Array<{ profileName: string }>>();
    const newer = deferred<Array<{ profileName: string }>>();
    vaultMocks.getCharacterAlbums
      .mockImplementationOnce(() => older.promise)
      .mockImplementationOnce(() => newer.promise);

    render(<ImageshopImportPanel />);
    fireEvent.click(screen.getByRole('button', { name: 'Character Vault' }));
    fireEvent.click(screen.getByRole('button', { name: 'NPC Vault (local)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Character Vault' }));

    await act(async () => newer.resolve([{ profileName: 'Current profile' }]));
    const profileInput = await screen.findByLabelText('Profile name');
    expect(profileInput.getAttribute('data-options')).toBe('Current profile');

    await act(async () => older.resolve([{ profileName: 'Stale profile' }]));
    expect(profileInput.getAttribute('data-options')).toBe('Current profile');
  });

  it('ignores a stale FileReader result after a newer file is selected', async () => {
    const readers: ControlledFileReader[] = [];
    class ControlledFileReader {
      result: string | ArrayBuffer | null = null;
      onload: ((event: ProgressEvent<FileReader>) => void) | null = null;
      onerror: ((event: ProgressEvent<FileReader>) => void) | null = null;
      onloadend: ((event: ProgressEvent<FileReader>) => void) | null = null;

      constructor() {
        readers.push(this);
      }

      readAsDataURL(): void {}
      abort(): void {}

      finish(result: string): void {
        this.result = result;
        const event = new ProgressEvent('load') as ProgressEvent<FileReader>;
        this.onload?.(event);
        this.onloadend?.(event);
      }
    }
    vi.stubGlobal('FileReader', ControlledFileReader);

    const { container } = render(<ImageshopImportPanel />);
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;

    fireEvent.change(fileInput, {
      target: { files: [new File(['first'], 'first.png', { type: 'image/png' })] },
    });
    fireEvent.change(fileInput, {
      target: { files: [new File(['second'], 'second.png', { type: 'image/png' })] },
    });

    act(() => {
      readers[1]?.finish('data:image/png;base64,second');
      readers[0]?.finish('data:image/png;base64,first');
    });
    fireEvent.click(screen.getByRole('button', { name: 'Upload original' }));

    await waitFor(() => expect(generationMocks.saveGeneration).toHaveBeenCalledTimes(1));
    expect(generationMocks.saveGeneration).toHaveBeenCalledWith(
      'supporting_reference',
      'data:image/png;base64,second',
      undefined,
      { supportingLabel: 'Imported ref' },
    );
  });

  it('freezes the current Character target in processed-image metadata', async () => {
    const { container } = render(<ImageshopImportPanel />);
    const fileInput = container.querySelector('input[type="file"]');
    expect(fileInput).toBeInstanceOf(HTMLInputElement);

    fireEvent.change(fileInput as HTMLInputElement, {
      target: {
        files: [new File(['image'], 'reference.png', { type: 'image/png' })],
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Character Vault' }));
    fireEvent.change(await screen.findByLabelText('Profile name'), {
      target: { value: 'Continuity Lead' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Process' }));

    await waitFor(() => expect(imageMocks.generateImage).toHaveBeenCalledTimes(1));
    fireEvent.click(await screen.findByRole('button', { name: 'Save to vault' }));

    await waitFor(() => {
      expect(persistenceMocks.saveImportedImageToCharacterVault).toHaveBeenCalledTimes(1);
    });
    expect(persistenceMocks.saveImportedImageToCharacterVault.mock.calls[0][0]).toMatchObject({
      processing: { vaultTarget: 'character' },
    });
  });
});
