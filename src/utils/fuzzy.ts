import * as CSL from 'citeproc';
import fold2ascii from 'fold-to-ascii';
import { Fzf } from 'fzf';
import { transliterate } from 'transliteration';
import { ZoteroItem, AdvancedSearchSettings, Creator } from '../types';
import { bbtExtraCreators, bbtExtraDate, bbtPrimaryCreator } from './bbtExtraCreators';

const BBT_UNSAFE_CITEKEY_CHARS = /["#%'(),={}~\s]/g;

type CreatorBucket = 'author' | 'editor' | 'translator' | 'collaborator';
function bbtTransliterate(value: string): string {
  return fold2ascii.foldMaintaining(transliterate(value, { unknown: '' }));
}

function stripCreatorName(value: string): string {
  return value.replace(/^"(.*)"$/, '$1');
}

function bbtFamilyName(creator: Creator): string {
  const name = {
    family: stripCreatorName(creator.lastName),
    given: stripCreatorName(creator.firstName),
  };
  CSL.parseParticles(name);
  return bbtTransliterate(name.family);
}

function bbtCreatorBucket(creatorType: string, primaryCreator: string): CreatorBucket {
  if (creatorType === 'editor' || creatorType === 'serieseditor') { return 'editor'; }
  if (creatorType === 'translator') return 'translator';
  if (creatorType === primaryCreator) { return 'author'; }
  return 'collaborator';
}

function bbtAuthors(item: ZoteroItem): string[] {
  const buckets: Record<CreatorBucket, string[]> = {
    author: [],
    editor: [],
    translator: [],
    collaborator: [],
  };

  const primaryCreator = bbtPrimaryCreator(item.itemType);
  for (const creator of item.creators) {
    const name = bbtFamilyName(creator);
    if (!name) { continue; }
    buckets[bbtCreatorBucket(creator.creatorType, primaryCreator)].push(name);
  }

  for (const creator of bbtExtraCreators(item.extra)) {
    const name = bbtTransliterate(creator.name);
    if (!name) { continue; }
    buckets[bbtCreatorBucket(creator.creatorType, primaryCreator)].push(name);
  }

  for (const bucket of ['author', 'editor', 'translator', 'collaborator'] as const) {
    if (buckets[bucket].length > 0) return buckets[bucket];
  }

  return [];
}

function bbtAuthorsAlpha(item: ZoteroItem): string {
  const authors = bbtAuthors(item);

  switch (authors.length) {
    case 0:
      return '';
    case 1:
      return authors[0].substring(0, 3);
    case 2:
    case 3:
    case 4:
      return authors.map(author => author.substring(0, 1)).join('');
    default:
      return `${authors.slice(0, 3).map(author => author.substring(0, 1)).join('')}+`;
  }
}

function bbtCleanCitekey(value: string): string {
  return value.replace(BBT_UNSAFE_CITEKEY_CHARS, '').trim();
}

function bbtYearSubstring(item: ZoteroItem): string {
  const date = item.date !== undefined && item.date.length > 0 ? item.date : bbtExtraDate(item.extra);
  if (date === undefined) { return ''; }
  const match = date.match(/\d{4}/);
  if (match === null) return '';
  return match[0].slice(2, 6);
}
export function getStandardCitekey(item: ZoteroItem): string {
  return bbtCleanCitekey(`${bbtAuthorsAlpha(item)}${bbtYearSubstring(item)}`);
}

export interface ZoteroSearchDocument {
  item: ZoteroItem;
  title?: string;
  creators_compact: string;
  creators: string;
  publicationTitle: string;
  date: string;
  citekey: string;
  itemType: string;
  volume: string;
  issue: string;
  pages: string;
  publisher: string;
  place: string;
  doi: string;
  url: string;
  isbn: string;
  issn: string;
  accessDate: string;
  language: string;
  abstractNote: string;
  tags: string;
  notes: string;
  dateAdded: string;
  dateModified: string;
  extra: string;
  rights: string;
  archive: string;
  archiveLocation: string;
  callNumber: string;
}

type ZoteroSearchKey = Exclude<keyof ZoteroSearchDocument, 'item'>;

const SEARCH_DOCUMENT_KEYS = new Set<ZoteroSearchKey>([
  'title',
  'creators_compact',
  'creators',
  'publicationTitle',
  'date',
  'citekey',
  'itemType',
  'volume',
  'issue',
  'pages',
  'publisher',
  'place',
  'doi',
  'url',
  'isbn',
  'issn',
  'accessDate',
  'language',
  'abstractNote',
  'tags',
  'notes',
  'dateAdded',
  'dateModified',
  'extra',
  'rights',
  'archive',
  'archiveLocation',
  'callNumber',
]);
export const PALETTE_SEARCH_KEYS = [
  'title',
  'creators_compact',
  'publicationTitle',
  'date',
  'citekey',
] as const;
export const DEFAULT_SEARCH_FIELDS: ReadonlySet<string> = new Set(PALETTE_SEARCH_KEYS);

function optionalSearchFieldText(value: string | undefined): string {
  if (value === undefined) return '';
  return value;
}

export function buildZoteroSearchDocuments(items: ZoteroItem[]): ZoteroSearchDocument[] {
  return items.map(item => ({
    item,
    title: item.title,
    creators_compact: creatorsSearchText(item.creators),
    creators: formatCreatorsFull(item.creators),
    publicationTitle: optionalSearchFieldText(item.publicationTitle),
    date: optionalSearchFieldText(item.date),
    citekey: optionalSearchFieldText(item.citekey),
    itemType: item.itemType,
    volume: optionalSearchFieldText(item.volume),
    issue: optionalSearchFieldText(item.issue),
    pages: optionalSearchFieldText(item.pages),
    publisher: optionalSearchFieldText(item.publisher),
    place: optionalSearchFieldText(item.place),
    doi: optionalSearchFieldText(item.doi),
    url: optionalSearchFieldText(item.url),
    isbn: optionalSearchFieldText(item.isbn),
    issn: optionalSearchFieldText(item.issn),
    accessDate: optionalSearchFieldText(item.accessDate),
    language: optionalSearchFieldText(item.language),
    abstractNote: optionalSearchFieldText(item.abstractNote),
    tags: item.tags.join(' '),
    notes: item.notes.map(note => note.note).join(' '),
    dateAdded: item.dateAdded,
    dateModified: item.dateModified,
    extra: optionalSearchFieldText(item.extra),
    rights: optionalSearchFieldText(item.rights),
    archive: optionalSearchFieldText(item.archive),
    archiveLocation: optionalSearchFieldText(item.archiveLocation),
    callNumber: optionalSearchFieldText(item.callNumber),
  }));
}

function enabledSearchKeys(settings: AdvancedSearchSettings): string[] {
  return Object.entries(settings.searchFields)
    .filter(([, enabled]) => enabled)
    .map(([key]) => key);
}

function searchKey(value: string): ZoteroSearchKey {
  if (SEARCH_DOCUMENT_KEYS.has(value as ZoteroSearchKey)) return value as ZoteroSearchKey;
  throw new Error(`Unsupported Zotero search field: ${value}`);
}

function searchText(document: ZoteroSearchDocument, keys: ZoteroSearchKey[]): string {
  return keys
    .map(key => document[key])
    .filter((value): value is string => value !== undefined)
    .join(' ');
}

function rankDocuments(
  documents: ZoteroSearchDocument[],
  query: string,
  keys: ZoteroSearchKey[],
  settings: AdvancedSearchSettings,
): ZoteroSearchDocument[] {
  const trimmedQuery = query.trim();
  if (trimmedQuery.length === 0) return documents;
  if (keys.length === 0) return [];

  const fzf = new Fzf(documents, {
    selector: document => searchText(document, keys),
    casing: settings.matchCase ? 'case-sensitive' : 'case-insensitive',
    normalize: true,
  });
  const tokens = trimmedQuery.split(/\s+/).filter(Boolean);
  const matchesByToken = tokens.map(token => new Set(fzf.find(token).map(result => result.item.item.id)));
  const matchesItem = settings.matchType === 'any'
    ? (id: string): boolean => matchesByToken.some(ids => ids.has(id))
    : (id: string): boolean => matchesByToken.every(ids => ids.has(id));

  return documents.filter(document => matchesItem(document.item.id));
}

export function rankZoteroSearchDocumentsForPalette(
  documents: ZoteroSearchDocument[],
  query: string,
): ZoteroSearchDocument[] {
  const trimmedQuery = query.trim();
  if (trimmedQuery.length === 0) return documents;

  const keys = PALETTE_SEARCH_KEYS.map(searchKey);
  const fzf = new Fzf(documents, {
    selector: document => searchText(document, keys),
    casing: 'case-insensitive',
    normalize: true,
  });

  return fzf.find(trimmedQuery).map(result => result.item);
}

export function filterZoteroItems(
  items: ZoteroItem[],
  settings: AdvancedSearchSettings,
): ZoteroItem[] {
  if (settings.query.trim().length === 0) return items;

  const keys = enabledSearchKeys(settings);
  if (keys.length === 0) return [];

  return rankDocuments(
    buildZoteroSearchDocuments(items),
    settings.query,
    keys.map(searchKey),
    settings,
  ).map(document => document.item);
}
export function formatCreatorsCompact(creators: { firstName: string; lastName: string }[]): string {
  if (creators.length === 0) return '—';
  if (creators.length === 1) return creators[0].lastName;
  if (creators.length === 2) return `${creators[0].lastName} & ${creators[1].lastName}`;
  return `${creators[0].lastName} et al.`;
}

export function formatCreatorsFull(creators: { firstName: string; lastName: string; creatorType: string }[]): string {
  if (creators.length === 0) return 'No Authors';
  return creators
    .map(c => `${c.lastName}, ${c.firstName} (${c.creatorType})`)
    .join('; ');
}
export function creatorsSearchText(creators: { firstName: string; lastName: string }[]): string {
  return creators
    .flatMap(creator => [creator.firstName, creator.lastName])
    .filter(name => name.length > 0)
    .join(' ');
}
