// Downloads the web fonts used by the DevPad++ design into src/renderer/fonts
// so the desktop app works fully offline. Run: node scripts/fetch-fonts.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

const OUT_DIR = path.resolve('src/renderer/fonts');
const CSS_OUT = path.resolve('src/renderer/styles/fonts.css');
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';

const ICON_NAMES = [
  'terminal', 'search', 'add', 'description', 'key', 'receipt_long', 'code',
  'library_books', 'tag', 'link', 'person', 'storefront', 'admin_panel_settings',
  'support_agent', 'api', 'folder_open', 'drag_indicator', 'content_copy',
  'visibility', 'visibility_off', 'open_in_new', 'warning', 'check_circle',
  'output', 'close', 'send', 'remove', 'crop_square', 'filter_alt', 'data_object',
  'check', 'expand_more', 'save', 'refresh', 'delete', 'bolt', 'shield', 'filter_none',
  'settings', 'edit', 'folder', 'info', 'download', 'restart_alt',
  'workspaces', 'create_new_folder', 'tune', 'key_off', 'format_quote',
  'unfold_more', 'file_copy', 'note_add', 'notes', 'progress_activity', 'error',
  'create',
  'local_cafe',
  'rocket_launch', 'deployed_code', 'dns', 'cloud_upload', 'undo', 'schedule',
  'calendar_month', 'keyboard',
  'picture_in_picture', 'vertical_align_top', 'vertical_align_bottom', 'unfold_less',
  'expand_less', 'arrow_upward', 'arrow_downward', 'minimize', 'side_navigation',
].join(',');

const REQUESTS = [
  {
    id: 'outfit',
    url: 'https://fonts.googleapis.com/css2?family=Outfit:wght@500;600;700&display=swap',
  },
  {
    id: 'geist',
    url: 'https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&display=swap',
  },
  {
    id: 'geist-mono',
    url: 'https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400;500&display=swap',
  },
  {
    id: 'material-symbols',
    url: `https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&icon_names=${ICON_NAMES}&display=block`,
  },
];

function slugify(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

function parseBlocks(css, requestId) {
  const blocks = [];
  const commentRe = /\/\*\s*([a-z-]+)\s*\*\//g;
  const faceRe = /@font-face\s*\{([^}]+)\}/g;

  // Track the subset comment that precedes each @font-face block.
  const faces = [];
  let match;
  while ((match = faceRe.exec(css))) faces.push({ body: match[1], index: match.index });

  for (const face of faces) {
    let subset = 'latin';
    let lastComment = null;
    commentRe.lastIndex = 0;
    let c;
    while ((c = commentRe.exec(css)) && c.index < face.index) lastComment = c[1];
    if (lastComment) subset = lastComment;

    const prop = (name) => {
      const m = face.body.match(new RegExp(`${name}:\\s*([^;]+);`));
      return m ? m[1].trim() : null;
    };
    const src = prop('src');
    const urlMatch = src && src.match(/url\(([^)]+)\)\s*format\('woff2'\)/);
    if (!urlMatch) continue;

    const family = (prop('font-family') || '').replace(/['"]/g, '');
    const weight = prop('font-weight') || '400';
    const style = prop('font-style') || 'normal';
    const unicodeRange = prop('unicode-range');

    blocks.push({
      requestId,
      subset,
      family,
      weight,
      style,
      unicodeRange,
      url: urlMatch[1].replace(/['"]/g, ''),
    });
  }
  return blocks;
}

await mkdir(OUT_DIR, { recursive: true });

const allFaces = [];
const usedNames = new Map();

for (const request of REQUESTS) {
  const res = await fetch(request.url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`Failed to fetch ${request.url}: ${res.status}`);
  const css = await res.text();
  const faces = parseBlocks(css, request.id);
  if (!faces.length) throw new Error(`No woff2 faces found for ${request.id}`);

  for (const face of faces) {
    let fileName = `${slugify(face.family)}-${slugify(face.weight)}-${face.subset}.woff2`;
    if (usedNames.has(fileName) && usedNames.get(fileName) !== face.url) {
      const base = `${slugify(face.requestId)}-${slugify(face.weight)}-${slugify(face.subset)}`;
      let suffix = 2;
      fileName = `${base}-${suffix}.woff2`;
      while (usedNames.has(fileName) && usedNames.get(fileName) !== face.url) {
        suffix += 1;
        fileName = `${base}-${suffix}.woff2`;
      }
    }
    usedNames.set(fileName, face.url);
    const target = path.join(OUT_DIR, fileName);

    const bin = await fetch(face.url, { headers: { 'User-Agent': UA } });
    if (!bin.ok) throw new Error(`Failed to download ${face.url}: ${bin.status}`);
    const buffer = Buffer.from(await bin.arrayBuffer());
    await writeFile(target, buffer);

    const hash = createHash('sha256').update(buffer).digest('hex').slice(0, 10);
    allFaces.push({ ...face, fileName, hash });
    console.log(`saved ${fileName} (${(buffer.length / 1024).toFixed(1)} KB)`);
  }
}

const familyStack = (family) =>
  family === 'Material Symbols Outlined' ? '"Material Symbols Outlined"' : `"${family}"`;

const cssOut = [
  '/* Generated by scripts/fetch-fonts.mjs - fonts bundled for offline use. */',
  ...allFaces.map((face) => {
    const lines = [
      '@font-face {',
      `  font-family: ${familyStack(face.family)};`,
      `  font-style: ${face.style};`,
      `  font-weight: ${face.weight};`,
      '  font-display: swap;',
      `  src: url("../fonts/${face.fileName}?v=${face.hash}") format("woff2");`,
    ];
    if (face.unicodeRange) lines.push(`  unicode-range: ${face.unicodeRange};`);
    lines.push('}');
    return lines.join('\n');
  }),
  '',
  '.material-symbols-outlined, .material-symbols-rounded, .material-symbols-sharp, .material-icons {',
  '  font-family: "Material Symbols Outlined";',
  '  font-weight: normal;',
  '  font-style: normal;',
  '  line-height: 1;',
  '  letter-spacing: normal;',
  '  text-transform: none;',
  '  display: inline-block;',
  '  white-space: nowrap;',
  '  word-wrap: normal;',
  '  direction: ltr;',
  '  font-variation-settings: "FILL" 0, "wght" 400, "GRAD" 0, "opsz" 24;',
  '  -webkit-font-feature-settings: "liga";',
  '  -webkit-font-smoothing: antialiased;',
  '  user-select: none;',
  '}',
  '',
].join('\n');

await writeFile(CSS_OUT, cssOut);
console.log(`\nstyles/fonts.css written with ${allFaces.length} @font-face rules.`);
