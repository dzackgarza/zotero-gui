import schema from './bbtExtraCreatorLabels.json' with { type: 'json' };

const labels = new Map(Object.entries(schema.creatorLabels));
const primary = new Map(Object.entries(schema.primaryCreator));
export function bbtPrimaryCreator(itemType: string): string {
  return primary.get(itemType) ?? '';
}
const patterns = [
  /^{:(?<key>[^:]+)(?<assign>:)\s*(?<value>[^}]+)}$/i,
  /^(?:(?<tex>(bib(la)?)?tex\.)|(?<csl>csl\.))?"(?<key>[^"]+)"\s*(?<assign>[:=])\s*(?<value>[\S\s]*)/i,
  /^(?:(?<tex>(bib(la)?)?tex\.)|(?<csl>csl\.))?(?<key>[^:=]+)\s*(?<assign>[:=])\s*(?<value>[\S\s]*)/i,
];

function extraCreatorField(line: string): [string[], string] | undefined {
  const groups = patterns.map(pattern => line.match(pattern)).find(match => match !== null)?.groups;
  if (groups === undefined || groups.tex !== undefined || groups.csl !== undefined || groups.assign !== ':') { return undefined; }
  const roles = labels.get(groups.key.toLowerCase().replace(/[^a-z]/g, ''));
  return roles === undefined ? undefined : [roles, groups.value.trim()];
}

function appendRole(fields: Map<string, string[]>, role: string, value: string): void {
  fields.set(role, [...(fields.get(role) ?? []), value]);
}

export function bbtExtraCreators(extra: string | undefined): { creatorType: string; name: string }[] {
  const csl = new Map<string, string[]>();
  const zotero = new Map<string, string[]>();
  for (const line of (extra ?? '').split('\n')) {
    const field = extraCreatorField(line);
    if (field === undefined) { continue; }
    const [[cslRole, zoteroRole], value] = field;
    appendRole(csl, cslRole, value);
    appendRole(zotero, zoteroRole, value);
  }
  for (const [role, values] of zotero) {
    csl.set(role, [...values, ...(csl.get(role) ?? []).slice(values.length)]);
  }
  return [...csl].flatMap(([creatorType, values]) => values
    .filter(value => value.split(/\s*\|\|\s*/).length !== 2)
    .map(name => ({ creatorType, name })));
}
