/* Workspace model, seed content and the raw-notepad parser. */
(function () {
  'use strict';

  const DevPad = (window.DevPad = window.DevPad || {});

  const uid = (prefix) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const stripExtension = (value) => String(value || '').replace(/\.[a-z0-9]+$/i, '');

  // Hidden smart-view metadata keeps UI-only fields (tags, icons, section behaviour,
  // API requests) intact when the note is edited as raw Markdown and parsed again.
  const META_LINE_RE = /^<!--\s*devpad:(section|row)\s+([\s\S]+?)\s*-->$/;

  function encodeMetaValue(value) {
    return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
  }

  function metaLine(kind, value) {
    return `<!-- devpad:${kind} ${encodeMetaValue(value)} -->`;
  }

  function parseMetaLine(line) {
    const match = META_LINE_RE.exec(String(line || '').trim());
    if (!match) return null;
    try {
      return { kind: match[1], value: JSON.parse(match[2]) };
    } catch {
      return null;
    }
  }

  const META_SPAN_RE = /<!--\s*devpad:(?:section|row|tab)\b[\s\S]*?-->/g;

  /**
   * Metadata comments must own their line: text after a `-->` on the same line is
   * moved to the next line so parsing and editing agree on what is content.
   */
  function splitMetaLines(text) {
    const source = String(text ?? '').replace(/\r\n?/g, '\n');
    if (!source.includes('devpad:')) return source;
    return source
      .split('\n')
      .flatMap((line) => {
        if (!META_SPAN_RE.test(line)) return [line];
        META_SPAN_RE.lastIndex = 0;
        const parts = [];
        let rest = line;
        let match;
        while ((match = META_SPAN_RE.exec(rest))) {
          const before = rest.slice(0, match.index).trim();
          if (before) parts.push(before);
          parts.push(match[0]);
          rest = rest.slice(match.index + match[0].length);
        }
        rest = rest.trim();
        if (rest) parts.push(rest);
        return parts;
      })
      .join('\n');
  }

  const DEFAULT_SETTINGS = {
    defaultSaveDir: '',
    confirmDelete: true,
    reopenLastNote: true,
    themeId: 'slate-mint',
    customThemes: [],
    syntaxThemeId: 'auto',
    customSyntaxThemes: [],
    ollamaEnabled: false,
    ollamaUrl: 'http://127.0.0.1:11434',
    ollamaModel: 'llama3.2',
    hideRawMeta: false,
    rawEditorLanguage: 'auto',
    rawHighlighting: true,
  };

  const TAG_COLORS = ['neutral', 'primary', 'secondary', 'tertiary', 'success', 'warning', 'danger'];

  /**
   * Tags accept either plain strings or `{ text, color, icon }` objects so old
   * workspaces keep loading while new tags carry colour and icon metadata.
   */
  function normalizeTags(value) {    const list = Array.isArray(value) ? value : [];
    const seen = new Set();
    const tags = [];
    for (const item of list) {
      const text = String(typeof item === 'string' ? item : item?.text ?? item?.label ?? '').trim();
      if (!text) continue;
      const dedupeKey = text.toLowerCase();
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      const color = typeof item === 'object' && TAG_COLORS.includes(item?.color) ? item.color : 'neutral';
      const icon = typeof item === 'object' && item?.icon ? String(item.icon) : '';
      tags.push({ text, color, icon });
    }
    return tags;
  }

  const DEFAULT_API_COLLECTION = 'General';

  function normalizeApiCollectionName(value) {
    return String(value ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60);
  }

  /**
   * Keeps the collection order and dedupes names case-insensitively. Collections
   * referenced by requests are always included, and at least "General" exists.
   */
  /**
   * Notes sections can opt into a single-document Markdown view (`viewMode:
   * 'markdown'`): the whole section is one rendered Markdown block and raw edits
   * save as one multi-line note row instead of one row per line.
   */
  function isMarkdownSection(section) {
    return section && section.kind === 'note' && section.viewMode === 'markdown';
  }

  function normalizeMarkdownSection(section) {
    if (!section || typeof section !== 'object') return;
    if (section.kind !== 'note') {
      section.viewMode = 'gui';
      return;
    }
    section.viewMode = section.viewMode === 'markdown' ? 'markdown' : 'gui';
    if (section.viewMode === 'markdown') {
      const rows = Array.isArray(section.rows) ? section.rows : [];
      const mergedText = rows
        .map((row) => (row.type === 'check' ? `- [${row.done ? 'x' : ' '}] ${row.text || ''}` : String(row.text || '')))
        .filter((text) => text.trim())
        .join('\n\n');
      const first = rows[0];
      section.rows = mergedText
        ? [
            {
              id: first?.id || uid('row'),
              type: 'note',
              text: mergedText,
              ...(Array.isArray(first?.tags) && first.tags.length ? { tags: first.tags } : {}),
            },
          ]
        : [];
    }
  }

  function sectionMarkdownText(section) {
    if (!section) return '';
    const rows = Array.isArray(section.rows) ? section.rows : [];
    if (isMarkdownSection(section) && rows.length <= 1 && rows[0]?.type === 'note') {
      return String(rows[0].text || '');
    }
    return rows
      .map((row) => (row.type === 'check' ? `- [${row.done ? 'x' : ' '}] ${row.text || ''}` : String(row.text || '')))
      .filter((text) => text.trim())
      .join('\n\n');
  }

  function normalizeApiCollections(rawCollections, requests = []) {
    const names = [];
    const seen = new Map();
    const register = (value) => {
      const name = normalizeApiCollectionName(value) || DEFAULT_API_COLLECTION;
      const key = name.toLowerCase();
      if (seen.has(key)) return seen.get(key);
      seen.set(key, name);
      names.push(name);
      return name;
    };
    for (const raw of Array.isArray(rawCollections) ? rawCollections : []) register(raw);
    for (const request of Array.isArray(requests) ? requests : []) register(request?.collection);
    if (!names.length) register(DEFAULT_API_COLLECTION);
    return names;
  }

  /** Canonicalises each request's collection against the section's collection list. */
  function attachApiCollections(requests, rawCollections) {
    const list = Array.isArray(requests) ? requests : [];
    const collections = normalizeApiCollections(rawCollections, list);
    const canonical = new Map(collections.map((name) => [name.toLowerCase(), name]));
    for (const request of list) {
      const key = normalizeApiCollectionName(request.collection).toLowerCase();
      request.collection = canonical.get(key) || DEFAULT_API_COLLECTION;
    }
    return collections;
  }

  function normalizeApiRequest(raw) {
    return {
      id: typeof raw?.id === 'string' && raw.id ? raw.id : uid('api'),
      name: String(raw?.name || ''),
      collection: normalizeApiCollectionName(raw?.collection) || DEFAULT_API_COLLECTION,
      method: String(raw?.method || 'GET'),
      url: String(raw?.url || ''),
      headers: (Array.isArray(raw?.headers) ? raw.headers : [])
        .filter((header) => header && typeof header === 'object')
        .map((header) => ({ key: String(header.key || ''), value: String(header.value || '') })),
      body: String(raw?.body || ''),
      bodyType: ['json', 'text', 'form'].includes(raw?.bodyType) ? raw.bodyType : 'json',
    };
  }

  function normalizeSectionRequests(rawSection) {
    if (rawSection.kind !== 'api') return [];
    const requests = (Array.isArray(rawSection.requests) ? rawSection.requests : [])
      .filter((request) => request && typeof request === 'object')
      .map(normalizeApiRequest);
    if (requests.length) return requests;
    if (rawSection.api && typeof rawSection.api === 'object') return [normalizeApiRequest(rawSection.api)];
    return [normalizeApiRequest({})];
  }

  function methodAllowsBody(method) {
    return !['GET', 'HEAD'].includes(String(method || 'GET').toUpperCase());
  }

  function base64Encode(text) {
    try {
      if (typeof btoa === 'function' && typeof TextEncoder !== 'undefined') {
        const bytes = new TextEncoder().encode(text);
        let binary = '';
        for (const byte of bytes) binary += String.fromCharCode(byte);
        return btoa(binary);
      }
      if (typeof Buffer !== 'undefined') return Buffer.from(text, 'utf8').toString('base64');
    } catch {
      /* ignore - header is skipped when encoding is unavailable */
    }
    return '';
  }

  // Splits a shell-like command line into tokens, honouring single quotes,
  // double quotes with backslash escapes, and $'...' ANSI-C quoting (Chrome's
  // "Copy as cURL (bash)" emits these for JSON bodies).
  function tokenizeCurl(source) {
    const tokens = [];
    let current = '';
    let hasToken = false;
    let quote = '';
    const flush = () => {
      if (current || hasToken) tokens.push(current);
      current = '';
      hasToken = false;
    };
    const ansiEscapes = { n: '\n', r: '\r', t: '\t', '\\': '\\', "'": "'", '"': '"', a: '\x07', b: '\b', f: '\f', v: '\v' };
    for (let i = 0; i < source.length; i += 1) {
      const ch = source[i];
      if (quote === "'") {
        if (ch === "'") quote = '';
        else current += ch;
        continue;
      }
      if (quote === 'ansi') {
        if (ch === "'") {
          quote = '';
          continue;
        }
        if (ch === '\\' && i + 1 < source.length) {
          const next = source[i + 1];
          if (next === 'x' && /^[0-9a-fA-F]{2}$/.test(source.slice(i + 2, i + 4))) {
            current += String.fromCharCode(parseInt(source.slice(i + 2, i + 4), 16));
            i += 3;
            continue;
          }
          if (next === 'u' && /^[0-9a-fA-F]{4}$/.test(source.slice(i + 2, i + 6))) {
            current += String.fromCharCode(parseInt(source.slice(i + 2, i + 6), 16));
            i += 5;
            continue;
          }
          current += ansiEscapes[next] ?? next;
          i += 1;
          continue;
        }
        current += ch;
        continue;
      }
      if (quote === '"') {
        if (ch === '"') {
          quote = '';
          continue;
        }
        if (ch === '\\' && i + 1 < source.length && '"\\$`\n'.includes(source[i + 1])) {
          if (source[i + 1] !== '\n') current += source[i + 1];
          i += 1;
          continue;
        }
        current += ch;
        continue;
      }
      if (ch === '$' && source[i + 1] === "'") {
        quote = 'ansi';
        hasToken = true;
        i += 1;
        continue;
      }
      if (ch === "'" || ch === '"') {
        quote = ch;
        hasToken = true;
        continue;
      }
      if (/\s/.test(ch)) {
        flush();
        continue;
      }
      if (ch === '\\' && i + 1 < source.length) {
        current += source[i + 1];
        hasToken = true;
        i += 1;
        continue;
      }
      current += ch;
      hasToken = true;
    }
    flush();
    return tokens;
  }

  const CURL_SHORT_VALUE_OPTIONS = new Set(['-X', '-H', '-d', '-u', '-F', '-b', '-A', '-e', '-o', '-m', '-x', '-w', '-T', '-r']);
  const CURL_LONG_VALUE_OPTIONS = new Set([
    '--request', '--header', '--data', '--data-raw', '--data-binary', '--data-ascii', '--data-urlencode',
    '--form', '--url', '--user', '--cookie', '--user-agent', '--referer', '--output', '--max-time',
    '--connect-timeout', '--proxy', '--cacert', '--cert', '--key', '--write-out', '--resolve', '--upload-file',
    '--retry', '--range', '--retry-delay', '--retry-max-time', '--interface', '--dns-servers',
  ]);

  // Chrome's "Copy as cURL" includes browser plumbing that is never useful for
  // an API request definition. Meaningful headers (Content-Type, Authorization,
  // Accept, Cookie, custom X-*) are kept.
  const BROWSER_NOISE_HEADERS = new Set([
    'accept-encoding', 'accept-language', 'cache-control', 'connection', 'content-length', 'dnt', 'host',
    'origin', 'pragma', 'priority', 'referer', 'te', 'upgrade-insecure-requests', 'user-agent', 'x-client-data',
  ]);

  function isBrowserNoiseHeader(key) {
    const name = String(key || '').trim().toLowerCase();
    if (!name) return true;
    if (name.startsWith(':') || name.startsWith('sec-')) return true;
    return BROWSER_NOISE_HEADERS.has(name);
  }

  /**
   * Parses a cURL command (bash, zsh, PowerShell/cmd variants) into the fields
   * the API tester stores: method, url, headers, body and bodyType.
   */
  function parseCurlCommand(input) {
    const raw = String(input || '');
    if (!/\bcurl\b/i.test(raw)) return null;
    const source = raw
      .replace(/\r\n?/g, '\n')
      .replace(/\\\n/g, ' ')
      .replace(/`\n/g, ' ')
      .replace(/\^\n/g, ' ')
      .replace(/^\s*\$\s+/, '')
      .trim();
    const tokens = tokenizeCurl(source);
    const start = tokens.findIndex((token) => /^curl(\.exe)?$/i.test(token));
    if (start === -1) return null;

    const result = { method: '', url: '', headers: [], body: '', bodyType: 'json', removedHeaderCount: 0 };
    const bodies = [];
    let forcedGet = false;
    let headOnly = false;

    for (let i = start + 1; i < tokens.length; i += 1) {
      const token = tokens[i];
      let name = token;
      let inlineValue = null;
      if (token.startsWith('--')) {
        const eq = token.indexOf('=');
        if (eq !== -1) {
          name = token.slice(0, eq);
          inlineValue = token.slice(eq + 1);
        }
      } else if (token.startsWith('-') && token.length > 2 && CURL_SHORT_VALUE_OPTIONS.has(token.slice(0, 2))) {
        name = token.slice(0, 2);
        inlineValue = token.slice(2);
      }
      const takeValue = () => {
        if (inlineValue !== null) return inlineValue;
        if (i + 1 < tokens.length && (CURL_SHORT_VALUE_OPTIONS.has(name) || CURL_LONG_VALUE_OPTIONS.has(name))) {
          i += 1;
          return tokens[i];
        }
        return tokens[i + 1] ?? '';
      };

      switch (name) {
        case '-X':
        case '--request':
          result.method = String(takeValue() || '').toUpperCase();
          break;
        case '-H':
        case '--header': {
          const value = takeValue();
          if (String(value).trim().startsWith(':')) {
            result.removedHeaderCount += 1;
            break;
          }
          const colon = value.indexOf(':');
          if (colon > 0) {
            const key = value.slice(0, colon).trim();
            if (isBrowserNoiseHeader(key)) {
              result.removedHeaderCount += 1;
            } else {
              result.headers.push({ key, value: value.slice(colon + 1).trim() });
            }
          } else if (value.trim()) {
            result.headers.push({ key: value.trim(), value: '' });
          }
          break;
        }
        case '-d':
        case '--data':
        case '--data-raw':
        case '--data-binary':
        case '--data-ascii':
        case '--data-urlencode':
          bodies.push(takeValue());
          break;
        case '-F':
        case '--form':
          takeValue();
          break;
        case '--url':
          result.url = takeValue();
          break;
        case '-u':
        case '--user': {
          const credentials = takeValue();
          const encoded = base64Encode(credentials);
          if (encoded) result.headers.push({ key: 'Authorization', value: `Basic ${encoded}` });
          break;
        }
        case '-b':
        case '--cookie':
          result.headers.push({ key: 'Cookie', value: takeValue() });
          break;
        case '-A':
        case '--user-agent':
          result.headers.push({ key: 'User-Agent', value: takeValue() });
          break;
        case '-e':
        case '--referer':
          result.headers.push({ key: 'Referer', value: takeValue() });
          break;
        case '-I':
        case '--head':
          headOnly = true;
          break;
        case '-G':
        case '--get':
          forcedGet = true;
          break;
        default:
          if (CURL_SHORT_VALUE_OPTIONS.has(name) || CURL_LONG_VALUE_OPTIONS.has(name)) {
            takeValue();
          } else if (!token.startsWith('-') && !result.url) {
            result.url = token;
          }
          break;
      }
    }

    result.url = String(result.url || '').trim();
    if (!result.url) return null;
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(result.url) && /^(localhost|127\.0\.0\.1|\[::1\]|[A-Za-z0-9.-]+\.[A-Za-z]{2,})/.test(result.url)) {
      result.url = `http://${result.url}`;
    }

    let body = bodies.join('&');
    if (forcedGet && body) {
      result.url += `${result.url.includes('?') ? '&' : '?'}${body}`;
      body = '';
    }
    result.body = body;

    if (headOnly) result.method = 'HEAD';
    else if (forcedGet) result.method = 'GET';
    else if (!result.method) result.method = body ? 'POST' : 'GET';

    const contentType = result.headers.find((header) => header.key.toLowerCase() === 'content-type')?.value || '';
    if (/json/i.test(contentType)) result.bodyType = 'json';
    else if (/x-www-form-urlencoded/i.test(contentType)) result.bodyType = 'form';
    else if (/^(text\/|application\/xml)/i.test(contentType)) result.bodyType = 'text';
    else if (body && /^[{[]/.test(body.trim())) {
      try {
        JSON.parse(body);
        result.bodyType = 'json';
      } catch {
        result.bodyType = 'text';
      }
    } else if (body) {
      result.bodyType = 'text';
    }

    if (!result.method) result.method = 'GET';
    return result;
  }

  /* ------------------------------------------------------------------ */
  /* Markdown preview renderer                                          */
  /* ------------------------------------------------------------------ */

  function escapeMarkdownHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => {
      switch (ch) {
        case '&':
          return '&amp;';
        case '<':
          return '&lt;';
        case '>':
          return '&gt;';
        case '"':
          return '&quot;';
        default:
          return '&#39;';
      }
    });
  }

  function markdownSafeUrl(raw) {
    const url = String(raw || '').trim();
    if (!url) return '';
    return /^(https?:\/\/|mailto:)/i.test(url) ? url : '';
  }

  function trimMarkdownUrl(value) {
    let url = String(value || '');
    while (url.length) {
      const last = url[url.length - 1];
      if (/[.,;:!?]/.test(last)) {
        url = url.slice(0, -1);
        continue;
      }
      if (last === ')' && (url.match(/\)/g) || []).length > (url.match(/\(/g) || []).length) {
        url = url.slice(0, -1);
        continue;
      }
      if (last === ']' && (url.match(/\]/g) || []).length > (url.match(/\[/g) || []).length) {
        url = url.slice(0, -1);
        continue;
      }
      break;
    }
    return url;
  }

  function renderMarkdownInline(input) {
    const source = String(input ?? '').replace(/\u0000/g, '');
    const tokens = [];
    const stash = (html) => {
      tokens.push(html);
      return `\u0000${tokens.length - 1}\u0000`;
    };
    const restore = (value) => value.replace(/\u0000(\d+)\u0000/g, (match, index) => tokens[Number(index)] ?? match);
    const anchor = (url, labelHtml) =>
      `<a href="${escapeMarkdownHtml(url)}" data-action="open-link" data-url="${escapeMarkdownHtml(
        url
      )}" target="_blank" rel="noopener noreferrer" class="md-link">${labelHtml}</a>`;

    const formatText = (plain) => {
      const escaped = escapeMarkdownHtml(plain);
      const emphasised = escaped
        .replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>')
        .replace(/(^|[^\w])__([^_\n]+?)__(?=[^\w]|$)/g, '$1<strong>$2</strong>')
        .replace(/~~([^~\n]+?)~~/g, '<del>$1</del>')
        .replace(/\*([^*\n]+?)\*/g, '<em>$1</em>')
        .replace(/(^|[^\w])_([^_\n]+?)_(?=[^\w]|$)/g, '$1<em>$2</em>');
      return restore(emphasised);
    };

    // Inline code is extracted first so its contents are never treated as Markdown.
    let text = source.replace(/(`+)([^`\n]+?)\1/g, (_match, _ticks, code) =>
      stash(`<code>${escapeMarkdownHtml(code.trim())}</code>`)
    );

    // CSP blocks remote images, so images render as a safe link to the source.
    text = text.replace(/!\[([^\]\n]*)\]\(((?:[^()\s]+|\([^()\s]*\))+)(?:\s+"[^"]*")?\)/g, (_match, alt, url) => {
      const safe = markdownSafeUrl(url);
      if (!safe) return alt || url;
      return stash(anchor(safe, escapeMarkdownHtml(alt || safe)));
    });

    // Standard Markdown links.
    text = text.replace(/\[([^\]\n]+?)\]\(((?:[^()\s]+|\([^()\s]*\))+)(?:\s+"[^"]*")?\)/g, (_match, label, url) => {
      const safe = markdownSafeUrl(url);
      const labelHtml = formatText(label);
      return safe ? stash(anchor(safe, labelHtml)) : labelHtml;
    });

    text = text.replace(/<!--[\s\S]*?-->/g, '');

    // Angle-bracket autolinks, then bare URLs and emails.
    text = text.replace(/<((?:https?:\/\/|mailto:)[^>\s]+)>/g, (_match, url) => {
      const safe = markdownSafeUrl(url);
      return safe ? stash(anchor(safe, escapeMarkdownHtml(url))) : _match;
    });

    text = text.replace(/\bhttps?:\/\/[^\s<>"'`]+/g, (match) => {
      const url = trimMarkdownUrl(match);
      const safe = markdownSafeUrl(url);
      if (!safe) return match;
      return `${stash(anchor(safe, escapeMarkdownHtml(url)))}${match.slice(url.length)}`;
    });

    text = text.replace(/(^|[^\w.+-])([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g, (_match, prefix, email) =>
      `${prefix}${stash(anchor(`mailto:${email}`, escapeMarkdownHtml(email)))}`
    );

    text = escapeMarkdownHtml(text);

    text = text
      .replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^\w])__([^_\n]+?)__(?=[^\w]|$)/g, '$1<strong>$2</strong>')
      .replace(/~~([^~\n]+?)~~/g, '<del>$1</del>')
      .replace(/\*([^*\n]+?)\*/g, '<em>$1</em>')
      .replace(/(^|[^\w])_([^_\n]+?)_(?=[^\w]|$)/g, '$1<em>$2</em>');

    return restore(text);
  }

  function markdownIndent(line) {
    const match = /^\s*/.exec(String(line));
    return match[0].replace(/\t/g, '  ').length;
  }

  function matchMarkdownListItem(line) {
    const unordered = String(line).match(/^(\s*)([-*+])\s+(.*)$/);
    if (unordered) {
      return { indent: unordered[1].replace(/\t/g, '  ').length, ordered: false, start: 1, content: unordered[3] };
    }
    const ordered = String(line).match(/^(\s*)(\d+)[.)]\s+(.*)$/);
    if (ordered) {
      return {
        indent: ordered[1].replace(/\t/g, '  ').length,
        ordered: true,
        start: Number(ordered[2]),
        content: ordered[3],
      };
    }
    return null;
  }

  function renderMarkdownListItem(item) {
    const lines = item.lines.slice();
    let checkbox = '';
    let task = null;
    if (lines.length) {
      task = lines[0].match(/^\[([ xX])\]\s+(.*)$/);
      if (task) {
        const checked = task[1].toLowerCase() === 'x';
        checkbox = `<input type="checkbox" class="md-check" disabled ${
          checked ? 'checked ' : ''
        }aria-label="${checked ? 'Completed task' : 'Open task'}" />`;
        lines[0] = task[2];
      }
    }
    const body = lines.map((entry) => renderMarkdownInline(entry)).join('<br>');
    return `<li${task ? ' class="md-task-item"' : ''}>${checkbox}${body}${item.subLists.join('')}</li>`;
  }

  function parseMarkdownList(lines, start) {
    const first = matchMarkdownListItem(lines[start]);
    const baseIndent = first.indent;
    const ordered = first.ordered;
    const startNumber = first.start;
    const items = [];
    let index = start;

    while (index < lines.length) {
      const match = matchMarkdownListItem(lines[index]);
      if (!match || match.indent < baseIndent) break;
      if (match.indent > baseIndent) {
        if (!items.length) break;
        const nested = parseMarkdownList(lines, index);
        items[items.length - 1].subLists.push(nested.html);
        if (nested.nextIndex <= index) break;
        index = nested.nextIndex;
        continue;
      }
      if (match.ordered !== ordered) break;

      const item = { lines: [match.content], subLists: [] };
      items.push(item);
      index += 1;

      while (index < lines.length) {
        const next = lines[index];
        if (!next.trim()) {
          let look = index + 1;
          while (look < lines.length && !lines[look].trim()) look += 1;
          if (look >= lines.length) {
            index = look;
            break;
          }
          const lookLine = lines[look];
          if (markdownIndent(lookLine) > baseIndent) {
            index = look;
            continue;
          }
          index = look;
          break;
        }
        if (markdownIndent(next) <= baseIndent) break;
        if (matchMarkdownListItem(next)) {
          const nested = parseMarkdownList(lines, index);
          item.subLists.push(nested.html);
          if (nested.nextIndex <= index) break;
          index = nested.nextIndex;
          continue;
        }
        item.lines.push(next.trim());
        index += 1;
      }
    }

    const tag = ordered ? 'ol' : 'ul';
    const startAttr = ordered && startNumber !== 1 ? ` start="${startNumber}"` : '';
    return {
      html: `<${tag}${startAttr}>${items.map(renderMarkdownListItem).join('')}</${tag}>`,
      nextIndex: index,
    };
  }

  function splitMarkdownTableRow(line) {
    let trimmed = String(line || '').trim();
    if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
    if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
    return trimmed.split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, '|'));
  }

  function isMarkdownTableSeparator(line) {
    const trimmed = String(line || '').trim();
    if (!trimmed || !trimmed.includes('-') || !trimmed.includes('|')) return false;
    const cells = splitMarkdownTableRow(trimmed);
    return cells.length > 0 && cells.every((cell) => /^:?-{2,}:?$/.test(cell));
  }

  function markdownTableAlignments(line) {
    return splitMarkdownTableRow(line).map((cell) => {
      const left = cell.startsWith(':');
      const right = cell.endsWith(':');
      if (left && right) return 'center';
      if (right) return 'right';
      if (left) return 'left';
      return '';
    });
  }

  function renderMarkdownBlocks(lines, options) {
    const out = [];
    let i = 0;
    let paragraph = [];

    const flushParagraph = () => {
      if (!paragraph.length) return;
      out.push(`<p>${paragraph.map((entry) => renderMarkdownInline(entry.trim())).join('<br>')}</p>`);
      paragraph = [];
    };

    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) {
        flushParagraph();
        i += 1;
        continue;
      }

      const fence = line.match(/^ {0,3}(`{3,}|~{3,})\s*(.*)$/);
      if (fence) {
        flushParagraph();
        const fenceChar = fence[1][0];
        const fenceLen = fence[1].length;
        const info = fence[2].trim();
        const lang = (info.split(/\s+/)[0] || '').trim();
        const isClosing = (candidate) => {
          const trimmed = candidate.trim();
          if (!trimmed || trimmed[0] !== fenceChar) return false;
          let count = 0;
          while (count < trimmed.length && trimmed[count] === fenceChar) count += 1;
          return count >= fenceLen && !trimmed.slice(count).trim();
        };
        const codeLines = [];
        i += 1;
        while (i < lines.length && !isClosing(lines[i])) {
          codeLines.push(lines[i]);
          i += 1;
        }
        if (i < lines.length) i += 1;
        const code = codeLines.join('\n');
        const highlighted =
          typeof options.renderCode === 'function' ? options.renderCode(code, lang) : escapeMarkdownHtml(code);
        const label = lang || 'code';
        out.push(`<div class="md-code-block">
          <div class="md-code-head">
            <span class="md-code-lang">${escapeMarkdownHtml(label)}</span>
            <button type="button" data-action="copy" data-copy="${escapeMarkdownHtml(code)}" data-label="${escapeMarkdownHtml(
              `${label} code`
            )}" class="copy-btn inline-flex items-center gap-gutter-xs px-gutter-sm py-0.5 rounded border border-copy-border bg-copy-bg text-copy-text font-label text-label-sm hover:bg-copy-hover-bg hover:text-copy-hover-text">
              <span class="material-symbols-outlined text-[13px]" aria-hidden="true">content_copy</span><span>Copy</span>
            </button>
          </div>
          <pre class="md-code"><code>${highlighted}</code></pre>
        </div>`);
        continue;
      }

      const heading = line.match(/^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
      if (heading) {
        flushParagraph();
        const level = heading[1].length;
        out.push(`<h${level}>${renderMarkdownInline(heading[2])}</h${level}>`);
        i += 1;
        continue;
      }

      if (/^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(line)) {
        flushParagraph();
        out.push('<hr />');
        i += 1;
        continue;
      }

      if (/^ {0,3}>/.test(line)) {
        flushParagraph();
        const quoteLines = [];
        while (i < lines.length && /^ {0,3}>/.test(lines[i])) {
          quoteLines.push(lines[i].replace(/^ {0,3}>\s?/, ''));
          i += 1;
        }
        out.push(`<blockquote>${renderMarkdown(quoteLines.join('\n'), options)}</blockquote>`);
        continue;
      }

      if (line.trim().startsWith('<!--')) {
        flushParagraph();
        while (i < lines.length && !lines[i].includes('-->')) i += 1;
        if (i < lines.length) i += 1;
        continue;
      }

      if (line.includes('|') && i + 1 < lines.length && isMarkdownTableSeparator(lines[i + 1])) {
        flushParagraph();
        const headers = splitMarkdownTableRow(line);
        const alignments = markdownTableAlignments(lines[i + 1]);
        const alignAttr = (idx) => (alignments[idx] ? ` style="text-align:${alignments[idx]}"` : '');
        const headerHtml = headers
          .map((cell, idx) => `<th${alignAttr(idx)}>${renderMarkdownInline(cell)}</th>`)
          .join('');
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
          const cells = splitMarkdownTableRow(lines[i]);
          rows.push(
            `<tr>${headers
              .map((_, idx) => `<td${alignAttr(idx)}>${renderMarkdownInline(cells[idx] ?? '')}</td>`)
              .join('')}</tr>`
          );
          i += 1;
        }
        out.push(
          `<div class="md-table-wrap"><table class="md-table"><thead><tr>${headerHtml}</tr></thead>${
            rows.length ? `<tbody>${rows.join('')}</tbody>` : ''
          }</table></div>`
        );
        continue;
      }

      if (matchMarkdownListItem(line)) {
        flushParagraph();
        const list = parseMarkdownList(lines, i);
        out.push(list.html);
        i = list.nextIndex;
        continue;
      }

      paragraph.push(line);
      i += 1;
    }

    flushParagraph();
    return out.join('\n');
  }

  /**
   * Renders the raw note Markdown as read-only preview HTML. HTML in the note is
   * escaped, hidden devpad metadata comments are dropped, and links only allow
   * http(s)/mailto URLs. `options.renderCode(code, lang)` can syntax-highlight
   * fenced code blocks.
   */
  function renderMarkdown(markdown, options = {}) {
    const normalized = splitMetaLines(String(markdown ?? '')).replace(/\r\n?/g, '\n');
    return renderMarkdownBlocks(normalized.split('\n'), options);
  }

  const SEED_VERSION = 2;

  const SEED = {
    version: SEED_VERSION,
    activeTabId: 'example',
    view: 'smart',
    settings: { ...DEFAULT_SETTINGS },
    tabs: [
      {
        id: 'example',
        title: 'example.md',
        icon: 'description',
        type: 'smart',
        custom: false,
        rawText: `## Getting started
npm run dev
Run the smoke tests and attach a failing report
## Project links
Docs:
https://example.com/docs
API reference:
https://api.example.com/docs
Design file:
https://example.com/design
Issue tracker:
https://github.com/example/project/issues
Status page:
https://status.example.com
Deployment guide:
https://example.com/guides/deploy
Runbook:
https://example.com/runbooks/on-call
## Demo accounts
demo@example.com
Password - Password123!
admin@example.com (ADMIN)
Password - Password123!
manager@example.com (MANAGER)
Password - Password123!
staff@example.com (EMPLOYEE)
Password - Password123!
## Service accounts
bot@example.com
Password - ChangeMe123!
ops@example.com
Password - ChangeMe123!
## Environment variables
API_BASE_URL=https://api.example.com
DATABASE_URL=postgres://demo:changeme@localhost:5432/example
ssh demo@example.com
## Snippets
curl -X GET https://api.example.com/health -H 'Authorization: Bearer $TOKEN'
SELECT id, name, status FROM jobs WHERE status = 'FAILED';
export const authHeader = (token: string) => ({ Authorization: \`Bearer \${token}\` });
## API tester
GET https://api.example.com/health
- Authorization: Bearer $API_TOKEN
- Content-Type: application/json
GET https://api.example.com/api/users
- Authorization: Bearer $API_TOKEN
- Accept: application/json
GET https://api.example.com/api/masters
- Authorization: Bearer $API_TOKEN
## Production releases
\`\`\`release
service: FE
build: docker
env: PROD
version: v2.14.0
image: ghcr.io/acme/web:2.14.0
date: 2026-12-18
status: active
url: https://app.example.com
commit: a1b2c3d
by: om
\`\`\`
\`\`\`release
service: BE
build: ec2
env: PROD
version: v1.9.3
date: 2026-12-17
status: active
url: https://api.example.com
server: i-0a1b2c3d4e5f67890
region: ap-south-1
commit: 9f8e7d6
by: om
\`\`\`
\`\`\`release
service: MAIL
build: docker
env: PROD
version: v0.8.1
image: ghcr.io/acme/mail:0.8.1
date: 2026-12-10
status: rolled_back
by: om
notes: Rolled back after SMTP timeouts
\`\`\``,
        sections: [
          {
            id: 'sec-start',
            kind: 'command',
            title: 'Getting started',
            outlineLabel: 'Getting Started',
            icon: 'tag',
            headingSize: 'lg',
            meta: 'Drag to reorder',
            badge: { text: 'EXAMPLE', tone: 'status' },
            tags: [{ text: 'quickstart', color: 'success', icon: 'bolt' }],
            rows: [
              { id: 'row-dev', type: 'command', command: 'npm run dev' },
              { id: 'row-qa', type: 'check', text: 'Run the smoke tests and attach a failing report', done: false },
            ],
          },
          {
            id: 'sec-links',
            kind: 'link',
            title: 'Project links',
            outlineLabel: 'Project Links',
            icon: 'link',
            headingSize: 'md',
            meta: '7 links',
            rows: [
              { id: 'link-docs', type: 'link', label: 'Docs', url: 'https://example.com/docs' },
              { id: 'link-api', type: 'link', label: 'API reference', url: 'https://api.example.com/docs' },
              { id: 'link-design', type: 'link', label: 'Design file', url: 'https://example.com/design' },
              { id: 'link-tracker', type: 'link', label: 'Issue tracker', url: 'https://github.com/example/project/issues' },
              { id: 'link-status', type: 'link', label: 'Status page', url: 'https://status.example.com' },
              { id: 'link-deploy', type: 'link', label: 'Deployment guide', url: 'https://example.com/guides/deploy', tags: [{ text: 'deploy', color: 'tertiary', icon: 'output' }] },
              { id: 'link-runbook', type: 'link', label: 'Runbook', url: 'https://example.com/runbooks/on-call', tags: [{ text: 'on-call', color: 'danger', icon: 'refresh' }] },
            ],
          },
          {
            id: 'sec-demo',
            kind: 'credential',
            title: 'Demo accounts',
            outlineLabel: 'Demo Accounts',
            icon: 'person',
            headingSize: 'sm',
            meta: '4 accounts',
            tags: [{ text: 'demo', color: 'primary', icon: 'person' }],
            rows: [
              {
                id: 'cred-demo',
                type: 'credential',
                email: 'demo@example.com',
                password: 'Password123!',
                badges: [{ text: 'Verified', tone: 'success', icon: 'check_circle' }],
              },
              {
                id: 'cred-admin',
                type: 'credential',
                email: 'admin@example.com',
                password: 'Password123!',
                badges: [
                  { text: 'ADMIN', tone: 'status' },
                  { text: 'Verified', tone: 'success', icon: 'check_circle' },
                ],
              },
              {
                id: 'cred-manager',
                type: 'credential',
                email: 'manager@example.com',
                password: 'Password123!',
                badges: [{ text: 'LEVEL 2 · MANAGER', tone: 'neutral' }],
              },
              {
                id: 'cred-staff',
                type: 'credential',
                email: 'staff@example.com',
                password: 'Password123!',
                badges: [{ text: 'LEVEL 1 · EMPLOYEE', tone: 'neutral' }],
              },
            ],
          },
          {
            id: 'sec-service',
            kind: 'credential',
            title: 'Service accounts',
            outlineLabel: 'Service Accounts',
            icon: 'support_agent',
            headingSize: 'sm',
            meta: '2 accounts',
            rows: [
              { id: 'cred-bot', type: 'credential', email: 'bot@example.com', password: 'ChangeMe123!', badges: [] },
              { id: 'cred-ops', type: 'credential', email: 'ops@example.com', password: 'ChangeMe123!', badges: [] },
            ],
          },
          {
            id: 'sec-env',
            kind: 'env',
            title: 'Environment Variables Manager',
            outlineLabel: 'Env & SSH',
            icon: 'terminal',
            headingSize: 'sm',
            meta: '',
            controls: 'env',
            rows: [
              { id: 'env-api', type: 'env', key: 'API_BASE_URL', value: 'https://api.example.com', scope: 'STAGING' },
              {
                id: 'env-database',
                type: 'env',
                key: 'DATABASE_URL',
                value: 'postgres://demo:changeme@localhost:5432/example',
                scope: 'PROD',
              },
              { id: 'env-ssh', type: 'ssh', scope: 'STAGING', command: 'ssh demo@example.com' },
            ],
          },
          {
            id: 'sec-snippets',
            kind: 'snippet',
            title: 'Code Snippet Manager',
            outlineLabel: 'Code Snippets',
            icon: 'code',
            headingSize: 'sm',
            meta: '',
            controls: 'snippets',
            rows: [
              {
                id: 'snip-curl',
                type: 'snippet',
                title: 'Check Service Health',
                lang: 'bash',
                tags: [
                  { text: 'curl', color: 'tertiary', icon: 'bolt' },
                  { text: 'api', color: 'primary', icon: 'api' },
                ],
                code: "curl -X GET https://api.example.com/health \\\n  -H 'Authorization: Bearer $TOKEN'",
              },
              {
                id: 'snip-sql',
                type: 'snippet',
                title: 'Find Failed Jobs',
                lang: 'sql',
                tags: [
                  { text: 'sql', color: 'secondary', icon: 'code' },
                  { text: 'jobs', color: 'neutral', icon: 'refresh' },
                ],
                code: "SELECT id, name, status FROM jobs\nWHERE status = 'FAILED';",
              },
              {
                id: 'snip-ts',
                type: 'snippet',
                title: 'Auth Header Helper',
                lang: 'typescript',
                tags: [
                  { text: 'typescript', color: 'primary', icon: 'code' },
                  { text: 'auth', color: 'warning', icon: 'key' },
                ],
                code: 'export const authHeader = (token: string) => ({\n  Authorization: `Bearer ${token}`\n});',
              },
            ],
          },
          {
            id: 'sec-api',
            kind: 'api',
            title: 'API Request Tester',
            outlineLabel: 'API Tester',
            icon: 'api',
            headingSize: 'sm',
            meta: '',
            tags: [{ text: 'health', color: 'secondary', icon: 'check_circle' }],
            rows: [],
            activeRequestId: 'api-health',
            collections: ['General', 'User Management', 'Masters'],
            requests: [
              {
                id: 'api-health',
                name: 'Health check',
                collection: 'General',
                method: 'GET',
                url: 'https://api.example.com/health',
                headers: [
                  { key: 'Authorization', value: 'Bearer $API_TOKEN' },
                  { key: 'Content-Type', value: 'application/json' },
                ],
              },
              {
                id: 'api-users',
                name: 'List users',
                collection: 'User Management',
                method: 'GET',
                url: 'https://api.example.com/api/users',
                headers: [
                  { key: 'Authorization', value: 'Bearer $API_TOKEN' },
                  { key: 'Accept', value: 'application/json' },
                ],
              },
              {
                id: 'api-masters',
                name: 'List masters',
                collection: 'Masters',
                method: 'GET',
                url: 'https://api.example.com/api/masters',
                headers: [{ key: 'Authorization', value: 'Bearer $API_TOKEN' }],
              },
            ],
            api: {
              method: 'GET',
              url: 'https://api.example.com/health',
              headers: [
                { key: 'Authorization', value: 'Bearer $API_TOKEN' },
                { key: 'Content-Type', value: 'application/json' },
              ],
            },
          },
          {
            id: 'sec-release',
            kind: 'release',
            title: 'Prod releases',
            outlineLabel: 'Prod Releases',
            icon: 'rocket_launch',
            headingSize: 'sm',
            meta: '3 releases',
            tags: [{ text: 'prod', color: 'danger', icon: 'rocket_launch' }],
            color: 'warning',
            controls: 'release',
            rows: [
              {
                id: 'rel-fe',
                type: 'release',
                service: 'FE',
                build: 'docker',
                env: 'PROD',
                version: 'v2.14.0',
                image: 'ghcr.io/acme/web:2.14.0',
                date: '2026-12-18',
                status: 'active',
                url: 'https://app.example.com',
                commit: 'a1b2c3d',
                by: 'om',
                tags: [{ text: 'latest', color: 'success', icon: 'check_circle' }],
              },
              {
                id: 'rel-be',
                type: 'release',
                service: 'BE',
                build: 'ec2',
                env: 'PROD',
                version: 'v1.9.3',
                date: '2026-12-17',
                status: 'active',
                url: 'https://api.example.com',
                server: 'i-0a1b2c3d4e5f67890',
                region: 'ap-south-1',
                commit: '9f8e7d6',
                by: 'om',
                tags: [{ text: 'api', color: 'secondary', icon: 'dns' }],
              },
              {
                id: 'rel-mail',
                type: 'release',
                service: 'MAIL',
                build: 'docker',
                env: 'PROD',
                version: 'v0.8.1',
                image: 'ghcr.io/acme/mail:0.8.1',
                date: '2026-12-10',
                status: 'rolled_back',
                by: 'om',
                notes: 'Rolled back after SMTP timeouts',
              },
            ],
          },
        ],
      },
      {
        id: 'config',
        title: 'config.env',
        icon: 'key',
        type: 'doc',
        custom: false,
        description: 'Local environment keys for the example service.',
        rows: [{ id: 'config-row-1', code: 'API_BASE_URL=https://api.example.com' }],
      },
      {
        id: 'workflows',
        title: 'workflows.md',
        icon: 'receipt_long',
        type: 'doc',
        custom: false,
        description: 'Build and test commands used by the example project.',
        rows: [{ id: 'workflows-row-1', code: 'npm run build && npm test' }],
      },
      {
        id: 'commands',
        title: 'commands.txt',
        icon: 'code',
        type: 'doc',
        custom: false,
        description: 'Frequently used container commands.',
        rows: [{ id: 'commands-row-1', code: 'docker compose up -d --build' }],
      },
      {
        id: 'snippets',
        title: 'snippets.lib',
        icon: 'library_books',
        type: 'library',
        custom: false,
        description: 'Shared syntax-highlighted snippets across all your projects.',
        cards: [
          {
            id: 'lib-ts',
            title: 'Retry Async Fetch',
            lang: 'typescript',
            code:
              'export async function retry<T>(fn: () => Promise<T>, tries = 3) {\n' +
              '  try { return await fn(); }\n' +
              '  catch (e) { return tries <= 1 ? Promise.reject(e) : retry(fn, tries - 1); }\n' +
              '}',
          },
          {
            id: 'lib-sql',
            title: 'Active Database Locks',
            lang: 'sql',
            code: "SELECT pid, state, query FROM pg_stat_activity\nWHERE state != 'idle';",
          },
          { id: 'lib-bash', title: 'Prune Stopped Containers', lang: 'bash', code: 'docker system prune -af --volumes' },
          {
            id: 'lib-python',
            title: 'Pretty Print JSON Pipe',
            lang: 'python',
            code: 'python3 -m json.tool --indent 2 response.json',
          },
        ],
      },
    ],
  };

  const SECTION_ICON = {
    command: 'tag',
    link: 'link',
    credential: 'person',
    env: 'terminal',
    snippet: 'code',
    api: 'api',
    release: 'rocket_launch',
    note: 'description',
  };

  // Only icons bundled with the offline Material Symbols subset are offered.
  const SECTION_ICON_CHOICES = [
    'description',
    'tag',
    'link',
    'person',
    'terminal',
    'code',
    'api',
    'rocket_launch',
    'deployed_code',
    'dns',
    'key',
    'folder',
    'shield',
    'library_books',
    'storefront',
    'admin_panel_settings',
    'support_agent',
    'receipt_long',
    'output',
    'settings',
  ];

  const AVAILABLE_SECTION_ICONS = new Set(SECTION_ICON_CHOICES);

  function normalizeSectionIcon(rawSection) {
    const kind = SECTION_ICON[rawSection.kind] ? rawSection.kind : 'note';
    const icon = String(rawSection.icon || '');
    return AVAILABLE_SECTION_ICONS.has(icon) ? icon : SECTION_ICON[kind];
  }

  function createDefaultWorkspace() {
    const workspace = clone(SEED);
    const project = {
      id: 'project-example',
      name: 'Example project',
      envPath: '',
      activeTabId: workspace.activeTabId,
      tabs: workspace.tabs,
    };
    workspace.activeWorkspaceId = 'workspace-default';
    workspace.activeProjectId = project.id;
    workspace.workspaces = [
      {
        id: 'workspace-default',
        name: 'My Workspace',
        activeProjectId: project.id,
        projects: [project],
      },
    ];
    return workspace;
  }

  function countTokens(sections) {
    const counts = { credential: 0, link: 0, command: 0, env: 0, snippet: 0, api: 0, release: 0, all: 0 };
    for (const section of sections || []) {
      for (const row of section.rows || []) {
        switch (row.type) {
          case 'credential':
            counts.credential += 1;
            break;
          case 'link':
            counts.link += 1;
            break;
          case 'command':
            counts.command += 1;
            break;
          case 'env':
          case 'ssh':
            counts.env += 1;
            break;
          case 'snippet':
            counts.snippet += 1;
            break;
          case 'release':
            counts.release += 1;
            break;
          default:
            break;
        }
      }
      if (section.kind === 'api') counts.api += (section.requests || []).length || 1;
    }
    counts.all =
      counts.credential +
      counts.link +
      counts.command +
      counts.env +
      counts.snippet +
      counts.api +
      counts.release;
    return counts;
  }

  function sectionTokenCount(section) {
    if (!section) return 0;
    if (section.kind === 'api') return (section.requests || []).length || 1;
    return (section.rows || []).filter((row) => row.type !== 'check').length;
  }

  function metaForKind(kind, count) {
    switch (kind) {
      case 'credential':
        return `${count} account${count === 1 ? '' : 's'}`;
      case 'link':
        return `${count} link${count === 1 ? '' : 's'}`;
      case 'env':
        return `${count} variable${count === 1 ? '' : 's'}`;
      case 'snippet':
        return `${count} snippet${count === 1 ? '' : 's'}`;
      case 'command':
        return count === 1 ? '1 command' : `${count} commands`;
      case 'api':
        return count === 1 ? '1 request' : `${count} requests`;
      case 'release':
        return count === 1 ? '1 release' : `${count} releases`;
      default:
        return `${count} note${count === 1 ? '' : 's'}`;
    }
  }

  const URL_RE = /^https?:\/\/\S+$/i;
  const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
  const KEY_VALUE_RE = /^([A-Z][A-Z0-9_]{1,63})=(.*)$/;
  const PASSWORD_RE = /^(?:pass(?:word)?)\s*[-:=]\s*(.+)$/i;
  const COMMAND_RE =
    /^(?:make|npm|pnpm|yarn|docker|docker-compose|git|curl|ssh|scp|stripe|python3?|node|npx|kubectl|aws|gcloud|psql|mysql|redis-cli|systemctl|brew|choco|winget|terraform|helm|bash|sh|powershell|pwsh|cd|ls|cat|tail|grep|rg)\b/i;

  function looksLikeCommand(line) {
    if (!COMMAND_RE.test(line)) return false;
    if (URL_RE.test(line)) return false;
    if (line.includes('=') && KEY_VALUE_RE.test(line)) return false;
    return true;
  }

  const FORMAT_SECTION_ORDER = ['note', 'credential', 'link', 'env', 'command', 'snippet', 'api', 'check'];
  const FORMAT_SECTION_INFO = {
    note: {
      title: 'Overview',
      kind: 'note',
      icon: 'description',
      tags: [{ text: 'notes', color: 'neutral', icon: 'description' }],
    },
    credential: {
      title: 'Credentials',
      kind: 'credential',
      icon: 'person',
      tags: [{ text: 'auth', color: 'warning', icon: 'key' }],
    },
    link: {
      title: 'Links',
      kind: 'link',
      icon: 'link',
      tags: [{ text: 'links', color: 'tertiary', icon: 'link' }],
    },
    env: {
      title: 'Environment variables',
      kind: 'env',
      icon: 'terminal',
      tags: [{ text: 'env', color: 'secondary', icon: 'terminal' }],
      controls: 'env',
    },
    command: {
      title: 'Commands',
      kind: 'command',
      icon: 'terminal',
      tags: [{ text: 'commands', color: 'primary', icon: 'terminal' }],
    },
    snippet: {
      title: 'Code snippets',
      kind: 'snippet',
      icon: 'code',
      tags: [{ text: 'code', color: 'primary', icon: 'code' }],
      controls: 'snippets',
    },
    api: {
      title: 'API requests',
      kind: 'api',
      icon: 'api',
      tags: [{ text: 'api', color: 'secondary', icon: 'api' }],
    },
    release: {
      title: 'Prod releases',
      kind: 'release',
      icon: 'rocket_launch',
      tags: [{ text: 'release', color: 'warning', icon: 'rocket_launch' }],
      controls: 'release',
    },
    check: {
      title: 'Checklist',
      kind: 'note',
      icon: 'receipt_long',
      tags: [{ text: 'checklist', color: 'success', icon: 'check_circle' }],
    },
  };
  const FORMAT_CATEGORY_RE =
    /^(links?|urls?|credentials?|accounts?|env|environment|environment variables|commands?|scripts?|snippets?|code|api|api requests?|endpoints?|prod releases?|releases?|deployments?|notes?|overview|checklist|todos?|tasks?)\s*:?\s*$/i;
  const FORMAT_API_RE = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+(\S+)\s*$/i;
  const FORMAT_INLINE_URL_RE = /https?:\/\/[^\s)>\]]+/i;
  const FORMAT_CODE_FENCE_RE = /^```([A-Za-z0-9_+#.-]*)\s*$/;

  function formatCategoryKind(label) {
    const text = String(label || '').toLowerCase();
    if (/^(link|url)/.test(text)) return 'link';
    if (/^(credential|account)/.test(text)) return 'credential';
    if (/^(env|environment)/.test(text)) return 'env';
    if (/^(command|script)/.test(text)) return 'command';
    if (/^(snippet|code)/.test(text)) return 'snippet';
    if (/^(api|endpoint)/.test(text)) return 'api';
    if (/^(prod\s+)?release/.test(text) || /^deployment/.test(text)) return 'release';
    if (/^(checklist|todo|task)/.test(text)) return 'check';
    return 'note';
  }

  function formatCredentialBadges(text) {
    const badges = [];
    const group = String(text || '').match(/\(([^)]+)\)/);
    if (group) {
      for (const piece of group[1].split(',')) {
        const value = piece.trim();
        if (!value) continue;
        const upper = value.toUpperCase();
        if (/^(ADMIN|MANAGER|EMPLOYEE|LEVEL\s*\d+|SUPER\s*ADMIN)$/.test(upper)) {
          badges.push({ text: upper, tone: upper === 'ADMIN' ? 'status' : 'neutral' });
        }
      }
    }
    if (String(text || '').includes('✅') || /verified/i.test(text || '')) {
      badges.push({ text: 'Verified', tone: 'success', icon: 'check_circle' });
    }
    return badges;
  }

  function applyFormatMetadata(sections) {
    for (const section of sections) {
      const rows = section.rows || [];
      const onlyChecklist = rows.length > 0 && rows.every((row) => row.type === 'check');
      const hasChecklist = rows.some((row) => row.type === 'check');
      const info = onlyChecklist
        ? FORMAT_SECTION_INFO.check
        : FORMAT_SECTION_INFO[section.kind] || (hasChecklist ? FORMAT_SECTION_INFO.check : FORMAT_SECTION_INFO.note);
      if (!section.tags?.length) section.tags = normalizeTags(info.tags);
      if (!section.controls && info.controls) section.controls = info.controls;
    }
    return sections;
  }

  /**
   * Deterministic formatter for pasted notes. Existing headings/metadata are preserved;
   * otherwise lines are grouped into typed sections so the smart editor renders useful controls.
   */
  function formatPlainNote(title, raw) {
    const source = String(raw || '').replace(/\r\n?/g, '\n');
    const lines = source.split('\n');
    const hasStructure = lines.some(
      (line) => /^#{1,6}\s+\S/.test(line.trim()) || /<!--\s*devpad:/.test(line)
    );
    if (hasStructure) {
      const sections = applyFormatMetadata(parseRawNote(title, source));
      return {
        text: sectionsToMarkdown({ sections }),
        sections: sections.length,
        rows: sections.reduce((total, section) => total + (section.rows?.length || 0), 0),
      };
    }

    const buckets = new Map();
    const hints = new Map();
    let pendingLabel = '';
    const add = (kind, row) => {
      if (!buckets.has(kind)) buckets.set(kind, []);
      buckets.get(kind).push(row);
    };
    const addRequest = (request) => {
      if (!buckets.has('api')) buckets.set('api', []);
      buckets.get('api').push(request);
    };
    const flushLabel = () => {
      if (!pendingLabel) return;
      add('note', { id: uid('row'), type: 'note', text: pendingLabel });
      pendingLabel = '';
    };
    const hostLabel = (url) => {
      try {
        return new URL(url).hostname.replace(/^www\./, '');
      } catch {
        return 'Link';
      }
    };

    for (let index = 0; index < lines.length; index += 1) {
      const rawLine = lines[index].trim();
      if (!rawLine) continue;
      const line = rawLine.replace(/^[-*•]\s+/, '');

      const fence = line.match(FORMAT_CODE_FENCE_RE);
      if (fence) {
        const code = [];
        while (index + 1 < lines.length && !lines[index + 1].trim().startsWith('```')) {
          index += 1;
          code.push(lines[index]);
        }
        if (index + 1 < lines.length) index += 1;
        const snippetTitle = pendingLabel || `Snippet ${(buckets.get('snippet')?.length || 0) + 1}`;
        pendingLabel = '';
        add('snippet', {
          id: uid('row'),
          type: 'snippet',
          title: snippetTitle,
          lang: fence[1] || 'text',
          code: code.join('\n'),
        });
        continue;
      }

      const api = line.match(FORMAT_API_RE);
      if (api) {
        flushLabel();
        const headers = [];
        while (index + 1 < lines.length) {
          const next = lines[index + 1].trim();
          const header = next.match(/^(?:[-*•]\s*)?([A-Za-z][A-Za-z0-9-]*)\s*:\s*(.+)$/);
          const hasBullet = /^[-*•]\s+/.test(next);
          if (
            !header ||
            /^https?$/i.test(header[1]) ||
            (!hasBullet && FORMAT_INLINE_URL_RE.test(header[2]))
          ) {
            break;
          }
          headers.push({ key: header[1], value: header[2] });
          index += 1;
        }
        addRequest({
          id: uid('api'),
          name: `Request ${(buckets.get('api')?.length || 0) + 1}`,
          method: api[1].toUpperCase(),
          url: api[2],
          headers,
        });
        continue;
      }

      const category = line.match(FORMAT_CATEGORY_RE);
      if (category) {
        const kind = formatCategoryKind(category[1]);
        hints.set(kind, line.replace(/:\s*$/, '').trim() || FORMAT_SECTION_INFO[kind].title);
        continue;
      }

      if (/^[A-Za-z][A-Za-z0-9 &()/.+-]{0,60}:$/.test(line)) {
        pendingLabel = line.slice(0, -1).trim();
        continue;
      }

      const env = line.match(KEY_VALUE_RE) || line.match(/^export\s+([A-Z][A-Z0-9_]{1,63})=(.*)$/);
      if (env) {
        flushLabel();
        add('env', {
          id: uid('row'),
          type: 'env',
          key: env[1],
          value: env[2].trim(),
          scope: /prod/i.test(env[2]) ? 'PROD' : 'STAGING',
        });
        continue;
      }

      const markdownLink = line.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)/);
      if (markdownLink) {
        if (pendingLabel && markdownLink[1].trim()) flushLabel();
        add('link', {
          id: uid('row'),
          type: 'link',
          label: markdownLink[1].trim() || pendingLabel,
          url: markdownLink[2].trim(),
        });
        pendingLabel = '';
        continue;
      }

      const urlMatch = line.match(FORMAT_INLINE_URL_RE);
      if (urlMatch) {
        const url = urlMatch[0].replace(/[.,;]$/, '');
        const prefix = line.slice(0, urlMatch.index).replace(/[-:]\s*$/, '').trim();
        if (prefix && pendingLabel) flushLabel();
        add('link', {
          id: uid('row'),
          type: 'link',
          label: prefix || pendingLabel || hostLabel(url),
          url,
        });
        pendingLabel = '';
        continue;
      }

      const email = line.match(EMAIL_RE);
      if (email) {
        flushLabel();
        const after = line.slice(email[0].length);
        let password = '';
        const sameLine = after.match(PASSWORD_RE);
        if (sameLine) password = sameLine[1].trim();
        if (!password && index + 1 < lines.length) {
          const nextPassword = lines[index + 1].trim().match(PASSWORD_RE);
          if (nextPassword) {
            password = nextPassword[1].trim();
            index += 1;
          }
        }
        add('credential', {
          id: uid('row'),
          type: 'credential',
          email: email[0],
          password,
          badges: formatCredentialBadges(after),
        });
        continue;
      }

      const check = line.match(/^(?:[-*•]\s*)?\[([ xX])\]\s*(.*)$/);
      if (check) {
        flushLabel();
        add('check', {
          id: uid('row'),
          type: 'check',
          text: check[2],
          done: check[1].toLowerCase() === 'x',
        });
        continue;
      }

      if (looksLikeCommand(line)) {
        flushLabel();
        add('command', { id: uid('row'), type: 'command', command: line });
        continue;
      }

      const bullet = line.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/);
      if (bullet) {
        flushLabel();
        add('note', { id: uid('row'), type: 'note', text: bullet[1] });
        continue;
      }

      if (pendingLabel) {
        flushLabel();
      }
      add('note', { id: uid('row'), type: 'note', text: line });
    }
    flushLabel();

    const sections = [];
    for (const kind of FORMAT_SECTION_ORDER) {
      const rows = buckets.get(kind) || [];
      if (!rows.length) continue;
      const info = FORMAT_SECTION_INFO[kind];
      const actualKind = info.kind;
      const titleForSection = hints.get(kind) || info.title;
      const section = {
        id: uid('sec'),
        kind: actualKind,
        title: titleForSection,
        outlineLabel: titleForSection,
        icon: info.icon,
        headingSize: sections.length === 0 && kind === 'note' ? 'lg' : 'md',
        meta: metaForKind(actualKind, rows.length),
        badge: null,
        tags: normalizeTags(info.tags),
        controls: info.controls || null,
        rows: kind === 'api' ? [] : rows,
        requests: [],
        collections: [],
        activeRequestId: '',
        api: null,
      };
      if (kind === 'api') {
        section.requests = rows;
        section.collections = attachApiCollections(section.requests, []);
        section.api = rows[0];
        section.activeRequestId = rows[0].id;
      }
      sections.push(section);
    }

    return {
      text: sectionsToMarkdown({ sections: applyFormatMetadata(sections) }),
      sections: sections.length,
      rows: sections.reduce((total, section) => total + (section.rows?.length || 0), 0),
    };
  }

  function buildOllamaPrompt(title, raw) {
    return [
      'You are a deterministic note formatter for DevPad++, a developer notes app.',
      'Convert the raw notes into clean Markdown. Return ONLY Markdown, with no explanation and no wrapper code fence.',
      '',
      'Formatting rules:',
      '- Use "## Section" headings. Group related content into sections such as Overview, Links, Credentials, Environment variables, Commands, Code snippets, API requests, Checklist.',
      '- Links: write "Label: https://example.com".',
      '- Credentials: write the email on one line, then "Password - value" on the next. Never invent credentials.',
      '- Environment variables: write KEY=value.',
      '- Commands: put each command on its own line; use fenced bash blocks only for multi-line scripts.',
      '- Snippets: write a title line, then a fenced code block with the language.',
      '- API requests: write "METHOD https://example.com/path", then "- Header: value" lines; separate requests with a blank line.',
      '- Checklists: write "- [ ] item" or "- [x] item".',
      '- Preserve every fact, secret and line of content. Do not add notes, commentary or devpad metadata comments.',
      '',
      `Note title: ${String(title || 'Untitled note')}`,
      '',
      'Raw notes:',
      String(raw || ''),
    ].join('\n');
  }

  function inferKind(section) {
    const types = new Set((section.rows || []).map((row) => row.type));
    if (types.has('release')) return 'release';
    if (types.has('credential')) return 'credential';
    if (types.has('snippet')) return 'snippet';
    if (types.has('env') || types.has('ssh')) return 'env';
    if (types.has('link')) return 'link';
    if (types.has('command')) return 'command';
    return 'note';
  }

  // Release rows are stored as fenced `release` blocks inside the section.
  const RELEASE_FIELD_ORDER = [
    'service',
    'build',
    'env',
    'version',
    'image',
    'date',
    'status',
    'server',
    'region',
    'url',
    'commit',
    'by',
    'notes',
  ];

  const RELEASE_DEFAULTS = {
    service: '',
    build: 'docker',
    env: 'PROD',
    version: '',
    image: '',
    date: '',
    status: 'active',
    server: '',
    region: '',
    url: '',
    commit: '',
    by: '',
    notes: '',
  };

  function normalizeReleaseFields(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const fields = {};
    for (const key of RELEASE_FIELD_ORDER) {
      fields[key] = String(source[key] ?? '')
        .replace(/\r\n?/g, '\n')
        .trim();
    }
    if (!fields.build) fields.build = RELEASE_DEFAULTS.build;
    if (!fields.env) fields.env = RELEASE_DEFAULTS.env;
    if (!fields.status) fields.status = RELEASE_DEFAULTS.status;
    return fields;
  }

  function parseReleaseBlock(blockLines) {
    const fields = { ...RELEASE_DEFAULTS };
    let currentKey = '';
    for (const rawLine of blockLines || []) {
      const line = String(rawLine);
      if (!line.trim()) continue;
      const match = line.match(/^\s*([A-Za-z][A-Za-z0-9_]*)\s*:\s*(.*)$/);
      const key = match ? match[1].toLowerCase() : '';
      if (match && RELEASE_FIELD_ORDER.includes(key)) {
        currentKey = key;
        fields[key] = match[2];
        continue;
      }
      if (currentKey === 'notes') fields.notes += `${fields.notes ? '\n' : ''}${line.trim()}`;
    }
    return normalizeReleaseFields(fields);
  }

  /**
   * Turns pasted Notepad++ text into smart sections. Recognises headings, links,
   * emails + passwords, KEY=value pairs, shell commands and plain notes.
   */
  function parseRawNote(title, raw) {
    const sections = [];
    let current = null;
    let pendingLabel = '';
    let pendingBadges = [];
    let pendingSectionMeta = null;
    let pendingRowMeta = null;
    let pendingSnippetTitle = '';
    const apiLineRe = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+(.+)$/i;

    const mergeBadges = (...lists) => {
      const result = [];
      const seen = new Set();
      for (const list of lists) {
        for (const entry of Array.isArray(list) ? list : []) {
          const badge = typeof entry === 'string' ? { text: entry } : entry;
          const text = String(badge?.text || '').trim();
          if (!text || seen.has(text.toLowerCase())) continue;
          seen.add(text.toLowerCase());
          result.push({
            text,
            tone: String(badge.tone || 'neutral'),
            ...(badge.icon ? { icon: String(badge.icon) } : {}),
          });
        }
      }
      return result;
    };

    const ensureSection = (heading, meta = pendingSectionMeta) => {
      const sectionMeta = meta && typeof meta === 'object' ? meta : {};
      const requestedKind = SECTION_ICON[sectionMeta.kind] ? sectionMeta.kind : '';
      const kind = requestedKind || 'command';
      const icon = normalizeSectionIcon({ kind, icon: sectionMeta.icon });
      current = {
        id: typeof sectionMeta.id === 'string' && sectionMeta.id ? sectionMeta.id : uid('sec'),
        kind,
        title: heading || String(sectionMeta.title || '') || stripExtension(title) || 'Untitled note',
        outlineLabel: String(sectionMeta.outlineLabel || ''),
        icon,
        headingSize: ['lg', 'md', 'sm'].includes(sectionMeta.headingSize)
          ? sectionMeta.headingSize
          : sections.length === 0
            ? 'lg'
            : 'md',
        meta: String(sectionMeta.meta || ''),
        badge:
          sectionMeta.badge && sectionMeta.badge.text
            ? { text: String(sectionMeta.badge.text), tone: String(sectionMeta.badge.tone || 'status') }
            : null,
        tags: normalizeTags(sectionMeta.tags),
        color: TAG_COLORS.includes(sectionMeta.color) ? sectionMeta.color : 'neutral',
        view: sectionMeta.view === 'raw' ? 'raw' : 'gui',
        viewMode: sectionMeta.viewMode === 'markdown' && requestedKind === 'note' ? 'markdown' : 'gui',
        collapsed: sectionMeta.collapsed === true,
        controls: ['env', 'snippets', 'api', 'release'].includes(sectionMeta.controls)
          ? sectionMeta.controls
          : null,
        rows: [],
        requests: [],
        collections: [],
        _markdownLines: [],
        activeRequestId: typeof sectionMeta.activeRequestId === 'string' ? sectionMeta.activeRequestId : '',
        _requestMeta: Array.isArray(sectionMeta.requests) ? sectionMeta.requests.map(normalizeApiRequest) : [],
        _collectionMeta: Array.isArray(sectionMeta.collections) ? sectionMeta.collections.slice() : [],
        _kindFromMeta: Boolean(requestedKind),
        _iconFromMeta: Boolean(sectionMeta.icon),
        _metaFromSource: typeof sectionMeta.meta === 'string',
        _apiDetected: false,
      };
      sections.push(current);
      pendingSectionMeta = null;
      pendingLabel = '';
      pendingBadges = [];
      pendingRowMeta = null;
      pendingSnippetTitle = '';
      return current;
    };

    const rowFromMeta = (type, fields = {}) => {
      const meta = pendingRowMeta && typeof pendingRowMeta === 'object' ? pendingRowMeta : {};
      const { v, ...metaFields } = meta;
      const row = {
        ...metaFields,
        ...fields,
        id: metaFields.id || uid('row'),
        type: fields.type || metaFields.type || type,
      };
      row.tags = normalizeTags(row.tags);
      if (row.badges) row.badges = mergeBadges(row.badges);
      pendingRowMeta = null;
      return row;
    };

    const lastCredential = () => {
      for (let i = sections.length - 1; i >= 0; i -= 1) {
        const rows = sections[i].rows || [];
        for (let j = rows.length - 1; j >= 0; j -= 1) {
          if (rows[j].type === 'credential') return rows[j];
        }
      }
      return null;
    };

    const lines = splitMetaLines(raw).split('\n');

    for (let index = 0; index < lines.length; index += 1) {
      const sourceLine = lines[index];
      const rawLine = sourceLine.trim();
      const metadata = parseMetaLine(rawLine);

      // Markdown-mode Notes sections keep their body verbatim as one document
      // (blank lines and list markers included); only fenced blocks become rows.
      if (
        current &&
        current.viewMode === 'markdown' &&
        current.kind === 'note' &&
        !metadata &&
        !/^#{1,6}\s+/.test(rawLine)
      ) {
        current._markdownLines.push(sourceLine.replace(/\s+$/, ''));
        if (/^```/.test(rawLine)) {
          const fenceLang = rawLine.slice(3).trim().toLowerCase();
          const code = [];
          while (index + 1 < lines.length && !lines[index + 1].trim().startsWith('```')) {
            index += 1;
            code.push(lines[index].replace(/\s+$/, ''));
          }
          if (index + 1 < lines.length) index += 1;
          current.rows.push(rowFromMeta('snippet', { type: 'snippet', title: '', lang: fenceLang, code: code.join('\n') }));
        }
        continue;
      }

      if (!sourceLine.trim()) continue;
      if (metadata?.kind === 'section') {
        pendingSectionMeta = metadata.value;
        pendingRowMeta = null;
        pendingSnippetTitle = '';
        continue;
      }
      if (metadata?.kind === 'row') {
        pendingRowMeta = metadata.value;
        pendingSnippetTitle = '';
        continue;
      }

      const line = rawLine.replace(/^[-*•]\s+/, '');

      const heading = line.match(/^#{1,6}\s+(.+)$/);
      if (heading) {
        ensureSection(heading[1].trim(), pendingSectionMeta);
        continue;
      }

      if (!current) ensureSection(stripExtension(title) || 'Untitled note', pendingSectionMeta);

      // Commands with metadata are stored as fenced blocks so multi-line
      // commands, labels and the shell/tool tag survive a raw round trip.
      if (line.startsWith('```') && pendingRowMeta?.type === 'command') {
        const lang = line.slice(3).trim() || String(pendingRowMeta.lang || '');
        const code = [];
        while (index + 1 < lines.length && !lines[index + 1].trim().startsWith('```')) {
          index += 1;
          code.push(lines[index]);
        }
        if (index + 1 < lines.length) index += 1;
        current.rows.push(rowFromMeta('command', { type: 'command', command: code.join('\n'), lang }));
        continue;
      }

      if (pendingRowMeta?.type === 'snippet' && !line.startsWith('```') && !pendingSnippetTitle) {
        pendingSnippetTitle = line;
        continue;
      }

      if (line.startsWith('```') && pendingRowMeta?.type === 'snippet') {
        const lang = line.slice(3).trim() || String(pendingRowMeta.lang || '');
        const code = [];
        while (index + 1 < lines.length && !lines[index + 1].trim().startsWith('```')) {
          index += 1;
          code.push(lines[index]);
        }
        if (index + 1 < lines.length) index += 1;
        current.rows.push(
          rowFromMeta('snippet', {
            type: 'snippet',
            title: pendingSnippetTitle || String(pendingRowMeta.title || '') || 'Snippet',
            lang,
            code: code.join('\n'),
          })
        );
        pendingSnippetTitle = '';
        continue;
      }

      // Release records are stored as ```release blocks of `key: value` lines.
      if (line.startsWith('```') && (pendingRowMeta?.type === 'release' || /^```\s*release\b/i.test(line))) {
        if (/^```\s*release\b/i.test(line) && current.kind !== 'release') {
          current.kind = 'release';
          current._kindFromMeta = true;
        }
        const blockLines = [];
        while (index + 1 < lines.length && !lines[index + 1].trim().startsWith('```')) {
          index += 1;
          blockLines.push(lines[index]);
        }
        if (index + 1 < lines.length) index += 1;
        const fields = parseReleaseBlock(blockLines);
        current.rows.push(rowFromMeta('release', { type: 'release', ...fields }));
        continue;
      }

      if (current.kind === 'api') {
        const requestLine = line.match(apiLineRe);
        if (requestLine) {
          const requestIndex = current.requests.length;
          const requestMeta = current._requestMeta[requestIndex] || {};
          current.requests.push({
            ...normalizeApiRequest(requestMeta),
            method: requestLine[1].toUpperCase(),
            url: requestLine[2].trim(),
            headers: [],
          });
          current._kindFromMeta = true;
          current._apiDetected = true;
          pendingRowMeta = null;
          continue;
        }
        // Fenced request body (json / text / form) attached to the last request.
        if (line.startsWith('```') && current.requests.length) {
          const fenceLang = line.slice(3).trim().toLowerCase();
          const code = [];
          while (index + 1 < lines.length && !lines[index + 1].trim().startsWith('```')) {
            index += 1;
            code.push(lines[index]);
          }
          if (index + 1 < lines.length) index += 1;
          const request = current.requests[current.requests.length - 1];
          request.body = code.join('\n');
          request.bodyType = fenceLang === 'json' ? 'json' : fenceLang === 'x-www-form-urlencoded' || fenceLang === 'form' ? 'form' : 'text';
          pendingRowMeta = null;
          continue;
        }
        const header =
          rawLine.match(/^[-*•]\s*([^:]+):\s*(.*)$/) || line.match(/^([^:]+):\s*(.*)$/);
        if (header && current.requests.length) {
          current.requests[current.requests.length - 1].headers.push({
            key: header[1].trim(),
            value: header[2].trim(),
          });
          pendingRowMeta = null;
          continue;
        }
      }

      const apiCandidate = line.match(apiLineRe);
      if (apiCandidate && URL_RE.test(apiCandidate[2].trim())) {
        current.kind = 'api';
        current._kindFromMeta = true;
        current._apiDetected = true;
        const requestIndex = current.requests.length;
        const requestMeta = current._requestMeta[requestIndex] || {};
        current.requests.push({
          ...normalizeApiRequest(requestMeta),
          method: apiCandidate[1].toUpperCase(),
          url: apiCandidate[2].trim(),
          headers: [],
        });
        pendingRowMeta = null;
        continue;
      }

      const check = line.match(/^\[([ xX])\]\s*(.*)$/);
      if (check) {
        current.rows.push(
          rowFromMeta('check', {
            type: 'check',
            text: check[2],
            done: check[1].toLowerCase() === 'x',
          })
        );
        continue;
      }

      const inlineLink = line.match(/^(.{1,120}?):\s*(https?:\/\/\S+)$/i);
      if (inlineLink) {
        current.rows.push(
          rowFromMeta('link', {
            type: 'link',
            label: inlineLink[1].trim(),
            url: inlineLink[2].replace(/[.,;]$/, ''),
          })
        );
        pendingLabel = '';
        continue;
      }

      const markdownLink = line.match(/^\[([^\]]+)\]\((https?:\/\/\S+)\)$/);
      if (markdownLink) {
        current.rows.push(
          rowFromMeta('link', {
            type: 'link',
            label: markdownLink[1].trim(),
            url: markdownLink[2].replace(/[.,;]$/, ''),
          })
        );
        pendingLabel = '';
        continue;
      }

      if (/^[A-Za-z][A-Za-z0-9 &()/.+-]{0,60}:$/.test(line) && !URL_RE.test(line)) {
        pendingLabel = line.slice(0, -1).trim();
        continue;
      }

      const password = line.match(PASSWORD_RE);
      if (password) {
        const target = lastCredential();
        if (target) target.password = password[1].trim();
        else current.rows.push(rowFromMeta('note', { type: 'note', text: line }));
        continue;
      }

      if (URL_RE.test(line)) {
        const url = line.replace(/[.,;]$/, '');
        const fallbackLabel = (() => {
          try {
            return new URL(url).hostname.replace(/^www\./, '');
          } catch {
            return 'Link';
          }
        })();
        current.rows.push(
          rowFromMeta('link', {
            type: 'link',
            label: pendingLabel || fallbackLabel,
            url,
          })
        );
        pendingLabel = '';
        continue;
      }

      if (EMAIL_RE.test(line)) {
        const email = line.match(EMAIL_RE)[0];
        const rest = line.slice(line.indexOf(email) + email.length);
        const badges = mergeBadges(pendingRowMeta?.badges, pendingBadges);
        const group = rest.match(/\(([^)]+)\)/);
        if (group) {
          for (const piece of group[1].split(',')) {
            const text = piece.trim();
            if (!text) continue;
            const upper = text.toUpperCase();
            if (/^(ADMIN|MANAGER|EMPLOYEE|LEVEL\s*\d+|SUPER\s*ADMIN)$/.test(upper)) {
              badges.push({ text: upper, tone: upper === 'ADMIN' ? 'status' : 'neutral' });
            }
          }
        }
        if (rest.includes('✅') || /verified/i.test(rest)) {
          badges.push({ text: 'Verified', tone: 'success', icon: 'check_circle' });
        }
        current.rows.push(
          rowFromMeta('credential', {
            type: 'credential',
            email,
            password: '',
            badges: mergeBadges(badges),
          })
        );
        pendingBadges = [];
        continue;
      }

      const kv = line.match(KEY_VALUE_RE);
      if (kv) {
        const metaScope = pendingRowMeta?.scope === 'PROD' ? 'PROD' : pendingRowMeta?.scope === 'STAGING' ? 'STAGING' : '';
        current.rows.push(
          rowFromMeta('env', {
            type: 'env',
            key: kv[1],
            value: kv[2].trim(),
            scope: metaScope || (/prod/i.test(kv[2]) ? 'PROD' : 'STAGING'),
          })
        );
        continue;
      }

      if (/^\(.*\)$/.test(line)) {
        pendingBadges = line
          .replace(/[()]/g, '')
          .split(',')
          .map((piece) => piece.trim())
          .filter(Boolean)
          .map((text) => ({ text: text.toUpperCase(), tone: 'neutral' }));
        continue;
      }

      if (/^ssh\s+/i.test(line)) {
        const metaScope = pendingRowMeta?.scope === 'PROD' ? 'PROD' : pendingRowMeta?.scope === 'STAGING' ? 'STAGING' : 'STAGING';
        current.rows.push(rowFromMeta('ssh', { type: 'ssh', command: line, scope: metaScope }));
        continue;
      }

      if (looksLikeCommand(line)) {
        current.rows.push(rowFromMeta('command', { type: 'command', command: line }));
        continue;
      }

      current.rows.push(rowFromMeta('note', { type: 'note', text: line }));
    }

    if (!sections.length) ensureSection(stripExtension(title));

    for (const section of sections) {
      if (!section._kindFromMeta && !section._apiDetected) section.kind = inferKind(section);
      if (section.kind === 'note' && section.viewMode === 'markdown') {
        const bodyLines = (section._markdownLines || []).slice();
        // Trim only leading/trailing blank lines; interior blanks are content.
        while (bodyLines.length && !bodyLines[0].trim()) bodyLines.shift();
        while (bodyLines.length && !bodyLines[bodyLines.length - 1].trim()) bodyLines.pop();
        if (bodyLines.length) {
          section.rows = [
            {
              id: section.rows[0]?.id || uid('row'),
              type: 'note',
              text: bodyLines.join('\n'),
            },
          ];
        }
        section.rows = section.rows.map((row) => ({ ...row, type: row.type === 'check' ? 'check' : 'note' }));
      }
      if (!section._iconFromMeta) section.icon = SECTION_ICON[section.kind] || SECTION_ICON.note;
      if (!section._metaFromSource) section.meta = metaForKind(section.kind, sectionTokenCount(section));
      if (section.kind === 'release' && !section.controls) section.controls = 'release';

      if (section.kind === 'api') {
        const metaRequests = section._requestMeta || [];
        const parsedRequests = section.requests || [];
        const requests = parsedRequests.length
          ? parsedRequests.map((request, index) => {
              const requestMeta = metaRequests[index] || {};
              return normalizeApiRequest({
                ...requestMeta,
                ...request,
                id: requestMeta.id || request.id,
                name: requestMeta.name || request.name,
                headers: request.headers?.length ? request.headers : requestMeta.headers || [],
                body: request.body || requestMeta.body || '',
                bodyType: request.body ? request.bodyType : requestMeta.bodyType || 'json',
              });
            })
          : metaRequests;
        section.requests = requests.length ? requests : [normalizeApiRequest({})];
        section.collections = attachApiCollections(section.requests, [
          ...(section._collectionMeta || []),
          ...section.requests.map((request) => request.collection),
        ]);
        section.api = section.requests[0];
        section.activeRequestId = section.activeRequestId || section.requests[0].id;
      } else {
        section.requests = [];
        section.collections = [];
        section.api = null;
        section.activeRequestId = '';
      }

      section.rows = section.rows.map((row) => {
        if (row.type === 'credential' && row.password === undefined) row.password = '';
        return row;
      });
      normalizeMarkdownSection(section);
      delete section._requestMeta;
      delete section._collectionMeta;
      delete section._markdownLines;
      delete section._kindFromMeta;
      delete section._iconFromMeta;
      delete section._metaFromSource;
      delete section._apiDetected;
    }

    return sections;
  }

  function normalizeCustomThemes(raw) {
    return (Array.isArray(raw) ? raw : [])
      .filter((spec) => spec && typeof spec === 'object')
      .map((spec) => ({
        id: typeof spec.id === 'string' ? spec.id : '',
        name: String(spec.name || '').slice(0, 80),
        mode: spec.mode === 'light' ? 'light' : 'dark',
        palette: (Array.isArray(spec.palette) ? spec.palette : []).slice(0, 4).map(String),
        ...(spec.roles && typeof spec.roles === 'object' ? { roles: spec.roles } : {}),
        ...(spec.colors && typeof spec.colors === 'object' ? { colors: spec.colors } : {}),
      }))
      .filter((spec) => spec.id && spec.name && spec.palette.length);
  }

  function normalizeCustomSyntaxThemes(raw) {
    return (Array.isArray(raw) ? raw : [])
      .filter((spec) => spec && typeof spec === 'object')
      .map((spec) => {
        const id = typeof spec.id === 'string' ? spec.id : '';
        const name = String(spec.name || '').trim().slice(0, 80);
        if (!id || !name) return null;
        const colors = {};
        const sources = [spec.colors, spec.syntax, spec.editor, spec.markdown];
        for (const source of sources) {
          if (!source || typeof source !== 'object') continue;
          for (const [key, value] of Object.entries(source)) {
            const normalizedKey = String(key).replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
            const hex = String(value || '')
              .trim()
              .replace(/^#/, '');
            const validHex = /^[0-9a-f]{6}$/i.test(hex) ? `#${hex.toUpperCase()}` : '';
            if (validHex) colors[normalizedKey] = validHex;
          }
        }
        if (!Object.keys(colors).length) return null;
        return {
          id,
          name,
          mode: spec.mode === 'light' ? 'light' : 'dark',
          colors,
        };
      })
      .filter(Boolean);
  }

  function normalizeSettings(raw) {
    return {
      defaultSaveDir: typeof raw?.defaultSaveDir === 'string' ? raw.defaultSaveDir : DEFAULT_SETTINGS.defaultSaveDir,
      confirmDelete: raw?.confirmDelete !== false,
      reopenLastNote: raw?.reopenLastNote !== false,
      themeId: typeof raw?.themeId === 'string' && raw.themeId ? raw.themeId : DEFAULT_SETTINGS.themeId,
      customThemes: normalizeCustomThemes(raw?.customThemes),
      syntaxThemeId:
        typeof raw?.syntaxThemeId === 'string' && raw.syntaxThemeId.trim()
          ? raw.syntaxThemeId.trim().toLowerCase()
          : DEFAULT_SETTINGS.syntaxThemeId,
      customSyntaxThemes: normalizeCustomSyntaxThemes(raw?.customSyntaxThemes),
      ollamaEnabled: raw?.ollamaEnabled === true,
      ollamaUrl:
        typeof raw?.ollamaUrl === 'string' && raw.ollamaUrl.trim()
          ? raw.ollamaUrl.trim()
          : DEFAULT_SETTINGS.ollamaUrl,
      ollamaModel:
        typeof raw?.ollamaModel === 'string' && raw.ollamaModel.trim()
          ? raw.ollamaModel.trim()
          : DEFAULT_SETTINGS.ollamaModel,
      hideRawMeta: raw?.hideRawMeta === true,
      rawEditorLanguage:
        typeof raw?.rawEditorLanguage === 'string' && raw.rawEditorLanguage.trim()
          ? raw.rawEditorLanguage.trim().toLowerCase()
          : DEFAULT_SETTINGS.rawEditorLanguage,
      rawHighlighting: raw?.rawHighlighting !== false,
    };
  }

  function normalizeTabList(rawTabs) {
    const seen = new Set();
    const tabs = [];

    for (const candidate of Array.isArray(rawTabs) ? rawTabs : []) {
      if (!candidate || typeof candidate !== 'object') continue;
      const id = typeof candidate.id === 'string' && candidate.id ? candidate.id : uid('tab');
      if (seen.has(id)) continue;
      seen.add(id);

      const tab = {
        id,
        title: String(candidate.title || 'Untitled note'),
        icon: String(candidate.icon || 'description'),
        type: ['smart', 'doc', 'library', 'settings', 'env'].includes(candidate.type) ? candidate.type : 'doc',
        custom: Boolean(candidate.custom),
      };

      if (tab.type === 'smart') {
        const sections = Array.isArray(candidate.sections) ? candidate.sections : [];
        tab.sections = sections
          .filter((section) => section && typeof section === 'object')
          .map((section) => {
            const requests = normalizeSectionRequests(section);
            const collections = attachApiCollections(requests, section.collections);
            const normalized = {
              id: typeof section.id === 'string' ? section.id : uid('sec'),
              kind: SECTION_ICON[section.kind] ? section.kind : 'note',
              title: String(section.title || 'Section'),
              outlineLabel: String(section.outlineLabel || ''),
              icon: normalizeSectionIcon(section),
              headingSize: ['lg', 'md', 'sm'].includes(section.headingSize) ? section.headingSize : 'sm',
              meta: String(section.meta || ''),
              badge:
                section.badge && section.badge.text
                  ? { text: String(section.badge.text), tone: String(section.badge.tone || 'status') }
                  : null,
              tags: normalizeTags(section.tags),
              color: TAG_COLORS.includes(section.color) ? section.color : 'neutral',
              view: section.view === 'raw' ? 'raw' : 'gui',
              viewMode: section.viewMode === 'markdown' && section.kind === 'note' ? 'markdown' : 'gui',
              collapsed: section.collapsed === true,
              controls: ['env', 'snippets', 'api', 'release'].includes(section.controls)
                ? section.controls
                : section.kind === 'release'
                  ? 'release'
                  : null,
              rows: (Array.isArray(section.rows) ? section.rows : [])
                .filter((row) => row && typeof row === 'object')
                .map((row) => ({
                  ...row,
                  id: typeof row.id === 'string' ? row.id : uid('row'),
                  tags: normalizeTags(row.tags),
                })),
              api:
                section.api && typeof section.api === 'object'
                  ? {
                      method: String(section.api.method || 'GET'),
                      url: String(section.api.url || ''),
                      headers: (Array.isArray(section.api.headers) ? section.api.headers : [])
                        .filter((header) => header && typeof header === 'object')
                        .map((header) => ({ key: String(header.key || ''), value: String(header.value || '') })),
                    }
                  : null,
              requests,
              collections,
              activeRequestId: typeof section.activeRequestId === 'string' ? section.activeRequestId : '',
            };
            normalizeMarkdownSection(normalized);
            return normalized;
          });
        if (!tab.sections.length) {
          tab.sections = [
            {
              id: uid('sec'),
              kind: 'note',
              title: stripExtension(tab.title),
              icon: 'description',
              headingSize: 'lg',
              meta: '',
              badge: null,
              tags: [],
              collapsed: typeof section.collapsed === 'boolean' ? section.collapsed : false,
              controls: null,
              rows: [],
              requests: [],
              activeRequestId: '',
            },
          ];
        }
        tab.rawText = typeof candidate.rawText === 'string' ? candidate.rawText : '';
        tab.view = candidate.view === 'raw' ? 'raw' : 'smart';
      } else if (tab.type === 'doc') {
        tab.description = String(candidate.description || '');
        tab.rows = (Array.isArray(candidate.rows) ? candidate.rows : [])
          .filter((row) => row && typeof row === 'object')
          .map((row) => ({ id: typeof row.id === 'string' ? row.id : uid('row'), code: String(row.code || '') }));
      } else if (tab.type === 'library') {
        tab.description = String(candidate.description || '');
        tab.cards = (Array.isArray(candidate.cards) ? candidate.cards : [])
          .filter((card) => card && typeof card === 'object')
          .map((card) => ({
            id: typeof card.id === 'string' ? card.id : uid('card'),
            title: String(card.title || 'Snippet'),
            lang: String(card.lang || 'text'),
            code: String(card.code || ''),
          }));
      }

      tabs.push(tab);
    }

    return tabs;
  }

  function starterSection(title) {
    return {
      id: uid('sec'),
      kind: 'note',
      title: stripExtension(title) || 'Notes',
      icon: 'description',
      headingSize: 'lg',
      meta: '',
      badge: null,
      tags: [],
      controls: null,
      rows: [],
      requests: [],
      activeRequestId: '',
    };
  }

  function createStarterTab(fileName) {
    const title = String(fileName || 'Notes.md');
    const section = starterSection(title);
    return {
      id: uid('tab'),
      title,
      icon: 'description',
      type: 'smart',
      custom: true,
      sections: [section],
      rawText: sectionsToMarkdown({ sections: [section] }),
      view: 'smart',
    };
  }

  function createStarterProject(name, envPath = '') {
    const projectName = String(name || 'New project').trim().slice(0, 80) || 'New project';
    const tab = createStarterTab(`${projectName}.md`);
    return {
      id: uid('project'),
      name: projectName,
      envPath: String(envPath || '').trim(),
      activeTabId: tab.id,
      tabs: [tab],
    };
  }

  function createStarterWorkspace(name) {
    const workspaceName = String(name || 'New workspace').trim().slice(0, 80) || 'New workspace';
    const project = createStarterProject('Project 1');
    return {
      id: uid('workspace'),
      name: workspaceName,
      activeProjectId: project.id,
      projects: [project],
    };
  }

  function normalizeProject(raw, fallbackName) {
    const name = (String(raw?.name || fallbackName || 'Project').trim() || 'Project').slice(0, 80);
    let tabs = normalizeTabList(raw?.tabs);
    if (!tabs.length) tabs = [createStarterTab(`${name}.md`)];
    const activeTabId =
      typeof raw?.activeTabId === 'string' && tabs.some((tab) => tab.id === raw.activeTabId)
        ? raw.activeTabId
        : tabs[0].id;
    return {
      id: typeof raw?.id === 'string' && raw.id ? raw.id : uid('project'),
      name,
      envPath: typeof raw?.envPath === 'string' ? raw.envPath : '',
      activeTabId,
      tabs,
    };
  }

  function normalizeWorkspaceGroup(raw, index, usedWorkspaceIds) {
    const usedProjectIds = new Set();
    const projects = (Array.isArray(raw?.projects) ? raw.projects : [])
      .filter((project) => project && typeof project === 'object')
      .map((project, projectIndex) => {
        const normalizedProject = normalizeProject(project, `Project ${projectIndex + 1}`);
        if (usedProjectIds.has(normalizedProject.id)) normalizedProject.id = uid('project');
        usedProjectIds.add(normalizedProject.id);
        return normalizedProject;
      });
    if (!projects.length) {
      const starter = createStarterProject(`Project ${index + 1}`);
      projects.push(starter);
      usedProjectIds.add(starter.id);
    }

    const rawId = typeof raw?.id === 'string' && raw.id ? raw.id : uid('workspace');
    const activeProjectId = projects.some((project) => project.id === raw?.activeProjectId)
      ? raw.activeProjectId
      : projects[0].id;
    const group = {
      id: usedWorkspaceIds.has(rawId) ? uid('workspace') : rawId,
      name: (String(raw?.name || `Workspace ${index + 1}`).trim() || `Workspace ${index + 1}`).slice(0, 80),
      activeProjectId,
      projects,
    };
    usedWorkspaceIds.add(group.id);
    return group;
  }

  function normalizeWorkspace(raw) {
    if (!raw || typeof raw !== 'object' || raw.version !== SEED_VERSION) {
      return createDefaultWorkspace();
    }

    const legacyTabs = normalizeTabList(raw.tabs);
    let workspaces = [];

    if (Array.isArray(raw.workspaces) && raw.workspaces.length) {
      const usedWorkspaceIds = new Set();
      workspaces = raw.workspaces
        .filter((workspace) => workspace && typeof workspace === 'object')
        .map((workspace, index) => normalizeWorkspaceGroup(workspace, index, usedWorkspaceIds));
    }

    if (!workspaces.length) {
      if (!legacyTabs.length) return createDefaultWorkspace();
      const project = {
        id: uid('project'),
        name: 'Project 1',
        envPath: '',
        activeTabId:
          typeof raw.activeTabId === 'string' && legacyTabs.some((tab) => tab.id === raw.activeTabId)
            ? raw.activeTabId
            : legacyTabs[0].id,
        tabs: legacyTabs,
      };
      workspaces = [
        {
          id: uid('workspace'),
          name: 'My Workspace',
          activeProjectId: project.id,
          projects: [project],
        },
      ];
    }

    const activeWorkspaceId = workspaces.some((workspace) => workspace.id === raw.activeWorkspaceId)
      ? raw.activeWorkspaceId
      : workspaces[0].id;
    const activeWorkspace = workspaces.find((workspace) => workspace.id === activeWorkspaceId) || workspaces[0];
    const activeProjectId =
      typeof raw.activeProjectId === 'string' &&
      activeWorkspace.projects.some((project) => project.id === raw.activeProjectId)
        ? raw.activeProjectId
        : activeWorkspace.activeProjectId;
    activeWorkspace.activeProjectId = activeProjectId;
    const activeProject =
      activeWorkspace.projects.find((project) => project.id === activeProjectId) || activeWorkspace.projects[0];
    const tabs = activeProject.tabs;
    const activeTabId =
      typeof raw.activeTabId === 'string' && tabs.some((tab) => tab.id === raw.activeTabId)
        ? raw.activeTabId
        : tabs.some((tab) => tab.id === activeProject.activeTabId)
          ? activeProject.activeTabId
          : tabs[0].id;
    activeProject.activeTabId = activeTabId;

    return {
      version: SEED_VERSION,
      activeTabId,
      view: raw.view === 'raw' ? 'raw' : 'smart',
      settings: normalizeSettings(raw.settings),
      tabs,
      activeWorkspaceId,
      activeProjectId,
      workspaces,
    };
  }

  function duplicateTab(tab) {
    const copy = clone(tab);
    copy.id = uid('tab');
    copy.custom = true;
    copy.title = tab.title.includes('.')
      ? tab.title.replace(/(\.[a-z0-9]+)$/i, '-copy$1')
      : `${tab.title} copy`;
    if (copy.type === 'smart') {
      copy.sections = (copy.sections || []).map((section) => {
        const requests = (section.requests || []).map((request) => ({
          ...request,
          id: uid('api'),
          headers: (request.headers || []).map((header) => ({ ...header })),
        }));
        return {
          ...section,
          id: uid('sec'),
          rows: (section.rows || []).map((row) => ({ ...row, id: uid('row') })),
          api: section.api
            ? { ...section.api, headers: (section.api.headers || []).map((header) => ({ ...header })) }
            : null,
          requests,
          activeRequestId: requests[0]?.id || '',
        };
      });
    } else if (copy.type === 'doc') {
      copy.rows = (copy.rows || []).map((row) => ({ ...row, id: uid('row') }));
    } else if (copy.type === 'library') {
      copy.cards = (copy.cards || []).map((card) => ({ ...card, id: uid('card') }));
    }
    return copy;
  }

  function sectionMetadata(section) {
    const requests = (section.requests || (section.api ? [section.api] : [])).map((request) => ({
      id: request.id || '',
      name: request.name || '',
      collection: normalizeApiCollectionName(request.collection) || DEFAULT_API_COLLECTION,
      method: request.method || 'GET',
      url: request.url || '',
      headers: (request.headers || []).map((header) => ({
        key: header.key || '',
        value: header.value || '',
      })),
      body: request.body || '',
      bodyType: request.bodyType || 'json',
    }));
    const isApi = section.kind === 'api' || requests.length > 0 || (Array.isArray(section.collections) && section.collections.length > 0);
    const collections = isApi ? attachApiCollections(requests, section.collections) : [];
    return {
      v: 1,
      id: section.id || '',
      kind: section.kind || 'note',
      title: section.title || '',
      outlineLabel: section.outlineLabel || '',
      icon: section.icon || '',
      headingSize: section.headingSize || 'sm',
      meta: section.meta || '',
      badge: section.badge || null,
      tags: normalizeTags(section.tags),
      color: TAG_COLORS.includes(section.color) ? section.color : 'neutral',
      view: section.view === 'raw' ? 'raw' : 'gui',
      viewMode: section.kind === 'note' && section.viewMode === 'markdown' ? 'markdown' : 'gui',
      collapsed: section.collapsed === true,
      collapsed: section.collapsed === true,
      controls: section.controls || null,
      activeRequestId: section.activeRequestId || '',
      ...(isApi ? { collections } : {}),
      requests,
    };
  }

  function rowMetadata(row) {
    const meta = {
      v: 1,
      id: row.id || '',
      type: row.type || 'note',
    };
    if (row.tags?.length) meta.tags = normalizeTags(row.tags);
    if (row.badges?.length) meta.badges = row.badges;
    if (row.scope) meta.scope = row.scope;
    if (row.done !== undefined) meta.done = Boolean(row.done);
    if (row.type === 'snippet') {
      meta.title = row.title || '';
      meta.lang = row.lang || '';
    }
    if (row.type === 'command') {
      if (row.label) meta.label = row.label;
      if (row.lang) meta.lang = row.lang;
    }
    return meta;
  }

  function sectionsToMarkdown(tab) {
    const lines = [];
    for (const section of tab.sections || []) {
      lines.push(metaLine('section', sectionMetadata(section)));
      lines.push(`## ${section.title || 'Section'}`);
      if (isMarkdownSection(section)) {
        const row = (section.rows || [])[0];
        const text = row && row.type === 'note' ? String(row.text || '') : sectionMarkdownText(section);
        if (text.trim()) lines.push(text.replace(/\s+$/, ''));
        lines.push('');
        continue;
      }
      if (section.kind === 'api') {
        const requests = (section.requests || []).length
          ? section.requests
          : section.api
            ? [section.api]
            : [];
        for (const request of requests) {
          lines.push(`${request.method || 'GET'} ${request.url || ''}`.trim());
          for (const header of request.headers || []) {
            if (header.key) lines.push(`- ${header.key}: ${header.value}`);
          }
          if (request.body) {
            const fenceLang = request.bodyType === 'json' ? 'json' : request.bodyType === 'form' ? 'x-www-form-urlencoded' : 'text';
            lines.push('```' + fenceLang);
            lines.push(request.body);
            lines.push('```');
          }
          lines.push('');
        }
        continue;
      }
      for (const row of section.rows || []) {
        lines.push(metaLine('row', rowMetadata(row)));
        switch (row.type) {
          case 'command':
            if (row.lang || row.label || String(row.command || '').includes('\n')) {
              lines.push('```' + (row.lang || ''));
              lines.push(row.command || '');
              lines.push('```');
            } else {
              lines.push(row.command || '');
            }
            break;
          case 'check':
            lines.push(`- [${row.done ? 'x' : ' '}] ${row.text || ''}`);
            break;
          case 'link':
            lines.push(`${row.label || ''}: ${row.url || ''}`);
            break;
          case 'credential':
            lines.push(row.email || '');
            if (row.password) lines.push(`Password - ${row.password}`);
            break;
          case 'env':
            lines.push(`${row.key || ''}=${row.value || ''}`);
            break;
          case 'ssh':
            lines.push(row.command || '');
            break;
          case 'snippet':
            lines.push(row.title || '');
            lines.push('```' + (row.lang || ''));
            lines.push(row.code || '');
            lines.push('```');
            break;
          case 'release': {
            const fields = normalizeReleaseFields(row);
            lines.push('```release');
            for (const key of RELEASE_FIELD_ORDER) {
              if (fields[key]) lines.push(`${key}: ${fields[key]}`);
            }
            lines.push('```');
            break;
          }
          default:
            lines.push(row.text || '');
        }
      }
      lines.push('');
    }
    return lines.join('\n').trim();
  }

  function syncTabRawText(tab) {
    if (!tab || tab.type !== 'smart') return '';
    tab.rawText = sectionsToMarkdown(tab);
    return tab.rawText;
  }

  function serializeTab(tab) {
    if (!tab) return '';
    if (tab.type === 'smart') return tab.rawText || sectionsToMarkdown(tab);
    if (tab.type === 'doc') return [tab.description, '', ...(tab.rows || []).map((row) => row.code)].join('\n').trim();
    if (tab.type === 'library') {
      return (tab.cards || [])
        .map((card) => `## ${card.title}\n\n\`\`\`${card.lang}\n${card.code}\n\`\`\``)
        .join('\n\n');
    }
    return '';
  }

  function exportFileName(tab) {
    if (!tab) return 'note.md';
    const title = tab.title || 'note';
    if (/\.[a-z0-9]+$/i.test(title)) return title;
    if (tab.type === 'library' || tab.type === 'doc') return `${title}.txt`;
    return `${title}.md`;
  }

  const ENV_ENTRY_RE = /^(\s*)(export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=\s*(.*)$/;
  const ENV_COMMENT_ENTRY_RE = /^(\s*)(#\s*)(export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=\s*(.*)$/;

  function decodeEnvValue(raw) {
    const text = String(raw ?? '');
    const trimmed = text.trim();
    if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
      const body = trimmed.slice(1, -1);
      const value = body
        .replace(/\\n/g, '\n')
        .replace(/\\r/g, '\r')
        .replace(/\\t/g, '\t')
        .replace(/\\"/g, '"')
        .replace(/\\\\/g, '\\');
      return { value, quote: '"' };
    }
    if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
      return { value: trimmed.slice(1, -1), quote: "'" };
    }
    return { value: text, quote: '' };
  }

  function encodeEnvValue(entry) {
    const value = String(entry.value ?? '');
    if (entry.quote === '"') {
      return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r')}"`;
    }
    if (entry.quote === "'" && !value.includes("'")) return `'${value}'`;
    if (value && /[\s#"'\\]/.test(value)) {
      return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r')}"`;
    }
    return value;
  }

  function splitEnvValueAndComment(raw) {
    const text = String(raw ?? '');
    const leadingMatch = text.match(/^\s*/);
    const leading = leadingMatch ? leadingMatch[0] : '';
    const body = text.slice(leading.length);
    if (body.startsWith('"') || body.startsWith("'")) {
      const quote = body[0];
      let end = -1;
      for (let index = 1; index < body.length; index += 1) {
        if (body[index] === '\\' && quote === '"') {
          index += 1;
          continue;
        }
        if (body[index] === quote) {
          end = index;
          break;
        }
      }
      if (end !== -1) {
        const after = body.slice(end + 1);
        if (!after.trim()) {
          return { valueText: leading + body.slice(0, end + 1), trailingComment: after };
        }
        const commentMatch = after.match(/^(\s+#.*)$/);
        if (commentMatch) {
          return {
            valueText: leading + body.slice(0, end + 1),
            trailingComment: commentMatch[1],
          };
        }
      }
    }
    const commentMatch = body.match(/^(.*?)(\s+#.*)$/);
    if (commentMatch) {
      return { valueText: leading + commentMatch[1], trailingComment: commentMatch[2] };
    }
    return { valueText: text, trailingComment: '' };
  }

  function parseEnvText(text) {
    const source = String(text ?? '').replace(/^\uFEFF/, '');
    const eol = source.includes('\r\n') ? '\r\n' : '\n';
    const trailingNewline = /[\r\n]$/.test(source);
    const rawLines = source.length ? source.split(/\r?\n/) : [];
    if (trailingNewline) rawLines.pop();

    const lines = rawLines.map((raw) => {
      if (!raw.trim()) return { id: uid('env'), kind: 'blank', raw };
      const entry = raw.match(ENV_ENTRY_RE);
      if (entry) {
        const split = splitEnvValueAndComment(entry[4]);
        const decoded = decodeEnvValue(split.valueText);
        return {
          id: uid('env'),
          kind: 'entry',
          indent: entry[1],
          exportPrefix: entry[2] || '',
          key: entry[3],
          value: decoded.value,
          quote: decoded.quote,
          rawValue: split.valueText,
          valueDirty: false,
          trailingComment: split.trailingComment,
          commented: false,
          commentPrefix: '',
          raw,
        };
      }
      const commented = raw.match(ENV_COMMENT_ENTRY_RE);
      if (commented) {
        const split = splitEnvValueAndComment(commented[5]);
        const decoded = decodeEnvValue(split.valueText);
        return {
          id: uid('env'),
          kind: 'entry',
          indent: commented[1],
          exportPrefix: commented[3] || '',
          key: commented[4],
          value: decoded.value,
          quote: decoded.quote,
          rawValue: split.valueText,
          valueDirty: false,
          trailingComment: split.trailingComment,
          commented: true,
          commentPrefix: commented[2] || '# ',
          raw,
        };
      }
      if (/^\s*#/.test(raw)) {
        return { id: uid('env'), kind: 'comment', raw, text: raw.replace(/^\s*#\s?/, '') };
      }
      return { id: uid('env'), kind: 'other', raw };
    });

    return { lines, eol, trailingNewline };
  }

  function serializeEnvText(textState) {
    const eol = textState?.eol === '\r\n' ? '\r\n' : '\n';
    const lines = (Array.isArray(textState?.lines) ? textState.lines : []).map((line) => {
      if (line?.kind === 'entry') {
        const prefix = line.commented ? `${line.indent || ''}${line.commentPrefix || '# '}` : line.indent || '';
        const valueText =
          line.valueDirty || typeof line.rawValue !== 'string' ? encodeEnvValue(line) : line.rawValue;
        return `${prefix}${line.exportPrefix || ''}${line.key || ''}=${valueText}${line.trailingComment || ''}`;
      }
      return String(line?.raw ?? '');
    });
    const body = lines.join(eol);
    return textState?.trailingNewline && lines.length ? body + eol : body;
  }

  Object.assign(DevPad, {
    uid,
    clone,
    stripExtension,
    normalizeTags,
    TAG_COLORS,
    SECTION_ICON_CHOICES,
    methodAllowsBody,
    parseCurlCommand,
    isMarkdownSection,
    normalizeMarkdownSection,
    sectionMarkdownText,
    DEFAULT_API_COLLECTION,
    normalizeApiCollectionName,
    normalizeApiCollections,
    renderMarkdown,
    renderMarkdownInline,
    createDefaultWorkspace,
    normalizeWorkspace,
    createStarterTab,
    createStarterProject,
    createStarterWorkspace,
    splitMetaLines,
    parseRawNote,
    formatPlainNote,
    buildOllamaPrompt,
    countTokens,
    sectionTokenCount,
    metaForKind,
    normalizeReleaseFields,
    RELEASE_FIELD_ORDER,
    parseReleaseBlock,
    duplicateTab,
    serializeTab,
    sectionsToMarkdown,
    syncTabRawText,
    exportFileName,
    sectionsToMarkdown,
    parseEnvText,
    serializeEnvText,
    DEFAULT_SETTINGS,
    SECTION_ICON,
  });
})();
