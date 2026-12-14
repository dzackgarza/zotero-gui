import { describe, expect, it } from 'vitest';
import { CollectionSchema } from './schemas';
import {
  LIBRARY_VIEW_SENTINELS,
  isLibraryViewSentinel,
  reconcileSelectedLibraryView,
  selectActiveViewName,
  selectModalImportCollections,
} from './libraryViews';
import type { Collection } from './types';

const collections: Collection[] = [
  { kind: 'library-root', id: 'all', name: 'My Library' },
  { kind: 'real', id: '100', name: 'Number theory', key: 'NTKEY100' },
  { kind: 'real', id: '101', name: 'Geometry', parentId: '100', key: 'GEOKEY101' },
];

describe('library view sentinels', () => {
  it('classifies every sidebar view id as a sentinel and real selection ids as non-sentinels', () => {
    for (const sentinel of LIBRARY_VIEW_SENTINELS) {
      expect(isLibraryViewSentinel(sentinel)).toBe(true);
    }
    expect(isLibraryViewSentinel('100')).toBe(false);
    expect(isLibraryViewSentinel('101')).toBe(false);
  });
});

describe('selectModalImportCollections', () => {
  it('imports to the library root (no collection) for the default My Library view', () => {
    expect(selectModalImportCollections(collections, 'all')).toEqual([]);
  });

  it('imports to the library root for every derived view sentinel', () => {
    expect(selectModalImportCollections(collections, 'duplicates')).toEqual([]);
    expect(selectModalImportCollections(collections, 'no-pdf')).toEqual([]);
    expect(selectModalImportCollections(collections, 'no-extraction')).toEqual([]);
    expect(selectModalImportCollections(collections, 'nonstandard-citekey')).toEqual([]);
    expect(selectModalImportCollections(collections, 'citekey-families')).toEqual([]);
  });

  it('imports into the selected collection using its real Zotero key, not the numeric selection id', () => {
    expect(selectModalImportCollections(collections, '100')).toEqual(['NTKEY100']);
    expect(selectModalImportCollections(collections, '101')).toEqual(['GEOKEY101']);
  });

  it('imports to the library root when the selection is not a present collection', () => {
    expect(selectModalImportCollections(collections, '999')).toEqual([]);
  });

  it('rejects a real collection without a key at the schema boundary, so a keyless real collection never reaches the import path', () => {
    const keylessReal = { kind: 'real', id: '100', name: 'Keyless Collection' };
    const result = CollectionSchema.safeParse(keylessReal);
    expect(result.success).toBe(false);

    const libraryRoot = { kind: 'library-root', id: 'all', name: 'My Library' };
    expect(CollectionSchema.safeParse(libraryRoot).success).toBe(true);

    const realWithKey = CollectionSchema.parse({
      kind: 'real',
      id: '100',
      name: 'Number theory',
      key: 'NTKEY100',
    });
    expect(selectModalImportCollections([realWithKey], '100')).toEqual(['NTKEY100']);
  });
});

describe('selectActiveViewName', () => {
  it('resolves each known sentinel to its own distinct active-view name', () => {
    expect(selectActiveViewName(collections, 'all')).toBe('My Library');
    expect(selectActiveViewName(collections, 'duplicates')).toBe('Duplicate Entries');
    expect(selectActiveViewName(collections, 'no-pdf')).toBe('No PDF Attachment');
    expect(selectActiveViewName(collections, 'no-extraction')).toBe('No Extraction');
    expect(selectActiveViewName(collections, 'nonstandard-citekey')).toBe('Nonstandard Citation Key');
    expect(selectActiveViewName(collections, 'citekey-families')).toBe('Citation Key Families');
  });

  it('resolves a present real collection to that collection’s own name', () => {
    expect(selectActiveViewName(collections, '100')).toBe('Number theory');
    expect(selectActiveViewName(collections, '101')).toBe('Geometry');
  });

  it('does not silently label an unknown id as "My Library" — it fails loud', () => {
    expect(() => selectActiveViewName(collections, '999')).toThrow();
    expect(() => selectActiveViewName(collections, 'not-a-view')).toThrow();
  });
});

describe('reconcileSelectedLibraryView', () => {
  it('keeps a valid real collection selection unchanged', () => {
    expect(reconcileSelectedLibraryView(collections, '101')).toBe('101');
  });

  it('keeps every view sentinel selection unchanged', () => {
    for (const sentinel of LIBRARY_VIEW_SENTINELS) {
      expect(reconcileSelectedLibraryView(collections, sentinel)).toBe(sentinel);
    }
  });

  it('resets a stale collection selection to the My Library root view', () => {
    const afterReload: Collection[] = [
      { kind: 'library-root', id: 'all', name: 'My Library' },
      { kind: 'real', id: '100', name: 'Number theory', key: 'NTKEY100' },
    ];
    expect(reconcileSelectedLibraryView(afterReload, '101')).toBe('all');
  });
});
