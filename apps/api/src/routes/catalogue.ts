/**
 * Catalogue routes — serves the static game data (assets, moves, oracles,
 * foes, delve tables, and the settlement-builder cultures).
 *
 * These are read-only and publicly accessible — no auth required.
 * The data is loaded once at startup and cached in memory for the lifetime
 * of the process. Heavy caching headers tell Nginx and the browser to cache
 * aggressively too; the ETag changes only when the data files change
 * (i.e. when a new version is deployed).
 *
 * Game data lives in apps/api/data/ and is bundled with this project.
 * Override the path with CATALOGUE_PATH in .env if needed.
 *
 * Which files feed each entry is driven by data/extensions.manifest.json —
 * generated at build time by scripts/gen-extensions-manifest.mjs from the
 * per-extension metadata in extensions/<id>/extension.json. Adding/removing an
 * expansion's content is a manifest change, not an edit here. (Only base core
 * content still lives under DATA_ROOT; delve/lodestar/yrt are self-contained
 * under extensions/<id>/. The manifest carries each entry's root.)
 */

import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { FastifyRequest, FastifyReply } from 'fastify';
import { readFile } from 'fs/promises';
import { createHash } from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Default: bundled data directory at apps/api/data/.
// __dirname = apps/api/src/routes/  →  ../.. = apps/api/
// Same relative depth from dist/routes/ after build.
// Override with CATALOGUE_PATH in .env for custom layouts.
const DATA_ROOT = process.env['CATALOGUE_PATH'] ?? path.resolve(__dirname, '../../data');

// Repo root — extensions/ live here (repo-relative). The whole repo is deployed
// (git clone, cwd = repo root), so extension content resolves at runtime.
// __dirname = apps/api/{src,dist}/routes/  →  ../../../.. = repo root.
const REPO_ROOT = path.resolve(__dirname, '../../../..');
/** Content root that still lives under DATA_ROOT (base core content only). */
const LEGACY_ROOT = 'apps/api/data';

/** Resolve a manifest `provides` path against its extension's repo-relative root. */
function resolveContent(root: string, rel: string): string {
  // The legacy data root honours the CATALOGUE_PATH override; everything else
  // (self-contained extensions/<id>/…) is repo-relative.
  const base = root === LEGACY_ROOT ? DATA_ROOT : path.join(REPO_ROOT, root);
  return path.join(base, rel);
}

// ---------------------------------------------------------------------------
// Load data files once at startup
// ---------------------------------------------------------------------------

interface CatalogueEntry {
  data: unknown;
  etag: string;
}

async function loadJson(filePath: string): Promise<unknown> {
  const raw = await readFile(filePath, 'utf-8');
  return JSON.parse(raw);
}

function makeEtag(data: unknown): string {
  return createHash('md5').update(JSON.stringify(data)).digest('hex').slice(0, 16);
}

/** One content type an extension can provide, keyed by the merged catalogue. */
type ProvidesType =
  | 'assets'
  | 'moves'
  | 'moveOverrides'
  | 'oracles'
  | 'foes'
  | 'foeOverrides'
  | 'delveTables'
  | 'cultures';

/** Per-category icon/tint/order a manifest entry declares. Mirrors
 *  `CategoryDef` in @ironledger/shared (kept local — the API doesn't import
 *  from shared). Forwarded verbatim in the public payload so the client can
 *  resolve move/oracle category icons. */
interface CategoryMeta {
  key: string;
  icon?: string;
  color?: string;
  order?: number;
}

interface ExtensionManifestEntry {
  id: string;
  name: string;
  description: string;
  defaultEnabled: boolean;
  order: number;
  /** Oracle keys this extension hides when enabled — carried through to the
   *  public /catalogue/extensions payload so the client can filter its picker. */
  suppressesOracles?: string[];
  /** Base-oracle-key → replacement-key rewrites applied while this extension is
   *  enabled (e.g. YRT's `region` → `yrtRegion`). Also carried through — the
   *  client hides the superseded base key from the picker via these. */
  supersedesOracles?: Record<string, string>;
  /** Culture-key → replacement-key rewrites applied while this extension is
   *  enabled (e.g. YRT's `elves` → `verdani`). Carried through — the client's
   *  settlement builder offers the replacement and markers resolve to it. */
  supersedesCultures?: Record<string, string>;
  /** Move/oracle categories this extension introduces (icon + tint + sort).
   *  Carried through to the public payload — the client resolves every
   *  category icon from these (see extensionCategories.svelte.ts). */
  moveCategories?: CategoryMeta[];
  oracleCategories?: CategoryMeta[];
  /** Optional pointer to this extension's reference wiki / documentation.
   *  Carried through to the public payload — the Hamburger → Info submenu
   *  renders one item per enabled extension that declares this. */
  infoLink?: { label: string; url: string };
  /** Fields this extension declares (party, character or global scope), and
   *  the heading over them on the sheet. Carried through as declared
   *  (gen-extensions-manifest checks them); the shape is CharacterFieldDef in
   *  @ironledger/shared, kept loose here. */
  fields?: Array<Record<string, unknown>>;
  fieldsHeading?: string | false;
  /** Rules it adds to the change pipeline, and those it replaces
   *  (docs/extensions.md → Rules); checked by gen-extensions-manifest. */
  rules?: Array<Record<string, unknown>>;
  supersedesRules?: string[];
  /** Repo-relative content root (e.g. `apps/api/data` or `extensions/yrt`). */
  root: string;
  /** Content files this extension provides, relative to `root`. */
  provides?: Partial<Record<ProvidesType, string[]>>;
}

interface ExtensionsManifest {
  extensions: ExtensionManifestEntry[];
}

/** Public shape of one extension in the `/catalogue/extensions` payload. */
export interface PublicExtension {
  id: string;
  name: string;
  description: string;
  defaultEnabled: boolean;
  order: number;
  suppressesOracles?: string[];
  supersedesOracles?: Record<string, string>;
  supersedesCultures?: Record<string, string>;
  moveCategories?: CategoryMeta[];
  oracleCategories?: CategoryMeta[];
  infoLink?: { label: string; url: string };
  fields?: Array<Record<string, unknown>>;
  fieldsHeading?: string | false;
  /** Rules it adds to the change pipeline, and those it replaces
   *  (docs/extensions.md → Rules); checked by gen-extensions-manifest. */
  rules?: Array<Record<string, unknown>>;
  supersedesRules?: string[];
}

/**
 * Project a manifest entry down to its public payload — metadata only, with the
 * file lists (`provides`, `root`) dropped. This is the API↔client contract for
 * the extension registry: the web app resolves expansion toggles, source
 * labels, AND every move/oracle category icon from this shape
 * (extensionCategories.svelte.ts) and hides superseded oracles from the picker
 * via `supersedesOracles`. Any field the client reads MUST be forwarded here — a
 * dropped `moveCategories`/`oracleCategories` silently collapses every category
 * to its generic fallback icon, and a dropped `supersedesOracles` lets a
 * superseded base oracle (e.g. the Ironlands Region) leak back into the picker
 * beside its replacement. Guarded by tests/unit/publicExtension.test.ts.
 */
export function toPublicExtension(e: ExtensionManifestEntry): PublicExtension {
  return {
    id: e.id,
    name: e.name,
    description: e.description,
    defaultEnabled: e.defaultEnabled,
    order: e.order,
    ...(e.suppressesOracles?.length ? { suppressesOracles: e.suppressesOracles } : {}),
    ...(e.supersedesOracles && Object.keys(e.supersedesOracles).length
      ? { supersedesOracles: e.supersedesOracles }
      : {}),
    ...(e.supersedesCultures && Object.keys(e.supersedesCultures).length
      ? { supersedesCultures: e.supersedesCultures }
      : {}),
    ...(e.moveCategories?.length ? { moveCategories: e.moveCategories } : {}),
    ...(e.oracleCategories?.length ? { oracleCategories: e.oracleCategories } : {}),
    ...(e.infoLink ? { infoLink: e.infoLink } : {}),
    // The sheet, New Character and conditions read these; without them a
    // YRT character loses its Touched level and the Touched assets' gate.
    ...(e.fields?.length ? { fields: e.fields } : {}),
    ...(e.fieldsHeading !== undefined ? { fieldsHeading: e.fieldsHeading } : {}),
    ...(e.rules?.length ? { rules: e.rules } : {}),
    ...(e.supersedesRules?.length ? { supersedesRules: e.supersedesRules } : {}),
  };
}

/**
 * An asset's field that refers to a global field (`{ "field": "mana",
 * "position": "bottom" }`) becomes the whole field: the declaration in
 * extension.json (type, label, range, default, icon, writable) with the
 * asset's own placement, and
 * `global: true`, which the app reads as "one shared value per character".
 * gen-extensions-manifest checks that every reference names a declared
 * global field. Fields of the asset's own pass through as they are.
 */
export function resolveAssetFields(
  asset: unknown,
  globalFields: Map<string, Record<string, unknown>>,
): unknown {
  const a = asset as { customFields?: Array<Record<string, unknown>> };
  if (!a.customFields?.some((cf) => typeof cf.field === 'string')) return asset;
  return {
    ...a,
    customFields: a.customFields.map((cf) => {
      if (typeof cf.field !== 'string') return cf;
      const g = globalFields.get(cf.field);
      if (!g) return cf;
      const { field: _field, ...placement } = cf;
      const { scope: _scope, ...decl } = g;
      return {
        ...decl,
        // A counter's default as a number, as an asset's own counters have it.
        ...(decl.type === 'counter' ? { default: Number(decl.default ?? 0) } : {}),
        ...placement,
        global: true,
      };
    }),
  };
}

/** `delve/delve-theme-features.json` → `themeFeatures`. */
function delveKey(rel: string): string {
  return path
    .basename(rel, '.json')
    .replace(/^delve-/, '')
    .replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
}

async function loadCatalogue(): Promise<{
  assets: CatalogueEntry;
  moves: CatalogueEntry;
  oracles: CatalogueEntry;
  foes: CatalogueEntry;
  delve: CatalogueEntry;
  cultures: CatalogueEntry;
  extensions: CatalogueEntry;
}> {
  // The manifest (generated by scripts/gen-extensions-manifest.mjs) is the
  // single source of truth for which files feed each catalogue entry. Each
  // extension declares a repo-relative `root`; only base still lives under
  // DATA_ROOT, self-contained extensions (delve/lodestar/yrt) under extensions/<id>/.
  const manifest = (await loadJson(
    path.join(DATA_ROOT, 'extensions.manifest.json'),
  )) as ExtensionsManifest;
  const extensions = [...manifest.extensions].sort((a, b) => a.order - b.order);

  /** {root, rel} for a content type across every extension, in extension order. */
  const filesFor = (type: ProvidesType): Array<{ root: string; rel: string }> =>
    extensions.flatMap((e) => (e.provides?.[type] ?? []).map((rel) => ({ root: e.root, rel })));
  /** Load every file for a content type, resolving each against its root. */
  const loadAll = (type: ProvidesType): Promise<unknown[]> =>
    Promise.all(filesFor(type).map(({ root, rel }) => loadJson(resolveContent(root, rel))));

  // Assets — merge each file's assets + rarities.
  const assetData = (await loadAll('assets')) as Array<{
    assets: unknown[];
    rarities?: unknown[];
  }>;
  const globalFields = new Map(
    extensions.flatMap((e) =>
      (e.fields ?? []).filter((f) => f.scope === 'global').map((f) => [String(f.id), f] as const),
    ),
  );
  const allAssets = {
    assets: assetData.flatMap((f) => f.assets).map((a) => resolveAssetFields(a, globalFields)),
    rarities: assetData.flatMap((f) => f.rarities ?? []),
  };

  // Moves — flatten each file's moves; each moveOverrides file carries one
  // expansion's present/absent patches against the base move catalogue
  // (mirrors the foe override mechanism below).
  const moveData = (await loadAll('moves')) as Array<{ moves: unknown[] }>;
  const allMoves = {
    moves: moveData.flatMap((f) => f.moves),
    overrides: await loadAll('moveOverrides'),
  };

  // Oracles — one table per file.
  const allOracles = { oracles: await loadAll('oracles') };

  // Foes — merge foe lists; each foeOverrides file carries one expansion's
  // present/absent, addendum, name and scale patches against the base foe
  // catalogue.
  const foeData = (await loadAll('foes')) as Array<{ foes: unknown[] }>;
  const allFoes = {
    foes: foeData.flatMap((f) => f.foes),
    overrides: await loadAll('foeOverrides'),
  };

  // Delve theme/domain tables — a keyed object, one key per file.
  const delveFiles = filesFor('delveTables');
  const delveTables = await Promise.all(
    delveFiles.map(({ root, rel }) => loadJson(resolveContent(root, rel))),
  );
  const allDelve = Object.fromEntries(
    delveFiles.map(({ rel }, i) => [delveKey(rel), delveTables[i]]),
  );

  // Cultures — one per file, tagged with the extension that provides it so
  // the client can offer only enabled ones (and apply supersedesCultures).
  const allCultures = {
    cultures: (
      await Promise.all(
        extensions.flatMap((e) =>
          (e.provides?.cultures ?? []).map(async (rel) => ({
            ...((await loadJson(resolveContent(e.root, rel))) as Record<string, unknown>),
            source: e.id,
          })),
        ),
      )
    ).flat(),
  };

  return {
    assets: { data: allAssets, etag: makeEtag(allAssets) },
    moves: { data: allMoves, etag: makeEtag(allMoves) },
    oracles: { data: allOracles, etag: makeEtag(allOracles) },
    foes: { data: allFoes, etag: makeEtag(allFoes) },
    delve: { data: allDelve, etag: makeEtag(allDelve) },
    cultures: { data: allCultures, etag: makeEtag(allCultures) },
    // Public extension registry — metadata only (drop the file lists). Drives
    // the client's dynamic expansion toggles + source labels.
    extensions: (() => {
      const list = extensions.map(toPublicExtension);
      return { data: list, etag: makeEtag(list) };
    })(),
  };
}

// ---------------------------------------------------------------------------
// Route plugin
// ---------------------------------------------------------------------------

export const catalogueRoutes: FastifyPluginAsyncZod = async (server) => {
  // Load once when the plugin registers
  const catalogue = await loadCatalogue();

  function sendCatalogueItem(
    entry: CatalogueEntry,
    req: FastifyRequest,
    reply: FastifyReply,
  ): void {
    // Return 304 Not Modified if the client already has this version
    if (req.headers['if-none-match'] === entry.etag) {
      reply.status(304).send();
      return;
    }

    // Production: the browser may keep a copy but must ask before each use;
    // an unchanged catalogue costs a 304. Never a max-age: content changes
    // shape with a deploy, and new code reading the old shape breaks (an
    // hour's cached `/extensions` from before fields were renamed left the
    // sheet's Details tab blank).
    reply
      .header('ETag', entry.etag)
      .header('Cache-Control', process.env.NODE_ENV === 'production' ? 'no-cache' : 'no-store')
      .status(200)
      .send(entry.data);
  }

  server.get('/assets', (req, reply) => sendCatalogueItem(catalogue.assets, req, reply));
  server.get('/moves', (req, reply) => sendCatalogueItem(catalogue.moves, req, reply));
  server.get('/oracles', (req, reply) => sendCatalogueItem(catalogue.oracles, req, reply));
  server.get('/foes', (req, reply) => sendCatalogueItem(catalogue.foes, req, reply));
  server.get('/delve', (req, reply) => sendCatalogueItem(catalogue.delve, req, reply));
  server.get('/cultures', (req, reply) => sendCatalogueItem(catalogue.cultures, req, reply));
  server.get('/extensions', (req, reply) => sendCatalogueItem(catalogue.extensions, req, reply));
};
