// Copies notes from the vault into src/content/notes/, copies images into
// public/vault-assets/, and builds src/data/{graph.json,notes-index.json}.
//
// Usage: node scripts/sync-vault.mjs
//
// The vault path is resolved relative to this script's location (../../NUPAX_QUAL
// from inside the site project). Override with the VAULT env var.

import { promises as fs, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_ROOT = path.resolve(__dirname, '..');

// Pick the first vault path that exists. fetch-vault.mjs is responsible for
// making sure one of these is present on disk.
const VAULT_CANDIDATES = [
  process.env.VAULT && path.resolve(process.env.VAULT),
  path.resolve(SITE_ROOT, '..', 'NUPAX_QUAL'),
  path.resolve(SITE_ROOT, '.vault'),
].filter(Boolean);

const VAULT = VAULT_CANDIDATES.find((p) => existsSync(p));
if (!VAULT) {
  console.error('[sync] no vault found. Tried:', VAULT_CANDIDATES);
  console.error('[sync] hint: run `npm run fetch-vault` first, or set $VAULT.');
  process.exit(1);
}

const MODULES = {
  THEORYSM: { label: 'Standard Model', color: '#60a5fa', order: 1 },
  NUCLEAR: { label: 'Nuclear', color: '#fb923c', order: 2 },
  DETECTORS: { label: 'Detectors', color: '#34d399', order: 3 },
  NEWPHYSICS: { label: 'Beyond SM', color: '#a78bfa', order: 4 },
  APPLICATIONS: { label: 'Applications', color: '#fbbf24', order: 5 },
};

const OUT_NOTES = path.join(SITE_ROOT, 'src/content/notes');
const OUT_ASSETS = path.join(SITE_ROOT, 'public/vault-assets');
const OUT_DATA = path.join(SITE_ROOT, 'src/data');

function slugify(s) {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function walk(dir, acc = []) {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return acc;
  }
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) await walk(full, acc);
    else acc.push(full);
  }
  return acc;
}

async function emptyDir(dir) {
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(dir, { recursive: true });
}

async function copyFile(src, dst) {
  await fs.mkdir(path.dirname(dst), { recursive: true });
  await fs.copyFile(src, dst);
}

// Parse [[Target|Display]] and [[Target#Heading]] -> Target
function parseWikilinkTarget(raw) {
  let t = raw.split('|')[0].trim();
  t = t.split('#')[0].trim();
  return t;
}

// Find wikilinks in markdown text, skipping fenced code blocks and inline code.
function* findWikilinks(md) {
  let i = 0;
  const n = md.length;
  while (i < n) {
    // Skip fenced code blocks
    if (md.startsWith('```', i)) {
      const end = md.indexOf('```', i + 3);
      i = end === -1 ? n : end + 3;
      continue;
    }
    // Skip inline code
    if (md[i] === '`') {
      const end = md.indexOf('`', i + 1);
      i = end === -1 ? n : end + 1;
      continue;
    }
    if (md.startsWith('[[', i)) {
      const close = md.indexOf(']]', i + 2);
      if (close === -1) {
        i += 2;
        continue;
      }
      const inner = md.slice(i + 2, close);
      const isEmbed = i > 0 && md[i - 1] === '!';
      yield { inner, embed: isEmbed };
      i = close + 2;
      continue;
    }
    i++;
  }
}

function titleFromFile(filename) {
  return path.basename(filename, '.md');
}

// First non-empty line of body (after stripping wikilinks/math markers) as a
// short summary for graph tooltips.
function summary(body) {
  const lines = body.split('\n');
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) continue;
    if (line.startsWith('![[')) continue;
    if (line.startsWith('![')) continue;
    if (line.startsWith('|')) continue;
    if (line.startsWith('$$')) continue;
    const clean = line
      .replace(/\$\$[^$]*\$\$/g, '')
      .replace(/\$[^$]*\$/g, '')
      .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, a, b) => b || a)
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1');
    if (clean.length < 4) continue;
    return clean.length > 220 ? clean.slice(0, 217) + '...' : clean;
  }
  return '';
}

async function main() {
  console.log(`[sync] vault: ${VAULT}`);
  console.log(`[sync] site:  ${SITE_ROOT}`);

  // 1. Wipe + recreate output dirs
  await emptyDir(OUT_NOTES);
  await emptyDir(OUT_ASSETS);
  await fs.mkdir(OUT_DATA, { recursive: true });

  // 2. Pass 1: discover notes, slugify, build slug map
  const notes = [];
  const slugCounts = new Map();

  for (const [mod, meta] of Object.entries(MODULES)) {
    const modDir = path.join(VAULT, mod);
    const files = (await walk(modDir)).filter((f) => f.endsWith('.md'));
    for (const file of files) {
      const rel = path.relative(modDir, file);
      const title = titleFromFile(file);
      let slug = slugify(title);
      const count = slugCounts.get(slug) ?? 0;
      slugCounts.set(slug, count + 1);
      if (count > 0) slug = `${slug}-${count + 1}`;
      notes.push({
        slug,
        title,
        module: mod,
        moduleLabel: meta.label,
        color: meta.color,
        rel,
        absPath: file,
      });
    }
  }

  console.log(`[sync] discovered ${notes.length} notes`);

  // Build a title -> slug map for wikilink resolution. Case-insensitive.
  const titleToSlug = new Map();
  for (const n of notes) titleToSlug.set(n.title.toLowerCase(), n.slug);

  // 3. Pass 2: read each note, extract links, copy to output
  const edges = []; // {source, target}
  const incoming = new Map(); // slug -> Set<slug>

  for (const note of notes) {
    const md = await fs.readFile(note.absPath, 'utf8');
    note.summary = summary(md);

    const outgoing = new Set();
    for (const { inner, embed } of findWikilinks(md)) {
      if (embed) continue; // image embeds don't count as graph edges
      const target = parseWikilinkTarget(inner);
      const targetSlug = titleToSlug.get(target.toLowerCase());
      if (targetSlug && targetSlug !== note.slug) outgoing.add(targetSlug);
    }
    note.outgoing = [...outgoing];
    for (const t of outgoing) {
      edges.push({ source: note.slug, target: t });
      if (!incoming.has(t)) incoming.set(t, new Set());
      incoming.get(t).add(note.slug);
    }

    // Copy file into module subfolder for content collection
    const dstRel = path.join(note.module, `${note.slug}.md`);
    const dst = path.join(OUT_NOTES, dstRel);
    // Inject a tiny frontmatter so the content collection has structured data.
    const frontmatter = [
      '---',
      `title: ${JSON.stringify(note.title)}`,
      `slug: ${JSON.stringify(note.slug)}`,
      `module: ${JSON.stringify(note.module)}`,
      `moduleLabel: ${JSON.stringify(note.moduleLabel)}`,
      `color: ${JSON.stringify(note.color)}`,
      `summary: ${JSON.stringify(note.summary)}`,
      '---',
      '',
    ].join('\n');
    await fs.mkdir(path.dirname(dst), { recursive: true });
    await fs.writeFile(dst, frontmatter + md);
  }

  // 4. Copy assets
  const vaultAssets = path.join(VAULT, 'assets');
  const assetFiles = await walk(vaultAssets);
  for (const src of assetFiles) {
    const rel = path.relative(vaultAssets, src);
    const dst = path.join(OUT_ASSETS, rel);
    await copyFile(src, dst);
  }
  console.log(`[sync] copied ${assetFiles.length} assets`);

  // 5. Graph + index data
  const graph = {
    nodes: notes.map((n) => ({
      id: n.slug,
      title: n.title,
      module: n.module,
      moduleLabel: n.moduleLabel,
      color: n.color,
      degree: (n.outgoing.length) + (incoming.get(n.slug)?.size ?? 0),
      summary: n.summary,
    })),
    links: edges,
  };

  // Sort nodes for stable output
  graph.nodes.sort((a, b) => a.id.localeCompare(b.id));
  graph.links.sort((a, b) =>
    a.source === b.source ? a.target.localeCompare(b.target) : a.source.localeCompare(b.source)
  );

  await fs.writeFile(
    path.join(OUT_DATA, 'graph.json'),
    JSON.stringify(graph, null, 2)
  );

  // Index: slug -> {title, module, backlinks, outgoing}
  const index = {};
  for (const n of notes) {
    index[n.slug] = {
      title: n.title,
      module: n.module,
      moduleLabel: n.moduleLabel,
      color: n.color,
      summary: n.summary,
      outgoing: n.outgoing,
      backlinks: [...(incoming.get(n.slug) ?? [])],
    };
  }
  await fs.writeFile(
    path.join(OUT_DATA, 'notes-index.json'),
    JSON.stringify(index, null, 2)
  );

  // 6. Stats
  const byModule = {};
  for (const n of notes) byModule[n.module] = (byModule[n.module] ?? 0) + 1;
  console.log('[sync] notes per module:', byModule);
  console.log(`[sync] graph: ${graph.nodes.length} nodes, ${graph.links.length} edges`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
