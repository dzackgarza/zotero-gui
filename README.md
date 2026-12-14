# Zotero GUI

[Architecture map](ARCHITECTURE.md) — implemented subsystems, source references, diagrams and machine-readable model.

A local web application for viewing your Zotero libraries and resolving/importing research papers directly to Zotero using custom resolver plugins.

## Prerequisites

- **Node.js**: Exactly `25.8.2`; the server uses `node:sqlite`.
- **Bun**: Used for dependency installation and local quality gates.
- **Zotero**: A local Zotero installation with the `zotero-local-write-api` plugin installed and reachable at the configured write endpoint.

## Installation

Install the dependencies:

```bash
bun install
```

## Usage

Start both the API backend and Vite frontend concurrently:

```bash
just dev
```

Open your browser and navigate to `http://localhost:3000` to interact with the GUI.

To run the API server by itself for debugging:

- API server: `just api` (starts on port 3001)

After dependency changes, restart the frontend with `just dev` and hard-reload the browser tab.
The frontend implementation runs Vite with forced dependency optimization so stale `/node_modules/.vite/deps/` URLs are regenerated instead of reusing an outdated optimizer cache.
Use `just diagnostic-live-vite-deps` against the running frontend to verify that the current server is serving every optimized dependency recorded by Vite.

### Compare citation-key variants

Under **Views**, choose **Citation Key Families** and select a base key. The table
shows the active records in that family; the usual search, sorting, and item
inspector remain available. A family contains at least two records whose keys
match the library's metadata-derived Better BibTeX formula, either exactly or
with an alphabetic disambiguation suffix (case-insensitive, including aa, ab,
and longer suffixes).
This is a candidate comparison, not a duplicate or merge decision. The
**Nonstandard Citation Key** view shows missing keys and keys that do not match
the convention, including custom or historical assignments. A matching key
cannot by itself establish whether it was automatically generated or assigned
manually; matching manual assignments remain candidates.

The creator inputs include unprefixed literal name fields in Zotero Extra, as
recognized by [Better BibTeX 9.0.77](https://github.com/retorquere/zotero-better-bibtex/blob/a43de5246abae08ede6da6bc409323f18d8f0723/content/extra.ts). The local creator-label projection follows its [Zotero/CSL field mapping](https://github.com/retorquere/zotero-better-bibtex/blob/a43de5246abae08ede6da6bc409323f18d8f0723/content/item-schema.ts) and [formatter](https://github.com/retorquere/zotero-better-bibtex/blob/a43de5246abae08ede6da6bc409323f18d8f0723/content/key-manager/formatter.ts); explicit TeX and CSL overrides are not creator metadata for that formatter.

## Configuration

- `zotero-gui.config.json` is required at startup and must contain the server port, immutable Zotero DB URI, Zotero storage directory, resolver manifest path, resolver execution limits, and Zotero write endpoint.
- Resolver plugins are configured in `resolver-plugins.json` and defined in the `resolver-plugins/` directory.

## License

MIT
