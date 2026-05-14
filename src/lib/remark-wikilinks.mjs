// Remark plugin: rewrite [[Target|Display]] -> link nodes, and ![[image.png]]
// -> image nodes. Targets are resolved against the synced notes-index.json so
// missing links can be styled differently (Obsidian behavior).
//
// Runs in the markdown pipeline, after the body has been parsed into mdast.

import { visit } from 'unist-util-visit';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INDEX_PATH = path.resolve(__dirname, '..', 'data', 'notes-index.json');

function slugify(s) {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

let titleToSlug = null;
function loadIndex() {
  if (titleToSlug) return titleToSlug;
  titleToSlug = new Map();
  if (!existsSync(INDEX_PATH)) return titleToSlug;
  const idx = JSON.parse(readFileSync(INDEX_PATH, 'utf8'));
  for (const [slug, info] of Object.entries(idx)) {
    titleToSlug.set(info.title.toLowerCase(), slug);
  }
  return titleToSlug;
}

const WIKILINK_RE = /(!?)\[\[([^\]]+)\]\]/g;

export function remarkWikilinks() {
  const map = loadIndex();

  return (tree) => {
    visit(tree, 'text', (node, idx, parent) => {
      const value = node.value;
      if (!value.includes('[[')) return;

      const parts = [];
      let last = 0;
      let m;
      WIKILINK_RE.lastIndex = 0;
      while ((m = WIKILINK_RE.exec(value)) !== null) {
        const [full, bang, inner] = m;
        if (m.index > last) {
          parts.push({ type: 'text', value: value.slice(last, m.index) });
        }
        last = m.index + full.length;

        // Embed: ![[image.png|size]] or ![[note]]
        if (bang === '!') {
          const innerParts = inner.split('|');
          const target = innerParts[0].trim();
          // Image-like targets
          if (/\.(png|jpe?g|gif|svg|webp)$/i.test(target)) {
            const fileBase = path.basename(target);
            parts.push({
              type: 'image',
              url: `/vault-assets/${encodeURIComponent(fileBase)}`,
              alt: target,
              data: {
                hProperties: {
                  className: 'vault-embed',
                  loading: 'lazy',
                },
              },
            });
          } else {
            // Note embed -> just render as a link for now
            const slug = map.get(target.toLowerCase());
            parts.push({
              type: 'link',
              url: slug ? `/notes/${slug}` : '#',
              data: {
                hProperties: {
                  className: slug ? 'wikilink wikilink--embed' : 'wikilink wikilink--missing',
                },
              },
              children: [{ type: 'text', value: target }],
            });
          }
          continue;
        }

        // Regular [[Target|Display]]
        const innerParts = inner.split('|');
        const target = innerParts[0].split('#')[0].trim();
        const display = (innerParts[1] ?? innerParts[0]).trim();
        const slug = map.get(target.toLowerCase()) ?? map.get(slugify(target));

        parts.push({
          type: 'link',
          url: slug ? `/notes/${slug}` : `#missing-${slugify(target)}`,
          title: slug ? target : `Missing: ${target}`,
          data: {
            hProperties: {
              className: slug ? 'wikilink' : 'wikilink wikilink--missing',
            },
          },
          children: [{ type: 'text', value: display }],
        });
      }
      if (last < value.length) {
        parts.push({ type: 'text', value: value.slice(last) });
      }
      if (parts.length > 0) {
        parent.children.splice(idx, 1, ...parts);
        return idx + parts.length;
      }
    });
  };
}
