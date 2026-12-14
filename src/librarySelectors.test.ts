import { describe, expect, it } from 'vitest';
import {
  countItemsForCollection,
  nonstandardCitekeyItems,
  selectItemsForCollection,
  selectVisibleLibraryItems,
  sortableValue,
} from './librarySelectors';
import type { AdvancedSearchSettings, Collection, ZoteroItem } from './types';

function searchSettings(query: string): AdvancedSearchSettings {
  return {
    query,
    matchCase: false,
    matchType: 'all',
    searchFields: {
      title: true,
      creators_compact: true,
      publicationTitle: true,
      date: true,
      citekey: true,
    },
  };
}

function item(
  id: string,
  title: string,
  collections: string[],
  tags: string[],
  inTrash: boolean,
  citekey: string | null = id,
): ZoteroItem {
  return {
    id,
    itemType: 'journalArticle',
    title,
    creators: [{ firstName: 'Ada', lastName: 'Lovelace', creatorType: 'author' }],
    publicationTitle: 'Collected Notes',
    date: '1843',
    citekey: citekey === null ? undefined : citekey,
    tags,
    notes: [],
    attachments: [],
    collections,
    dateAdded: '2026-06-18T00:00:00Z',
    dateModified: '2026-06-18T00:00:00Z',
    inTrash,
  };
}

const collections: Collection[] = [
  { kind: 'real', id: 'root', name: 'Root', key: 'ROOTKEY' },
  { kind: 'real', id: 'child', name: 'Child', parentId: 'root', key: 'CHILDKEY' },
  { kind: 'real', id: 'grandchild', name: 'Grandchild', parentId: 'child', key: 'GRANDKEY' },
  { kind: 'real', id: 'sibling', name: 'Sibling', key: 'SIBKEY' },
];

describe('library selectors', () => {
  const items: ZoteroItem[] = [
    item('root-item', 'Root Algebra', ['root'], ['algebra'], false),
    item('child-item', 'Child Algebra', ['child'], ['algebra'], false),
    item('grandchild-item', 'Grandchild Topology', ['grandchild'], ['topology'], false),
    item('sibling-item', 'Sibling Analysis', ['sibling'], ['analysis'], false),
    item('trashed-grandchild-item', 'Deleted Algebra', ['grandchild'], ['algebra'], true),
  ];

  it('throws on an unknown or stale collection id that is neither a sentinel nor present', () => {
    expect(() => selectItemsForCollection(items, collections, 'GONE999')).toThrow(
      'Unknown library view or collection id: GONE999',
    );
  });

  it('selects collection descendants through grandchildren and uses the same count path', () => {
    const selected = selectItemsForCollection(items, collections, 'root');

    expect(selected.map(selectedItem => selectedItem.id)).toEqual([
      'root-item',
      'child-item',
      'grandchild-item',
    ]);
    expect(countItemsForCollection(items, collections, 'root')).toBe(selected.length);
  });

  it('applies collection tree, tag, and search filters in one selector path', () => {
    const selected = selectVisibleLibraryItems({
      items,
      collections,
      selectedCollectionId: 'root',
      selectedTag: 'algebra',
      searchSettings: searchSettings('algebra'),
    });

    expect(new Set(selected.map(selectedItem => selectedItem.id))).toEqual(
      new Set(['root-item', 'child-item']),
    );
  });

  it('projects case-insensitive comparison keys per column for table sorting', () => {
    const titledItem = item('cased', 'ZEBRA Theory', [], [], false);
    const taggedItem = { ...titledItem, tags: ['Algebra', 'Topology'] };
    const titlelessItem: ZoteroItem = { ...titledItem, title: undefined };

    expect(sortableValue(titledItem, 'title')).toBe('zebra theory');
    expect(sortableValue(titledItem, 'creators_compact')).toBe('lovelace');
    expect(sortableValue(taggedItem, 'tags')).toBe('algebra topology');
    expect(sortableValue(titlelessItem, 'title')).toBe('');
  });

});

describe('citation-key selectors', () => {
  it('selects families by metadata-derived base, not by trimming the key itself', () => {
    function record(id: string, surname: string, citekey: string | null, date?: string): ZoteroItem {
      return { ...item(id, id, [], [], false, citekey), date,
        creators: [{ firstName: '', lastName: surname, creatorType: 'author' }] };
    }
    const records = [
      record('mori-preprint', 'Mori', 'Mor19', '2019'),
      record('mori-publication', 'Mori', 'Mor19a', '2019'),
      record('mori-other-work', 'Mori', 'MOR19B', '2019'),
      record('mori-last-single', 'Mori', 'Mor19z', '2019'),
      record('mori-overflow', 'Mori', 'Mor19aa', '2019'),
      record('mori-matching-assignment', 'Mori', 'Mor19ZZ', '2019'),
      record('mori-invalid-suffix', 'Mori', 'Mor19aa2', '2019'),
      record('mo-base', 'Mo', 'Mo'),
      record('mo-suffix', 'Mo', 'Mob'),
      record('mor-base', 'Mora', 'Mor'),
      record('mor-suffix', 'Mora', 'Mora'),
      record('singleton', 'Doe', 'Doe19', '2019'),
      record('custom-key', 'Doe', 'Mor19c', '2019'),
      record('missing-key', 'Mori', null, '2019'),
      { ...record('deleted', 'Mori', 'Mor19d', '2019'), inTrash: true },
      { ...record('no-metadata', 'Mori', 'Mor19e', '2019'), creators: [] },
    ];
    const view = 'citekey-families';
    expect(countItemsForCollection(records, collections, view)).toBe(10);
    expect(selectItemsForCollection(records, collections, view, 'mor19').map(entry => entry.id))
      .toEqual(['mori-preprint', 'mori-publication', 'mori-other-work', 'mori-last-single',
        'mori-overflow', 'mori-matching-assignment']);
    expect(selectItemsForCollection(records, collections, view, 'mo').map(entry => entry.id))
      .toEqual(['mo-base', 'mo-suffix']);
    expect(selectItemsForCollection(records, collections, view, 'mor').map(entry => entry.id))
      .toEqual(['mor-base', 'mor-suffix']);
    expect(selectItemsForCollection(records, collections, view, 'doe19')).toEqual([]);
    const ambiguous = [record('mo-base', 'Mo', 'Mo'), record('mo-suffix', 'Mo', 'Mor')];
    expect(selectItemsForCollection(ambiguous, collections, view, 'mo')).toEqual(ambiguous);
    expect(selectItemsForCollection(ambiguous, collections, view, 'mor')).toEqual([]);
    expect(nonstandardCitekeyItems(records).map(entry => entry.id))
      .toEqual(['mori-invalid-suffix', 'custom-key', 'missing-key', 'no-metadata']);
    expect(selectVisibleLibraryItems({ items: records, collections, selectedCollectionId: view,
      selectedTag: null, searchSettings: searchSettings('publication'), citationKeyBase: 'mor19',
    }).map(entry => entry.id)).toEqual(['mori-publication']);
  });

  it('includes literal Extra creators in the metadata-derived family base', () => {
    const records = [
      { ...item('extra-base', 'Extra base', [], [], false, 'Mor19'), creators: [], date: '2019', extra: 'Author: Mori' },
      { ...item('extra-suffix', 'Extra suffix', [], [], false, 'Mor19aa'), creators: [], date: '2019', extra: 'Author: Mori' },
      { ...item('extra-invalid', 'Wrong creator', [], [], false, 'Mor19b'), creators: [], date: '2019', extra: 'Author: Doe' },
      { ...item('extra-prefixed', 'TeX field', [], [], false, 'Mor19c'), creators: [], date: '2019', extra: 'tex.author: Mori' },
      { ...item('extra-csl', 'CSL field', [], [], false, 'Mor19d'), creators: [], date: '2019', extra: 'csl.author: Mori' },
      { ...item('extra-mixed-base', 'Mixed author base', [], [], false, 'DM19'), creators: [{ firstName: '', lastName: 'Doe', creatorType: 'author' }], date: '2019', extra: 'Author: Mori' },
      { ...item('extra-mixed-suffix', 'Mixed author suffix', [], [], false, 'DM19a'), creators: [{ firstName: '', lastName: 'Doe', creatorType: 'author' }], date: '2019', extra: '"Author": Mori' },
      { ...item('extra-year-base', 'Year-only base', [], [], false, '19'), creators: [], date: '2019' },
      { ...item('extra-year-suffix', 'Year-only suffix', [], [], false, '19a'), creators: [], date: '2019' },
    ];
    expect(selectItemsForCollection(records, collections, 'citekey-families', 'mor19').map(entry => entry.id))
      .toEqual(['extra-base', 'extra-suffix']);
    expect(selectItemsForCollection(records, collections, 'citekey-families', 'dm19').map(entry => entry.id))
      .toEqual(['extra-mixed-base', 'extra-mixed-suffix']);
    expect(selectItemsForCollection(records, collections, 'citekey-families', '19').map(entry => entry.id))
      .toEqual(['extra-year-base', 'extra-year-suffix']);
    expect(nonstandardCitekeyItems(records).map(entry => entry.id)).toEqual(['extra-invalid', 'extra-prefixed', 'extra-csl']);
  });

  it.each([
    ['Date: 2019', '', 'Mor19'], ['Issued: 2019', undefined, 'Mor19'],
    ['Date Decided: 2019', '', 'Mor19'], ['Issue Date: 2019', '', 'Mor19'],
    ['Date Enacted: 2019', '', 'Mor19'], ['Date: 2018\nIssued: 2019', '', 'Mor19'],
    ['"Date": 2019', '', 'Mor19'], ['{:Date: 2019}', '', 'Mor19'],
    ['Date: 2018', '2019', 'Mor19'], ['csl.date: 2019', '', 'Mor'],
    ['tex.date: 2019', '', 'Mor'], ['Date=2019', '', 'Mor'], ['Date: 2019\nIssued:', '', 'Mor'],
  ] as [string, string | undefined, string][])('uses the effective date (%s)', (extra, date, base) => {
    const records = [base, base + 'a', base === 'Mor' ? 'Mor19' : 'Mor18b'].map((citekey, index) => ({
      ...item(String(index), citekey, [], [], false, citekey), creators: [], date, extra: 'Author: Mori\n' + extra,
    }));
    expect(selectItemsForCollection(records, collections, 'citekey-families', base.toLowerCase())).toEqual(records.slice(0, 2));
    expect(nonstandardCitekeyItems(records)).toEqual(records.slice(2));
  });

  it('uses the item type’s primary creator before editor fallbacks', () => {
    const creators = [
      { firstName: '', lastName: 'Doe', creatorType: 'editor' },
      { firstName: '', lastName: 'Mori', creatorType: 'inventor' },
    ];
    const records: ZoteroItem[] = [
      { ...item('patent-base', 'Patent', [], [], false, 'Mor19'), itemType: 'patent', creators, date: '2019' },
      { ...item('patent-suffix', 'Patent variant', [], [], false, 'Mor19a'), itemType: 'patent', creators, date: '2019' },
    ];
    expect(selectItemsForCollection(records, collections, 'citekey-families', 'mor19')).toEqual(records);
    expect(nonstandardCitekeyItems(records)).toEqual([]);
  });

  it('accepts generated citekeys with standard disambiguation suffixes', () => {
    const manyAuthorCreators = [
      { firstName: 'Alice', lastName: 'Adams', creatorType: 'author' },
      { firstName: 'Bruno', lastName: 'Baker', creatorType: 'author' },
      { firstName: 'Camille', lastName: 'Clark', creatorType: 'author' },
      { firstName: 'Dorian', lastName: 'Davis', creatorType: 'author' },
      { firstName: 'Emery', lastName: 'Evans', creatorType: 'author' },
    ];
    const moriItems = [
      item('valid-base', 'Mori base citekey', [], [], false, 'Mor19'),
      item('valid-suffix', 'Mori suffix citekey', [], [], false, 'Mor19a'),
      item('valid-uppercase-suffix', 'Mori uppercase suffix citekey', [], [], false, 'MOR19B'),
      item('invalid-full-year', 'Mori full year citekey', [], [], false, 'Mor2019'),
      item('invalid-long-author', 'Mori long author citekey', [], [], false, 'Mori19'),
      item('missing-citekey', 'Mori missing citekey', [], [], false, null),
      item('trashed-invalid', 'Mori trashed citekey', [], [], true, 'Mori2019'),
    ].map(citekeyItem => ({
      ...citekeyItem,
      creators: [{ firstName: 'Shigefumi', lastName: 'Mori', creatorType: 'author' }],
      date: '2019',
    }));
    const citekeyItems = [
      ...moriItems,
      {
        ...item('valid-apostrophe-single-author', 'Introduction to Quadratic Forms', [], [], false, 'OM73'),
        creators: [{ firstName: 'O. T.', lastName: "O'Meara", creatorType: 'author' }],
        date: '1973',
      },
      {
        ...item('valid-hyphenated-single-author', 'Problems and Solutions in Mathematics', [], [], false, 'Ta-98'),
        creators: [{ firstName: 'Kuo-Tsai', lastName: 'Ta-Tsien', creatorType: 'author' }],
        date: '1998',
      },
      {
        ...item('valid-initials-as-family', 'Problems in mathematical analysis', [], [], false, 'W.01'),
        creators: [{ firstName: '', lastName: 'W. J. Kaczor', creatorType: 'author' }],
        date: '2001',
      },
      {
        ...item('valid-leading-particle-two-authors', 'A course in combinatorics', [], [], false, 'LW01'),
        creators: [
          { firstName: 'J. H.', lastName: 'van Lint', creatorType: 'author' },
          { firstName: 'R. M.', lastName: 'Wilson', creatorType: 'author' },
        ],
        date: '2001',
      },
      {
        ...item('valid-leading-particle-three-authors', 'The Dual Complex of Singularities', [], [], false, 'FKX12'),
        creators: [
          { firstName: 'Tommaso', lastName: 'de Fernex', creatorType: 'author' },
          { firstName: 'Janos', lastName: 'Kollár', creatorType: 'author' },
          { firstName: 'Chenyang', lastName: 'Xu', creatorType: 'author' },
        ],
        date: '2012',
      },
      {
        ...item('valid-leading-particle-single-author', 'Moduli of Products of Curves', [], [], false, 'Ops05'),
        creators: [{ firstName: 'Stefan', lastName: 'van Opstall', creatorType: 'author' }],
        date: '2005',
      },
      {
        ...item('valid-diacritic-initials', 'Basic algebraic geometry', [], [], false, 'SR94'),
        creators: [
          { firstName: 'Igorʹ Rostislavovič', lastName: 'Šafarevič', creatorType: 'author' },
          { firstName: 'Miles', lastName: 'Reid', creatorType: 'author' },
        ],
        date: '1994',
      },
      {
        ...item('valid-polish-transliteration', 'Resolution of Singularities of Analytic Spaces', [], [], false, 'Wlo09'),
        creators: [{ firstName: 'Jarosław', lastName: 'Włodarczyk', creatorType: 'author' }],
        date: '2009',
      },
      {
        ...item('valid-many-author-suffix', 'Many author suffix citekey', [], [], false, 'abc+20c'),
        creators: manyAuthorCreators,
        date: '2020',
      },
      {
        ...item('invalid-many-author-missing-plus', 'Many author citekey without plus', [], [], false, 'abc20c'),
        creators: manyAuthorCreators,
        date: '2020',
      },
    ];

    expect(nonstandardCitekeyItems(citekeyItems).map(selectedItem => selectedItem.id)).toEqual([
      'invalid-full-year',
      'invalid-long-author',
      'missing-citekey',
      'invalid-many-author-missing-plus',
    ]);
    expect(selectItemsForCollection(citekeyItems, collections, 'nonstandard-citekey').map(selectedItem => selectedItem.id)).toEqual([
      'invalid-full-year',
      'invalid-long-author',
      'missing-citekey',
      'invalid-many-author-missing-plus',
    ]);
  });
});
