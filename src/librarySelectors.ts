import type { AdvancedSearchSettings, Attachment, Collection, ZoteroItem } from './types';
import { filterZoteroItems, formatCreatorsCompact, getStandardCitekey } from './utils/fuzzy';

export type SortKey = keyof ZoteroItem | 'creators_compact';

export interface VisibleLibraryItemsInput {
  items: ZoteroItem[];
  collections: Collection[];
  selectedCollectionId: string;
  selectedTag: string | null;
  searchSettings: AdvancedSearchSettings;
  citationKeyBase?: string;
}

export function activeLibraryItems(items: ZoteroItem[]): ZoteroItem[] {
  return items.filter(item => !item.inTrash);
}

export function collectionDescendantIds(collections: Collection[], collectionId: string): Set<string> {
  const descendants = new Set<string>();
  const pending = [collectionId];

  while (pending.length > 0) {
    const parentId = pending.pop();
    if (!parentId) {
      throw new Error('Collection traversal reached an empty collection id');
    }

    const children = collections.filter(
      collection => collection.kind === 'real' && collection.parentId === parentId,
    );
    children.forEach(child => {
      if (descendants.has(child.id)) {
        throw new Error(`Collection cycle detected at ${child.id}`);
      }
      descendants.add(child.id);
      pending.push(child.id);
    });
  }

  return descendants;
}

export function collectionAndDescendantIds(collections: Collection[], collectionId: string): Set<string> {
  return new Set([collectionId, ...collectionDescendantIds(collections, collectionId)]);
}

export function itemIsInCollectionTree(
  item: ZoteroItem,
  collections: Collection[],
  collectionId: string,
): boolean {
  const collectionIds = collectionAndDescendantIds(collections, collectionId);
  return item.collections.some(itemCollectionId => collectionIds.has(itemCollectionId));
}

export function duplicateItems(items: ZoteroItem[]): ZoteroItem[] {
  const active = activeLibraryItems(items);
  const titleCounts = new Map<string, number>();

  active.forEach(item => {
    if (item.title === undefined) return;
    const normalizedTitle = item.title.trim().toLowerCase();
    const currentCount = titleCounts.get(normalizedTitle);
    if (currentCount === undefined) {
      titleCounts.set(normalizedTitle, 1);
      return;
    }
    titleCounts.set(normalizedTitle, currentCount + 1);
  });

  return active.filter(item => {
    if (item.title === undefined) return false;
    const count = titleCounts.get(item.title.trim().toLowerCase());
    if (count === undefined) {
      throw new Error(`Missing duplicate count for item ${item.id}`);
    }
    return count > 1;
  });
}

function attachmentHasPdf(attachment: Attachment): boolean {
  if (attachment.path !== undefined && attachment.path.toLowerCase().endsWith('.pdf')) return true;
  if (attachment.title !== undefined && attachment.title.toLowerCase().includes('.pdf')) return true;
  return attachment.mimeType === 'application/pdf';
}

export function itemsWithoutPdf(items: ZoteroItem[]): ZoteroItem[] {
  return activeLibraryItems(items).filter(item => {
    const hasPdf = item.attachments.some(attachmentHasPdf);
    return !hasPdf;
  });
}

function attachmentHasExtraction(attachment: Attachment): boolean {
  if (attachment.title !== undefined && attachment.title.toLowerCase().includes('extracted.md')) return true;
  return attachment.path !== undefined && attachment.path.toLowerCase().includes('extracted.md');
}

export function itemsWithoutExtraction(items: ZoteroItem[]): ZoteroItem[] {
  return activeLibraryItems(items).filter(item => {
    const hasExtraction = item.attachments.some(attachmentHasExtraction);
    return !hasExtraction;
  });
}

function matchingCitationKeyBase(item: ZoteroItem): string | undefined {
  const base = getStandardCitekey(item).toLowerCase().trim();
  const key = item.citekey?.toLowerCase().trim();
  if (base.length === 0 || key === undefined || key.length === 0 || !key.startsWith(base)) {
    return undefined;
  }
  const suffix = key.slice(base.length);
  return suffix === '' || /^[a-z]+$/.test(suffix) ? base : undefined;
}

export function nonstandardCitekeyItems(items: ZoteroItem[]): ZoteroItem[] {
  return activeLibraryItems(items).filter(item => matchingCitationKeyBase(item) === undefined);
}

export function citationKeyFamilies(items: ZoteroItem[]): Map<string, ZoteroItem[]> {
  const families = new Map<string, ZoteroItem[]>();
  for (const item of activeLibraryItems(items)) {
    const base = matchingCitationKeyBase(item);
    if (base === undefined) {
      continue;
    }
    const family = families.get(base);
    if (family === undefined) {
      families.set(base, [item]);
    } else {
      family.push(item);
    }
  }
  return new Map([...families].filter(([, members]) => members.length > 1)
    .sort(([left], [right]) => left.localeCompare(right)));
}

function citationKeyFamilyItems(items: ZoteroItem[], citationKeyBase?: string): ZoteroItem[] {
  return [...citationKeyFamilies(items)]
    .filter(([base]) => citationKeyBase === undefined || base === citationKeyBase)
    .flatMap(([, members]) => members);
}

export function selectItemsForCollection(
  items: ZoteroItem[],
  collections: Collection[],
  collectionId: string,
  citationKeyBase?: string,
): ZoteroItem[] {
  switch (collectionId) {
    case 'all':
      return activeLibraryItems(items);
    case 'duplicates':
      return duplicateItems(items);
    case 'no-pdf':
      return itemsWithoutPdf(items);
    case 'no-extraction':
      return itemsWithoutExtraction(items);
    case 'nonstandard-citekey':
      return nonstandardCitekeyItems(items);
    case 'citekey-families':
      return citationKeyFamilyItems(items, citationKeyBase);
    default:
      if (!collections.some(collection => collection.id === collectionId)) {
        throw new Error(`Unknown library view or collection id: ${collectionId}`);
      }
      return activeLibraryItems(items).filter(item =>
        itemIsInCollectionTree(item, collections, collectionId)
      );
  }
}

export function countItemsForCollection(
  items: ZoteroItem[],
  collections: Collection[],
  collectionId: string,
): number {
  return selectItemsForCollection(items, collections, collectionId).length;
}

export function selectTagCloud(items: ZoteroItem[], limit: number): [string, number][] {
  const tagCounts = new Map<string, number>();

  activeLibraryItems(items).forEach(item => {
    item.tags.forEach(tag => {
      const currentCount = tagCounts.get(tag);
      if (currentCount === undefined) {
        tagCounts.set(tag, 1);
        return;
      }
      tagCounts.set(tag, currentCount + 1);
    });
  });

  return Array.from(tagCounts.entries())
    .sort((left, right) => right[1] - left[1])
    .slice(0, limit);
}

export function sortableValue(item: ZoteroItem, sortKey: SortKey): string {
  if (sortKey === 'creators_compact') {
    return formatCreatorsCompact(item.creators).toLowerCase();
  }

  const value = item[sortKey];
  if (Array.isArray(value)) {
    return value
      .map(entry => typeof entry === 'string' ? entry : JSON.stringify(entry))
      .join(' ')
      .toLowerCase();
  }

  if (typeof value === 'boolean') {
    return value ? '1' : '0';
  }

  if (value === undefined) return '';
  if (value === null) return '';
  return String(value).toLowerCase();
}

export function selectVisibleLibraryItems({
  items,
  collections,
  selectedCollectionId,
  selectedTag,
  searchSettings,
  citationKeyBase,
}: VisibleLibraryItemsInput): ZoteroItem[] {
  const selectedItems = selectItemsForCollection(items, collections, selectedCollectionId, citationKeyBase);
  let tagFilteredItems = selectedItems;
  if (selectedTag !== null) {
    tagFilteredItems = selectedItems.filter(item => item.tags.includes(selectedTag));
  }
  return filterZoteroItems(tagFilteredItems, searchSettings);
}
