import type { Collection, RealCollection } from './types';

const LIBRARY_VIEW_SENTINEL_NAMES = {
  all: 'My Library',
  duplicates: 'Duplicate Entries',
  'no-pdf': 'No PDF Attachment',
  'no-extraction': 'No Extraction',
  'nonstandard-citekey': 'Nonstandard Citation Key',
  'citekey-families': 'Citation Key Families',
} as const;

export type LibraryViewSentinel = keyof typeof LIBRARY_VIEW_SENTINEL_NAMES;

export const LIBRARY_VIEW_SENTINELS = Object.keys(
  LIBRARY_VIEW_SENTINEL_NAMES,
) as readonly LibraryViewSentinel[];

const SENTINEL_SET: ReadonlySet<string> = new Set(LIBRARY_VIEW_SENTINELS);

export const DEFAULT_LIBRARY_VIEW: LibraryViewSentinel = 'all';

export function isLibraryViewSentinel(id: string): id is LibraryViewSentinel {
  return SENTINEL_SET.has(id);
}

export function selectActiveViewName(
  collections: readonly { id: string; name: string }[],
  selectedCollectionId: string,
): string {
  if (isLibraryViewSentinel(selectedCollectionId)) {
    return LIBRARY_VIEW_SENTINEL_NAMES[selectedCollectionId];
  }
  const found = collections.find(collection => collection.id === selectedCollectionId);
  if (found === undefined) {
    throw new Error(
      `Cannot name unknown library view or collection id: ${selectedCollectionId}`,
    );
  }
  return found.name;
}

export function selectModalImportCollections(
  collections: readonly Collection[],
  selectedCollectionId: string,
): string[] {
  if (isLibraryViewSentinel(selectedCollectionId)) return [];
  const collection = collections.find(
    (candidate): candidate is RealCollection =>
      candidate.kind === 'real' && candidate.id === selectedCollectionId,
  );
  if (collection === undefined) return [];
  return [collection.key];
}

export function reconcileSelectedLibraryView(
  collections: { id: string }[],
  selectedCollectionId: string,
): string {
  if (isLibraryViewSentinel(selectedCollectionId)) return selectedCollectionId;
  if (collections.some(collection => collection.id === selectedCollectionId)) return selectedCollectionId;
  return DEFAULT_LIBRARY_VIEW;
}
