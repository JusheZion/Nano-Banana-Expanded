import { useCallback, useEffect, useRef, useState } from 'react';
import { IMAGESHOP_IMPORT_MAX_FILE_BYTES } from './imageshopImportPrompt';

interface ImportSource {
  name: string;
  url: string;
}

interface OwnedSource {
  source: ImportSource;
  reader: FileReader | null;
}

export function useImageshopImportSource() {
  const owned = useRef<OwnedSource | null>(null);
  const [source, setSource] = useState<ImportSource | null>(null);
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const release = useCallback(() => {
    const previous = owned.current;
    owned.current = null;
    if (!previous) return;
    previous.reader?.abort();
    URL.revokeObjectURL(previous.source.url);
  }, []);

  useEffect(() => release, [release]);

  const select = useCallback((file: File) => {
    release();
    setSource(null);
    setDataUrl(null);
    setError(null);
    if (!file.type.startsWith('image/')) {
      setError('Choose an image file (PNG, JPEG, or WebP).');
      return;
    }
    if (file.size > IMAGESHOP_IMPORT_MAX_FILE_BYTES) {
      setError(`File is too large (max ${Math.round(IMAGESHOP_IMPORT_MAX_FILE_BYTES / (1024 * 1024))} MB).`);
      return;
    }

    const reader = new FileReader();
    const next = { name: file.name, url: URL.createObjectURL(file) };
    const selection: OwnedSource = { source: next, reader };
    owned.current = selection;
    setSource(next);
    const reportReadFailure = () => {
      if (owned.current === selection) setError('Could not prepare this image for direct vault upload.');
    };
    reader.onload = () => {
      if (owned.current !== selection) return;
      if (typeof reader.result === 'string') setDataUrl(reader.result);
      else reportReadFailure();
    };
    reader.onerror = reportReadFailure;
    reader.onloadend = () => { selection.reader = null; };
    try {
      reader.readAsDataURL(file);
    } catch {
      selection.reader = null;
      reportReadFailure();
    }
  }, [release]);

  const isCurrent = useCallback((candidate: ImportSource) => owned.current?.source === candidate, []);
  return { source, dataUrl, error, select, isCurrent };
}
