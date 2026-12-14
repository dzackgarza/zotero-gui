import schema from './bbtExtraCreatorLabels.json' with { type: 'json' };

const labels = new Map(Object.entries(schema.creatorLabels));
const primary = new Map(Object.entries(schema.primaryCreator));
export function bbtPrimaryCreator(itemType: string): string {
  const creator = primary.get(itemType);
  return creator === undefined ? '' : creator;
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
  const previous = fields.get(role);
  if (previous === undefined) {
    fields.set(role, [value]);
  } else {
    previous.push(value);
  }
}

export function bbtExtraCreators(extra: string | undefined): { creatorType: string; name: string }[] {
  const csl = new Map<string, string[]>();
  const zotero = new Map<string, string[]>();
  if (extra === undefined) { return []; }
  for (const line of extra.split('\n')) {
    const field = extraCreatorField(line);
    if (field === undefined) { continue; }
    const [[cslRole, zoteroRole], value] = field;
    appendRole(csl, cslRole, value);
    appendRole(zotero, zoteroRole, value);
  }
  for (const [role, values] of zotero) {
    const previous = csl.get(role);
    csl.set(role, previous === undefined ? values : [...values, ...previous.slice(values.length)]);
  }
  return [...csl].flatMap(([creatorType, values]) => values
    .filter(value => value.split(/\s*\|\|\s*/).length !== 2)
    .map(name => ({ creatorType, name })));
}
