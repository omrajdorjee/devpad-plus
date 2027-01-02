/* DevPad++ renderer: renders the workspace model and wires every interaction. */
(function () {
  'use strict';

  const D = window.DevPad;
  const THEMES = window.DevPad.themes || null;
  const desktop = window.desktop || null;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const esc = (value) =>
    String(value ?? '').replace(/[&<>"']/g, (ch) => {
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

  const ICON = (name, size = 14, extra = '') =>
    `<span class="material-symbols-outlined text-[${size}px] ${extra}" aria-hidden="true">${esc(name)}</span>`;

  /* ------------------------------------------------------------------ */
  /* Tags                                                               */
  /* ------------------------------------------------------------------ */

  const TAG_COLOR_CLASSES = {
    neutral: 'bg-surface-container-high text-on-surface-variant border-divider',
    primary: 'bg-primary-container text-on-primary-container border-primary/30',
    secondary: 'bg-secondary-container text-on-secondary-container border-secondary/30',
    tertiary: 'bg-tertiary-container text-on-tertiary-container border-tertiary/30',
    success: 'bg-success-container text-on-success-container border-success/30',
    warning: 'bg-warning-container text-on-warning-container border-warning/30',
    danger: 'bg-error-container text-on-error-container border-error/30',
  };

  const TAG_COLOR_OPTIONS = [
    { key: 'neutral', label: 'Neutral' },
    { key: 'primary', label: 'Primary' },
    { key: 'secondary', label: 'Secondary' },
    { key: 'tertiary', label: 'Tertiary' },
    { key: 'success', label: 'Green' },
    { key: 'warning', label: 'Amber' },
    { key: 'danger', label: 'Red' },
  ];

  const TAG_SWATCH_CLASSES = {
    neutral: 'bg-surface-container-high border-outline',
    primary: 'bg-primary border-primary',
    secondary: 'bg-secondary border-secondary',
    tertiary: 'bg-tertiary border-tertiary',
    success: 'bg-success border-success',
    warning: 'bg-warning border-warning',
    danger: 'bg-error border-error',
  };

  const TAG_ICON_OPTIONS = [
    { key: '', label: 'No icon' },
    { key: 'tag', label: 'Tag' },
    { key: 'bolt', label: 'Bolt' },
    { key: 'key', label: 'Key' },
    { key: 'link', label: 'Link' },
    { key: 'check_circle', label: 'Check' },
    { key: 'warning', label: 'Warning' },
    { key: 'person', label: 'Person' },
    { key: 'code', label: 'Code' },
    { key: 'terminal', label: 'Terminal' },
    { key: 'shield', label: 'Secure' },
    { key: 'admin_panel_settings', label: 'Admin' },
    { key: 'storefront', label: 'Store' },
    { key: 'support_agent', label: 'Support' },
    { key: 'api', label: 'API' },
    { key: 'description', label: 'Note' },
    { key: 'receipt_long', label: 'Receipt' },
    { key: 'library_books', label: 'Library' },
    { key: 'folder_open', label: 'Folder' },
    { key: 'output', label: 'Output' },
    { key: 'download', label: 'Download' },
    { key: 'refresh', label: 'Refresh' },
    { key: 'settings', label: 'Settings' },
  ];

  const TAG_ICON_KEYS = new Set(TAG_ICON_OPTIONS.map((option) => option.key).filter(Boolean));

  const SECTION_ICON_OPTIONS = D.SECTION_ICON_CHOICES || [];

  const SECTION_BEHAVIOURS = [
    { kind: 'note', label: 'Notes', icon: 'description' },
    { kind: 'command', label: 'Commands', icon: 'terminal' },
    { kind: 'link', label: 'Links', icon: 'link' },
    { kind: 'credential', label: 'Credentials', icon: 'person' },
    { kind: 'env', label: 'Environment & SSH', icon: 'key' },
    { kind: 'snippet', label: 'Code snippets', icon: 'code' },
    { kind: 'api', label: 'API tester', icon: 'api' },
    { kind: 'release', label: 'Prod releases', icon: 'rocket_launch' },
  ];

  const ROW_TYPE_BY_SECTION = {
    link: 'link',
    credential: 'credential',
    env: 'env',
    snippet: 'snippet',
    command: 'command',
    release: 'release',
    note: 'note',
  };

  const TAG_COLOR_KEYS = new Set(Object.keys(TAG_COLOR_CLASSES));

  // Per-section raw/GUI mode is persisted on each section as `section.view`.
  function sectionView(section) {
    return section?.view === 'raw' ? 'raw' : 'gui';
  }

  // Notes sections can render as one Markdown document (`viewMode: 'markdown'`).
  function isMarkdownSection(section) {
    return Boolean(section && section.kind === 'note' && section.viewMode === 'markdown');
  }

  function sectionMarkdownText(section) {
    if (typeof D.sectionMarkdownText === 'function') return D.sectionMarkdownText(section);
    const rows = Array.isArray(section?.rows) ? section.rows : [];
    if (rows.length <= 1 && rows[0]?.type === 'note') return String(rows[0].text || '');
    return rows
      .map((row) => (row.type === 'check' ? `- [${row.done ? 'x' : ' '}] ${row.text || ''}` : String(row.text || '')))
      .filter((text) => text.trim())
      .join('\n\n');
  }

  // The global raw/GUI mode is per note: remember which notes were last edited
  // as raw text so switching tabs (or restarting the app) restores it.
  function rememberRawNote(tabId) {
    if (!tabId) return;
    state.rawNotes.add(tabId);
    const tab = state.workspace?.tabs?.find((entry) => entry.id === tabId);
    if (tab) tab.view = 'raw';
  }

  function forgetRawNote(tabId) {
    if (!tabId) return;
    state.rawNotes.delete(tabId);
    const tab = state.workspace?.tabs?.find((entry) => entry.id === tabId);
    if (tab) tab.view = 'smart';
  }

  const RAW_META_LINE_RE = /^\s*<!--\s*devpad:(?:section|row|tab)\b[\s\S]*?-->\s*$/;
  const RAW_META_SPAN_RE = /<!--\s*devpad:(?:section|row|tab)\b[\s\S]*?-->/g;

  function isMetaLine(line) {
    return RAW_META_LINE_RE.test(line);
  }

  /**
   * Guarantees metadata comments sit on their own line: text that follows a
   * `-->` on the same line starts a new line. Shared with the parser so editing
   * and parsing repair old or hand-edited notes the same way.
   */
  function splitMetaLines(text) {
    return D.splitMetaLines(text);
  }

  // Splits raw Markdown into lines, tagging hidden devpad metadata so the editor
  // can paint it as a comment (or drop it when "hide metadata" is on).
  function rawLines(text, hideMeta = false) {
    return splitMetaLines(text)
      .split('\n')
      .map((line) => ({ line, meta: isMetaLine(line) }))
      .filter((entry) => !(hideMeta && entry.meta));
  }

  function visibleRawText(text, hideMeta = false) {
    return rawLines(text, hideMeta)
      .map((entry) => entry.line)
      .join('\n');
  }

  function stripRawMeta(text) {
    return String(text ?? '')
      .replace(/^\s*<!--\s*devpad:(?:section|row|tab)\b[\s\S]*?-->\s*$\n?/gm, '')
      .replace(/\n{3,}/g, '\n\n');
  }

  function metaLineHtml(line) {
    return `<span class="raw-meta-line">${esc(line)}</span>`;
  }

  function rawHighlightHtml(lines, options = {}) {
    // Every line ends with a newline so metadata never shares a line with content.
    const language = options.language || 'markdown';
    const highlighting = options.highlighting !== false;
    return lines
      .map((entry) => {
        if (entry.meta) return `${metaLineHtml(entry.line)}\n`;
        if (!highlighting || !D.highlight) return `${esc(entry.line)}\n`;
        return `${D.highlight.highlightCode(entry.line, language)}\n`;
      })
      .join('');
  }

  /* ------------------------------------------------------------------ */
  /* Raw editor commands (VS Code-style keybindings)                    */
  /* ------------------------------------------------------------------ */

  const SHORTCUT_GROUPS = [
    {
      title: 'Basic editing',
      items: [
        ['Ctrl+X', 'Cut line (empty selection)'],
        ['Ctrl+C', 'Copy line (empty selection)'],
        ['Alt+↑ / ↓', 'Move line up/down'],
        ['Shift+Alt+↓ / ↑', 'Copy line up/down'],
        ['Ctrl+Shift+K', 'Delete line'],
        ['Ctrl+Enter', 'Insert line below'],
        ['Ctrl+Shift+Enter', 'Insert line above'],
        ['Ctrl+Shift+\\', 'Jump to matching bracket'],
        ['Ctrl+] / [', 'Indent/outdent line'],
        ['Home / End', 'Go to beginning/end of line'],
        ['Ctrl+Home', 'Go to beginning of file'],
        ['Ctrl+End', 'Go to end of file'],
        ['Ctrl+↑ / ↓', 'Scroll line up/down'],
        ['Alt+PgUp / PgDn', 'Scroll page up/down'],
        ['Ctrl+K Ctrl+C', 'Add line comment'],
        ['Ctrl+K Ctrl+U', 'Remove line comment'],
        ['Ctrl+/', 'Toggle line comment'],
        ['Alt+Z', 'Toggle word wrap'],
      ],
    },
  ];

  function lineCommentPrefix(textarea) {
    const tab = activeTab();
    const section = textarea.dataset.sectionRaw
      ? tab?.sections?.find((entry) => entry.id === textarea.dataset.sectionRaw)
      : null;
    const tag = String(section?.rows?.find((row) => row.type === 'command')?.lang || '').toLowerCase();
    if (/sql/.test(tag)) return '-- ';
    if (/powershell|pwsh/.test(tag)) return '# ';
    return /json|text|md/.test(tag) ? '' : '# ';
  }

  // Replaces the current value through execCommand so native undo keeps working.
  function replaceRawValue(textarea, value, selectionStart, selectionEnd) {
    textarea.focus();
    textarea.select();
    const inserted = document.execCommand('insertText', false, value);
    if (!inserted) textarea.value = value;
    if (typeof selectionStart === 'number') {
      textarea.setSelectionRange(selectionStart, typeof selectionEnd === 'number' ? selectionEnd : selectionStart);
    }
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function lineOffsets(text) {
    const offsets = [0];
    for (let i = 0; i < text.length; i += 1) if (text[i] === '\n') offsets.push(i + 1);
    return offsets;
  }

  function lineIndexAt(offsets, pos) {
    let index = 0;
    for (let i = 0; i < offsets.length; i += 1) {
      if (offsets[i] <= pos) index = i;
      else break;
    }
    return index;
  }

  // Whole-line span of the selection as line indices (a trailing selection
  // endpoint at column 0 does not pull in the following line).
  function selectionLines(textarea) {
    const value = textarea.value;
    const offsets = lineOffsets(value);
    const first = lineIndexAt(offsets, textarea.selectionStart);
    let last = lineIndexAt(offsets, textarea.selectionEnd);
    if (textarea.selectionEnd > textarea.selectionStart && textarea.selectionEnd === offsets[last] && last > first) {
      last -= 1;
    }
    return { offsets, first, last };
  }

  // Character span of the selected whole lines, including the trailing newline
  // when another line follows.
  function rawLineRange(textarea) {
    const value = textarea.value;
    const { offsets, first, last } = selectionLines(textarea);
    const start = offsets[first];
    const end = last + 1 < offsets.length ? offsets[last + 1] : value.length;
    return { start, end, first, last };
  }

  function selectionWithinLines(textarea, offsets, first) {
    const lineStart = offsets[first];
    return { start: textarea.selectionStart - lineStart, end: textarea.selectionEnd - lineStart };
  }

  function moveRawLines(textarea, direction) {
    const value = textarea.value;
    const lines = value.split('\n');
    const { offsets, first, last } = selectionLines(textarea);
    const count = last - first + 1;
    if (direction < 0 && first === 0) return;
    if (direction > 0 && last >= lines.length - 1) return;

    const rel = selectionWithinLines(textarea, offsets, first);
    const block = lines.slice(first, last + 1);
    let target;
    if (direction < 0) {
      target = first - 1;
      lines.splice(target, count + 1, ...block, lines[target]);
    } else {
      target = first + 1;
      lines.splice(first, count + 1, lines[last + 1], ...block);
    }
    const next = lines.join('\n');
    const nextOffsets = lineOffsets(next);
    const base = nextOffsets[target];
    const blockLength = block.join('\n').length;
    const clamp = (offset) => base + Math.min(Math.max(0, offset), blockLength);
    replaceRawValue(textarea, next, clamp(rel.start), clamp(rel.end));
  }

  function copyRawLines(textarea, direction) {
    const value = textarea.value;
    const lines = value.split('\n');
    const { offsets, first, last } = selectionLines(textarea);
    const count = last - first + 1;
    const rel = selectionWithinLines(textarea, offsets, first);
    const block = lines.slice(first, last + 1);
    const target = direction < 0 ? first : last + 1;
    lines.splice(target, 0, ...block);
    const next = lines.join('\n');
    const nextOffsets = lineOffsets(next);
    const newBase = nextOffsets[direction < 0 ? first : last + 1];
    const blockLength = block.join('\n').length;
    const clamp = (offset) => newBase + Math.min(Math.max(0, offset), blockLength);
    replaceRawValue(textarea, next, clamp(rel.start), clamp(rel.end));
  }

  function deleteRawLines(textarea) {
    const value = textarea.value;
    const lines = value.split('\n');
    const { first, last } = selectionLines(textarea);
    lines.splice(first, last - first + 1);
    const next = lines.join('\n');
    const nextOffsets = lineOffsets(next);
    const caretLine = Math.min(first, nextOffsets.length - 1);
    const caret = nextOffsets[caretLine];
    replaceRawValue(textarea, next, caret, caret);
  }

  // Ctrl+Enter / Ctrl+Shift+Enter: insert an indented blank line below or above.
  function insertRawLine(textarea, below) {
    const value = textarea.value;
    const offsets = lineOffsets(value);
    const line = lineIndexAt(offsets, below ? textarea.selectionEnd : textarea.selectionStart);
    const lineStart = offsets[line];
    const lineEnd = line + 1 < offsets.length ? offsets[line + 1] - 1 : value.length;
    const indent = /^[ \t]*/.exec(value.slice(lineStart, lineEnd))[0];
    if (below) {
      const at = lineEnd;
      const next = `${value.slice(0, at)}\n${indent}${value.slice(at)}`;
      const caret = at + 1 + indent.length;
      replaceRawValue(textarea, next, caret, caret);
    } else {
      const at = lineStart;
      const next = `${value.slice(0, at)}${indent}\n${value.slice(at)}`;
      const caret = at + indent.length;
      replaceRawValue(textarea, next, caret, caret);
    }
  }

  function indentRawLines(textarea, outdent) {
    const value = textarea.value;
    const lines = value.split('\n');
    const { offsets, first, last } = selectionLines(textarea);
    const step = textarea.dataset.indent === 'tab' ? '\t' : '  ';
    for (let i = first; i <= last; i += 1) {
      lines[i] = outdent
        ? lines[i].replace(/^(\t| {1,2})/, '')
        : lines[i].length
          ? step + lines[i]
          : lines[i];
    }
    const next = lines.join('\n');
    const nextOffsets = lineOffsets(next);
    let start = nextOffsets[first];
    let end = last + 1 < nextOffsets.length ? nextOffsets[last + 1] - 1 : next.length;
    if (textarea.selectionStart === textarea.selectionEnd) {
      // Keep the caret on the same character column of the edited line.
      const rel = textarea.selectionStart - offsets[first];
      const lineStart = nextOffsets[first];
      const lineEnd = first + 1 < nextOffsets.length ? nextOffsets[first + 1] - 1 : next.length;
      const caret = lineStart + Math.min(rel, lineEnd - lineStart);
      start = caret;
      end = caret;
    }
    replaceRawValue(textarea, next, start, end);
  }

  function toggleRawComment(textarea, force) {
    const prefix = lineCommentPrefix(textarea);
    if (!prefix) {
      showToast('Comments are not supported for this language');
      return;
    }
    const value = textarea.value;
    const lines = value.split('\n');
    const { first, last } = selectionLines(textarea);
    const target =
      force ||
      (() => {
        const selected = lines.slice(first, last + 1);
        return selected.every((line) => !line.trim() || line.trimStart().startsWith(prefix.trim())) ? 'remove' : 'add';
      })();
    for (let i = first; i <= last; i += 1) {
      const line = lines[i];
      if (target === 'add') {
        lines[i] = line.trim() ? prefix + line : line;
      } else {
        const index = line.indexOf(prefix.trim());
        if (index !== -1) {
          const removeAt = index + prefix.trim().length;
          lines[i] = (line.slice(0, index) + line.slice(removeAt)).replace(/^ /, '');
        }
      }
    }
    const next = lines.join('\n');
    const nextOffsets = lineOffsets(next);
    const start = nextOffsets[first];
    const end = last + 1 < nextOffsets.length ? nextOffsets[last + 1] - 1 : next.length;
    replaceRawValue(textarea, next, start, end);
  }

  function jumpToMatchingBracket(textarea) {
    const value = textarea.value;
    const pairs = { '(': ')', '[': ']', '{': '}' };
    const reverse = { ')': '(', ']': '[', '}': '{' };
    const pos = textarea.selectionStart;
    const ch = value[pos];
    let target = pairs[ch];
    let dir = 1;
    if (!target) {
      target = reverse[value[pos - 1]];
      if (!target) return;
      dir = -1;
    }
    const open = dir === 1 ? ch : target;
    const close = dir === 1 ? target : value[pos - 1];
    let depth = 0;
    for (let i = pos; i >= 0 && i < value.length; i += dir) {
      if (value[i] === open) depth += 1;
      else if (value[i] === close) {
        depth -= 1;
        if (depth === 0) {
          textarea.setSelectionRange(i, i + 1);
          return;
        }
      }
    }
  }

  function scrollRawBy(textarea, delta) {
    textarea.scrollTop += delta;
    const layer = textarea.closest('.raw-editor')?.querySelector('.raw-editor-highlight');
    if (layer) layer.scrollTop = textarea.scrollTop;
  }

  function scrollRawLines(textarea, direction) {
    scrollRawBy(textarea, direction * 20 * 3);
  }

  function toggleRawWordWrap(textarea) {
    const wrapped = textarea.dataset.wrap !== 'off';
    textarea.dataset.wrap = wrapped ? 'off' : 'on';
    textarea.wrap = wrapped ? 'off' : 'soft';
    textarea.classList.toggle('raw-nowrap', wrapped);
    const layer = textarea.closest('.raw-editor')?.querySelector('.raw-editor-highlight');
    if (layer) layer.classList.toggle('raw-nowrap', wrapped);
    showToast(wrapped ? 'Word wrap off' : 'Word wrap on');
    textarea.focus();
  }

  /**
   * Handles the editor shortcuts. Returns true when the key was consumed.
   * `chord` carries the Ctrl+K prefix between two keystrokes.
   */
  const rawChord = { key: '', at: 0 };

  function handleRawShortcut(event, textarea) {
    const ctrl = event.ctrlKey || event.metaKey;
    const { key } = event;
    const lower = key.toLowerCase();
    const isModifier = ['Control', 'Shift', 'Alt', 'Meta', 'OS'].includes(key);
    if (isModifier) return false;

    if (rawChord.key && Date.now() - rawChord.at > 1500) rawChord.key = '';
    if (rawChord.key === 'k') {
      rawChord.key = '';
      if (ctrl && lower === 'c') {
        toggleRawComment(textarea, 'add');
        return true;
      }
      if (ctrl && lower === 'u') {
        toggleRawComment(textarea, 'remove');
        return true;
      }
      return true;
    }
    if (ctrl && !event.shiftKey && !event.altKey && lower === 'k') {
      rawChord.key = 'k';
      rawChord.at = Date.now();
      return true;
    }

    if (ctrl && !event.shiftKey && !event.altKey && lower === 'x') {
      if (textarea.selectionStart === textarea.selectionEnd) {
        const { start, end } = rawLineRange(textarea);
        textarea.setSelectionRange(start, end);
      }
      return false;
    }
    if (ctrl && !event.shiftKey && !event.altKey && lower === 'c') {
      if (textarea.selectionStart !== textarea.selectionEnd) return false;
      const caret = textarea.selectionStart;
      const { start, end } = rawLineRange(textarea);
      const text = textarea.value.slice(start, end);
      textarea.setSelectionRange(start, end);
      writeClipboard(text).then((ok) => {
        if (ok) showToast('Copied line');
        textarea.focus();
        textarea.setSelectionRange(caret, caret);
      });
      return true;
    }
    if (ctrl && event.shiftKey && lower === 'k') {
      deleteRawLines(textarea);
      return true;
    }
    if (ctrl && !event.shiftKey && key === 'Enter') {
      insertRawLine(textarea, true);
      return true;
    }
    if (ctrl && event.shiftKey && key === 'Enter') {
      insertRawLine(textarea, false);
      return true;
    }
    if (event.altKey && !ctrl && (key === 'ArrowUp' || key === 'ArrowDown')) {
      if (event.shiftKey) copyRawLines(textarea, key === 'ArrowUp' ? -1 : 1);
      else moveRawLines(textarea, key === 'ArrowUp' ? -1 : 1);
      return true;
    }
    if (ctrl && !event.altKey && (key === 'ArrowUp' || key === 'ArrowDown')) {
      scrollRawLines(textarea, key === 'ArrowUp' ? -1 : 1);
      return true;
    }
    if (event.altKey && !ctrl && (key === 'PageUp' || key === 'PageDown')) {
      scrollRawBy(textarea, (key === 'PageUp' ? -1 : 1) * Math.max(120, textarea.clientHeight - 40));
      return true;
    }
    if (ctrl && !event.shiftKey && (key === ']' || key === '[')) {
      indentRawLines(textarea, key === '[');
      return true;
    }
    if (ctrl && event.shiftKey && (key === '|' || key === '\\')) {
      jumpToMatchingBracket(textarea);
      return true;
    }
    if (ctrl && key === 'Home') {
      textarea.setSelectionRange(0, 0);
      textarea.scrollTop = 0;
      return true;
    }
    if (ctrl && key === 'End') {
      const end = textarea.value.length;
      textarea.setSelectionRange(end, end);
      textarea.scrollTop = textarea.scrollHeight;
      return true;
    }
    if (key === 'Tab' && !event.altKey) {
      indentRawLines(textarea, event.shiftKey);
      return true;
    }
    if (ctrl && (key === '/' || key === '_')) {
      toggleRawComment(textarea);
      return true;
    }
    if (event.altKey && !ctrl && lower === 'z') {
      toggleRawWordWrap(textarea);
      return true;
    }
    return false;
  }

  /**
   * Re-attaches hidden metadata after editing the visible text. Anchors are kept
   * as "insert before visible line N" positions and shifted by a line diff, so
   * metadata follows its content when lines are typed, split or removed.
   */
  function mergeHiddenMeta(oldText, newVisibleText) {
    const oldLines = String(oldText ?? '').replace(/\r\n?/g, '\n').split('\n');
    const oldVisible = [];
    const anchors = [];
    for (const line of oldLines) {
      if (isMetaLine(line)) {
        const last = anchors[anchors.length - 1];
        if (last && last.at === oldVisible.length) last.lines.push(line);
        else anchors.push({ at: oldVisible.length, lines: [line] });
      } else {
        oldVisible.push(line);
      }
    }
    if (!anchors.length) return String(newVisibleText ?? '');

    const newLines = String(newVisibleText ?? '').replace(/\r\n?/g, '\n').split('\n');
    let start = 0;
    const min = Math.min(oldVisible.length, newLines.length);
    while (start < min && oldVisible[start] === newLines[start]) start += 1;
    let oldEnd = oldVisible.length;
    let newEnd = newLines.length;
    while (oldEnd > start && newEnd > start && oldVisible[oldEnd - 1] === newLines[newEnd - 1]) {
      oldEnd -= 1;
      newEnd -= 1;
    }
    const delta = newEnd - oldEnd;

    const grouped = new Map();
    for (const anchor of anchors) {
      let at = anchor.at;
      if (at >= oldEnd) at += delta;
      else if (at > start) at = start;
      at = Math.max(0, Math.min(at, newLines.length));
      if (!grouped.has(at)) grouped.set(at, []);
      grouped.get(at).push(...anchor.lines);
    }

    const out = [];
    for (let index = 0; index < newLines.length; index += 1) {
      const meta = grouped.get(index);
      if (meta) out.push(...meta);
      out.push(newLines[index]);
    }
    const trailing = grouped.get(newLines.length);
    if (trailing) out.push(...trailing);
    return out.join('\n');
  }

  function sectionAccentClasses(color) {
    return TAG_COLOR_CLASSES[TAG_COLOR_KEYS.has(color) ? color : 'neutral'];
  }

  function sectionAccentBar(color) {
    const key = TAG_COLOR_KEYS.has(color) ? color : 'neutral';
    return (
      {
        neutral: 'bg-outline-variant',
        primary: 'bg-primary',
        secondary: 'bg-secondary',
        tertiary: 'bg-tertiary',
        success: 'bg-success',
        warning: 'bg-warning',
        danger: 'bg-error',
      }[key] || 'bg-outline-variant'
    );
  }

  function sectionAccentBorder(color) {
    const key = TAG_COLOR_KEYS.has(color) ? color : 'neutral';
    return (
      {
        neutral: 'border-l-outline-variant',
        primary: 'border-l-primary',
        secondary: 'border-l-secondary',
        tertiary: 'border-l-tertiary',
        success: 'border-l-success',
        warning: 'border-l-warning',
        danger: 'border-l-error',
      }[key] || 'border-l-outline-variant'
    );
  }

  function tagColorClasses(color) {
    return TAG_COLOR_CLASSES[TAG_COLOR_KEYS.has(color) ? color : 'neutral'];
  }

  function normalizeTags(tags) {
    return D.normalizeTags(tags).map((tag) => ({
      ...tag,
      icon: TAG_ICON_KEYS.has(tag.icon) ? tag.icon : '',
    }));
  }

  function renderTag(tag) {
    return `<span class="inline-flex items-center gap-gutter-xs px-gutter-sm py-0.5 rounded-full border ${tagColorClasses(
      tag.color
    )} font-label text-label-sm whitespace-nowrap">${tag.icon ? ICON(tag.icon, 12) : ''}<span>${esc(
      tag.text
    )}</span></span>`;
  }

  function renderTags(tags) {
    return normalizeTags(tags).map(renderTag).join('');
  }

  function tagTextList(tags) {
    return normalizeTags(tags)
      .map((tag) => tag.text)
      .join('|');
  }

  const state = {
    workspace: null,
    ui: {
      filter: 'all',
      search: '',
      envFilter: 'all',
      envSearch: '',
      snippetTags: {},
      releaseFilters: {},
      apiCollection: {},
      apiCollectionForm: null,
      libLang: 'all',
      rawEditorLanguage: 'auto',
      rawHighlighting: true,
      envFormSectionId: null,
        hideRawMeta: false,
        shortcutsOpen: false,
        rawMarkdownPreview: false,
    },
    envByProject: new Map(),
    workspaceDialog: null,
    envFileProjectId: null,
    apiRuntime: new Map(),
    scrollTop: 0,
    pendingFocus: null,
    toastTimer: null,
    saveTimer: null,
    draggedSectionId: null,
    draggedTabId: null,
    edit: null,
    themeDraft: null,
    themeEditingId: '',
    syntaxThemeDraft: null,
    syntaxThemeEditingId: '',
    appInfo: null,
    confirmAction: null,
    tabMenuTabId: null,
    renameTabId: null,
    formatDraft: null,
    formatting: false,
    sectionHeights: {},
    rawNotes: new Set(),
    windowMode: 'main',
    windowId: '',
    detachedTabId: '',
    floatingSectionId: '',
    floatingTabId: '',
    floatingMode: 'panel',
    detachedTabs: new Set(),
    ollama: { state: 'idle', message: '' },
    update: { state: 'idle', message: '', percent: 0, version: '', packaged: false, portable: false, configured: false },
  };

  /* ------------------------------------------------------------------ */
  /* Syntax highlighting                                                */
  /* ------------------------------------------------------------------ */

  const KEYWORDS = {
    bash: new Set(
      'curl ssh scp docker docker-compose make stripe python python3 node npm npx git cd ls cat tail grep sudo systemctl export echo psql kubectl aws gcloud terraform helm bash sh'.split(
        ' '
      )
    ),
    sql: new Set(
      'SELECT FROM WHERE AND OR NOT NULL IN AS ON JOIN LEFT RIGHT INNER OUTER GROUP BY ORDER LIMIT OFFSET INSERT INTO VALUES UPDATE SET DELETE CREATE TABLE ALTER DROP DISTINCT COUNT SUM AVG MIN MAX CASE WHEN THEN ELSE END IS LIKE EXISTS'.split(
        ' '
      )
    ),
    typescript: new Set(
      'export const let var function async await return if else try catch throw new import from class extends implements interface type enum string number boolean void any unknown never null true false undefined Promise of for while switch case default break continue typeof instanceof this'.split(
        ' '
      )
    ),
    python: new Set(
      'def return import from as if elif else for in while with class True False None lambda print try except finally raise pass break continue global'.split(
        ' '
      )
    ),
    json: new Set(['true', 'false', 'null']),
  };

  function highlightCode(code, lang) {
    if (D.highlight) return D.highlight.highlightCode(code, lang || 'text');
    return esc(code);
  }

  function highlightMarkdownCode(code, lang) {
    const normalized = String(lang || '').trim().toLowerCase();
    if (!normalized) return esc(code);
    if (D.highlight) return D.highlight.highlightCode(code, normalized);
    return highlightCode(code, normalized);
  }

  /* ------------------------------------------------------------------ */
  /* Small utilities                                                    */
  /* ------------------------------------------------------------------ */

  function activeTab() {
    const workspace = state.workspace;
    return workspace.tabs.find((tab) => tab.id === workspace.activeTabId) || workspace.tabs[0];
  }

  function activeWorkspace() {
    const workspace = state.workspace;
    const list = workspace?.workspaces || [];
    return list.find((entry) => entry.id === workspace.activeWorkspaceId) || list[0] || null;
  }

  function activeProject() {
    const workspace = activeWorkspace();
    const projects = workspace?.projects || [];
    return projects.find((entry) => entry.id === state.workspace.activeProjectId) || projects[0] || null;
  }

  function projectById(projectId) {
    for (const workspace of state.workspace.workspaces || []) {
      const project = (workspace.projects || []).find((entry) => entry.id === projectId);
      if (project) return { workspace, project };
    }
    return null;
  }

  function syncActiveProjectAlias() {
    const workspace = activeWorkspace();
    const project = activeProject();
    if (!workspace || !project) return;
    workspace.activeProjectId = project.id;
    state.workspace.activeWorkspaceId = workspace.id;
    state.workspace.activeProjectId = project.id;
    project.tabs = state.workspace.tabs;
    project.activeTabId = state.workspace.activeTabId;
  }

  function resetViewState() {
    state.ui.filter = 'all';
    state.ui.envFilter = 'all';
    state.ui.snippetTags = {};
    state.ui.releaseFilters = {};
    state.ui.apiCollection = {};
    state.ui.apiCollectionForm = null;
    state.ui.libLang = 'all';
    state.ui.envFormSectionId = null;
    state.ui.envSearch = '';
    state.ui.rawMarkdownPreview = false;
    state.scrollTop = 0;
    state.pendingFocus = null;
  }

  function setActiveProject(project, workspace = activeWorkspace(), options = {}) {
    if (!project || !workspace) return;
    if (!options.skipSync) syncActiveProjectAlias();
    state.workspace.activeWorkspaceId = workspace.id;
    state.workspace.activeProjectId = project.id;
    workspace.activeProjectId = project.id;
    if (!project.tabs.length) project.tabs.push(D.createStarterTab(`${project.name}.md`));
    if (!project.tabs.some((tab) => tab.id === project.activeTabId)) {
      project.activeTabId = project.tabs[0].id;
    }
    state.workspace.tabs = project.tabs;
    state.workspace.activeTabId = project.activeTabId;
    resetViewState();
  }

  function setActiveWorkspace(workspace) {
    if (!workspace) return;
    syncActiveProjectAlias();
    const project =
      workspace.projects.find((entry) => entry.id === workspace.activeProjectId) || workspace.projects[0];
    if (!project) return;
    setActiveProject(project, workspace);
  }

  function selectWorkspace(workspaceId) {
    const workspace = (state.workspace.workspaces || []).find((entry) => entry.id === workspaceId);
    if (!workspace || workspace.id === state.workspace.activeWorkspaceId) return;
    setActiveWorkspace(workspace);
    markDirty();
    render({ resetScroll: true });
    showToast(`Workspace: ${workspace.name}`);
  }

  function selectProject(projectId) {
    const found = projectById(projectId);
    if (!found) return;
    if (projectId === state.workspace.activeProjectId && found.workspace.id === state.workspace.activeWorkspaceId) return;
    setActiveProject(found.project, found.workspace);
    markDirty();
    render({ resetScroll: true });
    showToast(`Project: ${found.project.name}`);
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function showToast(message) {
    const toast = $('#copy-toast');
    $('#toast-message').textContent = message;
    toast.classList.remove('hidden');
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => toast.classList.add('hidden'), 2400);
  }

  async function writeClipboard(text) {
    const value = String(text ?? '');
    if (desktop?.writeClipboard) {
      try {
        await desktop.writeClipboard(value);
        return true;
      } catch {
        /* fall through */
      }
    }
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(value);
        return true;
      } catch {
        /* fall through */
      }
    }
    try {
      const area = document.createElement('textarea');
      area.value = value;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
      return true;
    } catch {
      return false;
    }
  }

  async function copyText(text, label) {
    const ok = await writeClipboard(text);
    showToast(ok ? `Copied ${label || 'value'}` : 'Could not copy to clipboard');
    return ok;
  }

  async function openExternal(url) {
    if (desktop?.openExternal) {
      try {
        await desktop.openExternal(url);
        return;
      } catch {
        /* fall through */
      }
    }
    window.open(url, '_blank', 'noopener');
  }

  function scheduleSave() {
    if (state.saveTimer) clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(() => {
      saveNow(false);
    }, 350);
  }

  async function saveNow(announce) {
    if (state.saveTimer) {
      clearTimeout(state.saveTimer);
      state.saveTimer = null;
    }
    const workspace = state.workspace;
    if (!workspace) return;
    syncActiveProjectAlias();
    try {
      if (state.windowMode !== 'main' && desktop?.syncState) await desktop.syncState(workspace);
      else if (desktop?.saveState) await desktop.saveState(workspace);
      else localStorage.setItem('devpad.workspace', JSON.stringify(workspace));
      if (announce) showToast('Workspace saved');
    } catch {
      showToast('Could not save the workspace');
    }
  }

  function markDirty(options = {}) {
    const syncRaw = options.syncRaw !== false;
    if (syncRaw && state.workspace?.view !== 'raw') {
      const tab = state.workspace ? activeTab() : null;
      if (tab?.type === 'smart' && D.syncTabRawText) D.syncTabRawText(tab);
    }
    syncActiveProjectAlias();
    scheduleSave();
  }

  /* ------------------------------------------------------------------ */
  /* Rendering                                                          */
  /* ------------------------------------------------------------------ */

  function renderTabsStrip(tab) {
    const rawMode = tab.type === 'smart' && state.workspace.view === 'raw';
    const tabs = state.windowMode === 'tab' ? [tab] : state.workspace.tabs;
    $('#tab-list').innerHTML = tabs
      .map((entry) => {
        const isActive = entry.id === tab.id;
        const activeClasses =
          'bg-tab-active-bg text-tab-active-text border-t-2 border-t-tab-active-border border-x border-x-tab-bar-border -mb-px';
        const idleClasses =
          'bg-tab-bg text-tab-text border-t border-x border-transparent hover:bg-tab-hover-bg hover:text-tab-active-text';
        return `<button role="tab" id="tab-${esc(entry.id)}" aria-selected="${isActive}" aria-controls="editor-content" tabindex="${
          isActive ? 0 : -1
        }" data-action="select-tab" data-tab-id="${esc(entry.id)}" draggable="true"
          title="Drag to reorder · right-click for actions"
          class="group inline-flex items-center gap-gutter-sm px-gutter-md py-gutter-sm ${
            isActive ? activeClasses : idleClasses
          } rounded-t font-label text-label-lg transition-colors duration-state-change ease-state-change shrink-0">
          ${ICON(entry.icon, 16, isActive ? 'text-primary' : 'text-icon')}
          <span class="truncate max-w-[180px]">${esc(entry.title)}</span>
          ${
            isActive
              ? `<span role="status" aria-label="${rawMode ? 'Raw editor' : 'GUI editor'}" title="${
                  rawMode ? 'Raw editor' : 'GUI editor'
                }" class="inline-block w-2 h-2 rounded-none ${rawMode ? 'bg-tertiary' : 'bg-secondary'}"></span>`
              : ''
          }
          <span role="button" tabindex="-1" aria-label="Close ${esc(
            entry.title
          )}" data-action="close-tab" data-tab-id="${esc(
            entry.id
          )}" class="ml-gutter-xs inline-flex items-center justify-center w-4 h-4 rounded-sm text-tab-text hover:bg-tab-hover-bg hover:text-tab-active-text ${
            isActive
              ? 'opacity-100'
              : 'opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus:opacity-100 focus:pointer-events-auto'
          } transition-opacity duration-state-change">${ICON('close', 12)}</span>
        </button>`;
      })
      .join('');

    bindTabDragAndDrop();
  }

  function outlineItems(tab) {
    if (tab.type === 'smart') {
      return tab.sections.map((section, index) => ({
        target: `sec-${section.id}`,
        label: section.outlineLabel || section.title,
        icon: section.icon || 'description',
        color: TAG_COLOR_KEYS.has(section.color) ? section.color : 'neutral',
        count: D.sectionTokenCount(section),
        active: index === 0,
      }));
    }
    if (tab.type === 'doc') {
      return [{ target: 'doc-overview', label: 'Overview', icon: 'description', count: (tab.rows || []).length, active: true }];
    }
    if (tab.type === 'settings') {
      return [
        { target: 'settings-appearance', label: 'Appearance', icon: 'crop_square', count: 1, active: true },
        { target: 'settings-storage', label: 'Storage', icon: 'folder', count: 1, active: false },
        { target: 'settings-behavior', label: 'Behavior', icon: 'settings', count: 1, active: false },
        { target: 'settings-updates', label: 'Updates', icon: 'refresh', count: 1, active: false },
        { target: 'settings-about', label: 'About', icon: 'info', count: 1, active: false },
      ];
    }
    if (tab.type === 'env') {
      const env = envForProject(activeProject());
      const entries = env ? env.lines.filter((line) => line.kind === 'entry') : [];
      const comments = env ? env.lines.filter((line) => line.kind === 'comment').length : 0;
      const items = [{ target: 'env-file', label: 'Environment', icon: 'key', count: entries.length, active: true }];
      if (env?.loaded) {
        items.push({ target: 'env-add', label: 'Add variable', icon: 'create', count: 1, active: false });
      }
      items.push({ target: 'env-file', label: 'Comments', icon: 'notes', count: comments, active: false });
      return items;
    }
    const byLang = new Map();
    for (const card of tab.cards || []) {
      if (!byLang.has(card.lang)) byLang.set(card.lang, { count: 0, firstId: `lib-card-${card.id}` });
      byLang.get(card.lang).count += 1;
    }
    return Array.from(byLang.entries()).map(([lang, info], index) => ({
      target: info.firstId,
      label: lang.charAt(0).toUpperCase() + lang.slice(1),
      icon: 'code',
      count: info.count,
      active: index === 0,
    }));
  }

  function sidebarAction(action, icon, title, disabled = false) {
    return `<button type="button" data-action="${action}" title="${esc(title)}" aria-label="${esc(title)}" ${
      disabled ? 'disabled' : ''
    } class="inline-flex items-center justify-center w-6 h-6 rounded-none text-icon hover:bg-menu-hover-bg hover:text-menu-hover-text focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary disabled:opacity-30 disabled:pointer-events-none transition-colors duration-state-change">${ICON(
      icon,
      14
    )}</button>`;
  }

  function projectNoteCount(project) {
    return (project?.tabs || []).filter((tab) => !['env', 'settings'].includes(tab.type)).length;
  }

  function renderWorkspaceSwitcher() {
    const host = $('#workspace-switcher');
    if (!host) return;
    const workspace = activeWorkspace();
    const workspaces = state.workspace.workspaces || [];
    if (!workspace) {
      host.innerHTML = '';
      return;
    }
    host.innerHTML = `
      <div class="flex items-center justify-between mb-gutter-sm">
        <span class="font-label text-label-sm text-sidebar-muted uppercase tracking-wider">Workspace</span>
        <div class="flex items-center gap-0.5">
          ${sidebarAction('workspace-new', 'add', 'New workspace')}
          ${sidebarAction('workspace-edit', 'edit', 'Rename workspace')}
          ${sidebarAction('workspace-delete', 'delete', 'Delete workspace', workspaces.length <= 1)}
        </div>
      </div>
      <label for="workspace-select" class="sr-only">Active workspace</label>
      <select id="workspace-select" class="w-full px-gutter-sm py-1.5 bg-input-bg border border-input-border text-body-sm text-input-text focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary">
        ${workspaces
          .map(
            (entry) =>
              `<option value="${esc(entry.id)}" ${entry.id === workspace.id ? 'selected' : ''}>${esc(
                entry.name
              )}</option>`
          )
          .join('')}
      </select>
      <div class="mt-gutter-xs flex items-center justify-between font-mono text-mono-sm text-sidebar-muted">
        <span>${workspaces.length} workspace${workspaces.length === 1 ? '' : 's'}</span>
        <span>${workspace.projects.length} project${workspace.projects.length === 1 ? '' : 's'}</span>
      </div>`;
  }

  function renderProjectsPanel() {
    const host = $('#projects-panel');
    if (!host) return;
    const workspace = activeWorkspace();
    if (!workspace) {
      host.innerHTML = '';
      return;
    }
    const activeId = activeProject()?.id;
    host.innerHTML = `
      <div class="flex items-center justify-between mb-gutter-sm">
        <span class="font-label text-label-sm text-sidebar-muted uppercase tracking-wider">Projects</span>
        ${sidebarAction('project-new', 'create_new_folder', 'New project')}
      </div>
      <ul class="flex flex-col gap-0.5 text-body-sm">
        ${workspace.projects
          .map((project) => {
            const active = project.id === activeId;
            const notes = projectNoteCount(project);
            return `<li class="group flex items-center gap-0.5 ${
              active
                ? 'bg-menu-active-bg text-menu-active-text'
                : 'text-sidebar-muted hover:bg-menu-hover-bg hover:text-menu-hover-text'
            } transition-colors duration-state-change">
              <button type="button" data-action="select-project" data-project-id="${esc(project.id)}"
                title="${esc(project.name)} · ${notes} note${notes === 1 ? '' : 's'}${project.envPath ? ` · ${project.envPath}` : ''}"
                class="flex min-w-0 flex-1 items-center gap-gutter-xs px-gutter-sm py-1 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary">
                ${ICON(active ? 'folder_open' : 'folder', 15, active ? 'text-primary' : 'text-icon')}
                <span class="truncate">${esc(project.name)}</span>
              </button>
              <div class="flex items-center shrink-0 pr-0.5">
                ${`<button type="button" data-action="open-project-env" data-project-id="${esc(
                  project.id
                )}" title="${project.envPath ? 'Open environment file' : 'Configure environment file'}" aria-label="Environment file" class="inline-flex items-center justify-center w-5 h-5 ${
                  project.envPath ? 'text-primary' : 'text-icon'
                } hover:bg-menu-hover-bg hover:text-menu-hover-text focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary">${ICON(
                  'key',
                  13
                )}</button>`}
                ${`<button type="button" data-action="project-edit" data-project-id="${esc(
                  project.id
                )}" title="Project settings" aria-label="Project settings" class="inline-flex items-center justify-center w-5 h-5 text-icon hover:bg-menu-hover-bg hover:text-menu-hover-text focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary">${ICON(
                  'tune',
                  13
                )}</button>`}
                ${`<button type="button" data-action="project-delete" data-project-id="${esc(
                  project.id
                )}" title="Delete project" aria-label="Delete project" ${
                  workspace.projects.length <= 1 ? 'disabled' : ''
                } class="inline-flex items-center justify-center w-5 h-5 text-icon hover:bg-error-container hover:text-on-error-container focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary disabled:opacity-30 disabled:pointer-events-none">${ICON(
                  'delete',
                  13
                )}</button>`}
              </div>
            </li>`;
          })
          .join('')}
      </ul>`;
  }

  function renderOutlinePanel(tab) {
    const rawBase = tab.type === 'env' ? 'Environment' : D.stripExtension(tab.title);
    const base = rawBase.charAt(0).toUpperCase() + rawBase.slice(1);
    const items = outlineItems(tab);
    const total = items.reduce((sum, item) => sum + item.count, 0);
    return `
      <div class="flex items-center justify-between mb-gutter-sm">
        <span class="font-label text-label-sm text-sidebar-muted uppercase tracking-wider">${esc(base)} Outline</span>
        <span role="status" class="inline-flex items-center justify-center px-gutter-sm py-0.5 rounded-full bg-menu-hover-bg text-sidebar-muted font-mono text-mono-sm tabular-nums">${total}</span>
      </div>
      <nav aria-label="Jump to section" class="flex flex-col gap-0.5 outline-nav">
        ${items
          .map(
            (item) => `<a href="#${esc(item.target)}" data-action="jump" data-target="${esc(item.target)}"
              class="flex items-center justify-between gap-gutter-xs border-l-2 ${sectionAccentBorder(
                item.color || 'neutral'
              )} pl-gutter-sm pr-gutter-xs py-1.5 rounded text-body-sm ${
                item.active
                  ? 'text-menu-active-text bg-menu-active-bg hover:bg-menu-hover-bg'
                  : 'text-sidebar-muted hover:text-menu-hover-text hover:bg-menu-hover-bg'
              } transition-colors duration-state-change">
              <span class="flex items-center gap-gutter-xs ${item.active ? 'font-medium' : ''}">
                ${ICON(item.icon, 15, item.active ? 'text-primary' : 'text-icon')}
                <span class="truncate max-w-[125px]">${esc(item.label)}</span>
              </span>
              <span class="font-mono text-mono-sm text-sidebar-muted">${item.count}</span>
            </a>`
          )
          .join('')}
      </nav>`;
  }

  function renderSidebar(tab) {
    renderWorkspaceSwitcher();
    renderProjectsPanel();

    const notes = state.workspace.tabs.filter((entry) => !['env', 'settings'].includes(entry.type));
    $('#workspace-panel').innerHTML = `
      <div class="flex items-center justify-between mb-gutter-sm">
        <span class="font-label text-label-sm text-sidebar-muted uppercase tracking-wider">Notes</span>
        <div class="flex items-center gap-1">
          <span role="status" class="inline-flex items-center justify-center px-gutter-sm py-0.5 rounded-full bg-menu-hover-bg text-sidebar-muted font-mono text-mono-sm tabular-nums">${
            notes.length
          }</span>
          ${sidebarAction('open-new-note', 'note_add', 'New note')}
        </div>
      </div>
      <ul class="flex flex-col gap-0.5 text-body-sm">
        ${
          notes.length
            ? notes
                .map((entry) => {
                  const isActive = entry.id === tab.id;
                  const icon = entry.type === 'smart' ? (isActive ? 'folder_open' : entry.icon) : entry.icon;
                  return `<li data-action="select-tab" data-tab-id="${esc(entry.id)}"
              class="flex items-center gap-gutter-xs px-gutter-sm py-1 rounded cursor-pointer ${
                isActive
                  ? 'text-menu-active-text font-medium bg-menu-active-bg'
                  : 'text-sidebar-muted hover:bg-menu-hover-bg hover:text-menu-hover-text'
              }">
              ${ICON(icon, 15, isActive ? 'text-primary' : 'text-icon')}
              <span class="truncate">${esc(entry.title)}</span>
            </li>`;
                })
                .join('')
            : '<li class="px-gutter-sm py-1 font-body text-body-sm text-sidebar-muted italic">No notes yet</li>'
        }
      </ul>`;

    $('#outline-panel').innerHTML = renderOutlinePanel(tab);
  }

  function filterCounts(tab) {
    if (tab.type !== 'smart') return null;
    return D.countTokens(tab.sections);
  }

  function renderSubtoolbar(tab) {
    const host = $('#subtoolbar');
    const isRaw = tab.type === 'smart' && state.workspace.view === 'raw';

    if (tab.type !== 'smart') {
      const sectionLabel =
        tab.type === 'library'
          ? 'Snippets library'
          : tab.type === 'settings'
            ? 'Preferences'
            : tab.type === 'env'
              ? 'Environment file'
              : 'Document';
      const project = tab.type === 'env' ? activeProject() : null;
      const projectEnv = project ? envForProject(project) : null;
      const envPath = projectEnv?.path || project?.envPath || '';
      host.innerHTML = `
        <div class="px-gutter-lg py-gutter-sm border-b border-toolbar-border bg-toolbar-bg flex flex-wrap items-center justify-between gap-gutter-md">
          <span class="font-label text-label-sm text-toolbar-text uppercase tracking-wider">${sectionLabel}</span>
          ${
            project
              ? `<span class="font-mono text-mono-sm text-toolbar-text truncate max-w-[60%]" title="${esc(
                  envPath || 'No .env file configured'
                )}">${esc(project.name)}${envPath ? ` · ${esc(envPath)}` : ''}</span>`
              : ''
          }
        </div>`;
      return;
    }

    const counts = filterCounts(tab);
    const noteCount = (tab.sections || []).reduce(
      (total, section) => total + (section.rows || []).filter((row) => row.type === 'note' || row.type === 'check').length,
      0
    );
    const chips = [
      { key: 'all', label: `All (${counts.all + noteCount})` },
      { key: 'note', label: `Notes (${noteCount})` },
      { key: 'credential', label: `Credentials (${counts.credential})` },
      { key: 'link', label: `Links (${counts.link})` },
      { key: 'command', label: `Commands (${counts.command})` },
      { key: 'env', label: `Env & SSH (${counts.env})` },
      { key: 'snippet', label: `Snippets (${counts.snippet})` },
      { key: 'api', label: `API (${counts.api})` },
      { key: 'release', label: `Releases (${counts.release})` },
    ];
    const allCollapsed = (tab.sections || []).every((section) => section.collapsed);

    host.innerHTML = `
      <div class="px-gutter-lg py-gutter-sm border-b border-toolbar-border bg-toolbar-bg text-toolbar-text flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <div role="tablist" aria-label="Filter smart tokens" class="inline-flex flex-wrap items-center gap-gutter-xs bg-surface-container-low p-gutter-xs rounded border border-divider">
            ${chips
              .map((chip) => {
                const active = state.ui.filter === chip.key;
                return `<button role="tab" aria-selected="${active}" data-action="filter-kind" data-filter="${chip.key}"
                  class="filter-tab px-gutter-md py-gutter-xs rounded-sm font-label text-label-sm transition-colors duration-state-change ease-state-change ${
                    active
                      ? 'bg-surface-container-lowest text-primary border border-divider'
                      : 'text-toolbar-text hover:text-on-surface hover:bg-surface-container'
                  }">${chip.label}</button>`;
              })
              .join('')}
          </div>
        </div>
        <div class="flex flex-wrap items-center justify-end gap-gutter-sm">
          ${
            isRaw
              ? ''
              : `<div class="inline-flex items-center gap-gutter-xs" role="group" aria-label="Quick actions">
                  <button type="button" data-action="collapse-all-sections" title="${
                    allCollapsed ? 'Expand all sections' : 'Collapse all sections'
                  }" aria-label="${allCollapsed ? 'Expand all sections' : 'Collapse all sections'}"
                    class="inline-flex h-[25px] items-center gap-gutter-xs bg-surface-container text-on-surface border border-divider px-gutter-sm rounded font-label text-label-sm hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                    ${ICON(allCollapsed ? 'unfold_more' : 'unfold_less', 14)}<span>${
                  allCollapsed ? 'Expand all' : 'Collapse all'
                }</span>
                  </button>
                  <button type="button" data-action="scroll-editor-top" title="Scroll to top" aria-label="Scroll to top"
                    class="inline-flex h-[25px] items-center justify-center w-8 bg-surface-container text-on-surface border border-divider rounded hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                    ${ICON('vertical_align_top', 15)}
                  </button>
                  <button type="button" data-action="scroll-editor-bottom" title="Scroll to bottom" aria-label="Scroll to bottom"
                    class="inline-flex h-[25px] items-center justify-center w-8 bg-surface-container text-on-surface border border-divider rounded hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                    ${ICON('vertical_align_bottom', 15)}
                  </button>
                </div>`
          }
          ${
            isRaw
              ? ''
              : `<button type="button" data-action="new-section"
                  class="inline-flex h-[25px] items-center justify-center gap-gutter-xs bg-primary text-on-primary px-gutter-sm rounded font-label text-label-sm hover:bg-on-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change">
                  ${ICON('add', 14)}<span>New section</span>
                </button>`
          }
          <button
            id="toggle-raw-btn"
            data-action="toggle-raw"
            type="button"
            class="inline-flex h-[25px] items-center justify-center gap-gutter-xs bg-surface-container text-on-surface border border-divider px-gutter-sm rounded font-label text-label-sm hover:bg-surface-container-high hover:border-outline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change ease-state-change"
          >
            <span id="toggle-raw-icon" class="material-symbols-outlined text-[14px]" aria-hidden="true">${
              isRaw ? 'data_object' : 'code'
            }</span>
            <span id="toggle-raw-label">${isRaw ? 'Smart editor' : 'Raw notepad'}</span>
          </button>
        </div>
      </div>`;
  }

  function badgeTone(tone) {
    switch (tone) {
      case 'status':
        return 'bg-primary-container text-on-primary-container';
      case 'success':
        return 'bg-secondary-container text-on-secondary-container';
      case 'danger':
        return 'bg-error-container text-on-error-container';
      default:
        return 'bg-surface-container-high text-on-surface-variant';
    }
  }

  function renderBadge(badge) {
    return `<span role="status" class="inline-flex items-center gap-gutter-xs px-gutter-sm py-0.5 rounded-full ${badgeTone(
      badge.tone
    )} font-label text-label-sm">${badge.icon ? ICON(badge.icon, 13) : ''}<span>${esc(badge.text)}</span></span>`;
  }

  function copyButton(text, label, options = {}) {
    const { labelText = 'Copy', icon = 'content_copy', variant = 'sm' } = options;
    const sizing =
      variant === 'xs'
        ? 'px-gutter-sm py-0.5 text-label-sm gap-gutter-xs'
        : 'px-gutter-sm py-gutter-xs rounded font-label text-label-sm gap-gutter-xs';
    return `<button type="button" data-action="copy" data-copy="${esc(text)}" data-label="${esc(label)}"
      class="copy-btn inline-flex items-center justify-center ${sizing} bg-copy-bg text-copy-text border border-copy-border rounded font-label text-label-sm hover:bg-copy-hover-bg hover:text-copy-hover-text hover:border-copy-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change ease-state-change">
      ${ICON(icon, variant === 'xs' ? 13 : 14)}<span>${esc(labelText)}</span>
    </button>`;
  }

  // Compact icon-only copy button for dense rows; swaps to a check mark on copy.
  function iconCopyButton(text, label, options = {}) {
    const { icon = 'content_copy', extra = '' } = options;
    return `<button type="button" data-action="copy" data-copy="${esc(text)}" data-label="${esc(
      label
    )}" aria-label="Copy ${esc(label)}" title="Copy ${esc(label)}"
      class="copy-btn inline-flex items-center justify-center w-6 h-6 rounded bg-copy-bg text-copy-text border border-copy-border hover:bg-copy-hover-bg hover:text-copy-hover-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change shrink-0 ${extra}">
      ${ICON(icon, 13)}
    </button>`;
  }

  function rowDeleteButton(rowId, label) {
    return `<button type="button" data-action="delete-row" data-row-id="${esc(rowId)}" aria-label="Delete ${esc(
      label
    )}" title="Delete ${esc(label)}"
      class="row-action-btn inline-flex items-center justify-center w-7 h-7 rounded text-on-surface-variant hover:bg-error-container hover:text-on-error-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change">
      ${ICON('delete', 14)}
    </button>`;
  }

  function rowUtilityButtons(row, label) {
    return `<div class="row-actions flex items-center gap-gutter-xs shrink-0">
      <button type="button" aria-label="Drag to move ${esc(
        label
      )}" title="Drag to move item"
        class="row-action-btn row-drag-handle inline-flex items-center justify-center w-7 h-7 rounded text-on-surface-variant hover:bg-surface-container-high hover:text-primary cursor-grab active:cursor-grabbing">
        ${ICON('drag_indicator', 15)}
      </button>
      <button type="button" data-action="edit-row" data-row-id="${esc(row.id)}" aria-label="Edit ${esc(
        label
      )}" title="Edit item"
        class="row-action-btn inline-flex items-center justify-center w-7 h-7 rounded text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change">
        ${ICON('edit', 14)}
      </button>
      <button type="button" data-action="duplicate-row" data-row-id="${esc(row.id)}" aria-label="Duplicate ${esc(
        label
      )}" title="Duplicate item"
        class="row-action-btn inline-flex items-center justify-center w-7 h-7 rounded text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change">
        ${ICON('file_copy', 14)}
      </button>
      ${rowDeleteButton(row.id, label)}
    </div>`;
  }

  function sectionDeleteButton(section) {
    return `<button type="button" data-action="delete-section" data-section-id="${esc(
      section.id
    )}" aria-label="Delete ${esc(section.title)} section" title="Delete section"
      class="row-action-btn inline-flex items-center justify-center w-7 h-7 rounded text-on-surface-variant hover:bg-error-container hover:text-on-error-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change">
      ${ICON('delete', 14)}
    </button>`;
  }

  function sectionUtilityButtons(section) {
    const canAddItem = section.kind !== 'api' && section.controls !== 'env' && section.controls !== 'release';
    const isRaw = sectionView(section) === 'raw';
    const isMarkdown = isMarkdownSection(section);
    const markdownToggle =
      section.kind === 'note'
        ? `<button type="button" data-action="toggle-section-markdown" data-section-id="${esc(section.id)}"
            aria-pressed="${isMarkdown}" title="${
              isMarkdown
                ? 'Show this section as individual note rows'
                : 'Render this Notes section as one Markdown document'
            }"
            class="inline-flex items-center gap-gutter-xs h-7 px-gutter-sm rounded font-label text-label-sm border transition-colors duration-state-change ${
              isMarkdown
                ? 'bg-primary text-on-primary border-primary'
                : 'bg-surface-container text-on-surface-variant border-divider hover:bg-surface-container-high hover:text-on-surface'
            }">
            ${ICON('description', 14)}<span>Markdown</span>
          </button>`
        : '';
    const floatButton = desktop?.openFloatingSection
      ? `<button type="button" data-action="open-floating-section" data-section-id="${esc(section.id)}"
          aria-label="Open ${esc(section.title)} in a floating window" title="Open floating window (always on top). Minimize to pin, then click the small icon to restore."
          class="inline-flex items-center gap-gutter-xs h-7 px-gutter-sm rounded font-label text-label-sm border bg-surface-container text-on-surface-variant border-divider hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change">
          ${ICON('picture_in_picture', 14)}<span>Float</span>
        </button>`
      : '';
    return `<div class="flex items-center gap-gutter-xs shrink-0">
      ${markdownToggle}
      ${floatButton}
      <button type="button" data-action="toggle-section-view" data-section-id="${esc(section.id)}"
        aria-pressed="${isRaw}" title="${isRaw ? 'Switch this section back to the GUI editor' : 'Edit this section as raw text'}"
        class="inline-flex items-center gap-gutter-xs h-7 px-gutter-sm rounded font-label text-label-sm border transition-colors duration-state-change ${
          isRaw
            ? 'bg-primary text-on-primary border-primary'
            : 'bg-surface-container text-on-surface-variant border-divider hover:bg-surface-container-high hover:text-on-surface'
        }">
        ${ICON(isRaw ? 'data_object' : 'code', 14)}<span>${isRaw ? 'GUI' : 'Raw'}</span>
      </button>
      ${
        canAddItem
          ? `<button type="button" data-action="add-row" data-section-id="${esc(
              section.id
            )}" aria-label="Add item to ${esc(section.title)}" title="Add item"
              class="row-action-btn inline-flex items-center justify-center w-7 h-7 rounded text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change">
              ${ICON('add', 14)}
            </button>`
          : ''
      }
      <button type="button" data-action="section-settings" data-section-id="${esc(
        section.id
      )}" aria-label="Settings for ${esc(section.title)} section" title="Section settings"
        class="row-action-btn inline-flex items-center justify-center w-7 h-7 rounded text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change">
        ${ICON('settings', 14)}
      </button>
      <button type="button" data-action="edit-section" data-section-id="${esc(
        section.id
      )}" aria-label="Edit ${esc(section.title)} section" title="Edit title & tags"
        class="row-action-btn inline-flex items-center justify-center w-7 h-7 rounded text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change">
        ${ICON('edit', 14)}
      </button>
      <button type="button" data-action="duplicate-section" data-section-id="${esc(
        section.id
      )}" aria-label="Duplicate ${esc(section.title)} section" title="Duplicate section (creates a new section)"
        class="row-action-btn inline-flex items-center gap-gutter-xs h-7 px-gutter-sm rounded text-on-surface-variant border border-transparent hover:bg-surface-container-high hover:text-on-surface hover:border-divider focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change">
        ${ICON('file_copy', 14)}<span class="font-label text-label-sm">Duplicate</span>
      </button>
      ${sectionDeleteButton(section)}
    </div>`;
  }

  function lineCell(line, padding = 'py-2', align = 'items-center') {
    return `<div class="line-num ${padding} pr-gutter-sm self-stretch flex ${align} justify-end font-mono text-mono-sm text-on-surface-variant bg-surface-container-low/60 border-r border-divider select-none tabular-nums">${line}</div>`;
  }

  // Keeps the gutter aligned without printing a line number for widget rows.
  function emptyLineGutter(padding = 'py-2') {
    return `<div aria-hidden="true" class="${padding} pr-gutter-sm self-stretch bg-surface-container-low/60 border-r border-divider select-none"></div>`;
  }

  function commandLabel(row) {
    return String(row.label || '').trim();
  }

  function commandTag(row) {
    return String(row.lang || '').trim();
  }

  function releaseChip(text, classes, options = {}) {
    const { icon = '', title = '' } = options;
    if (!text) return '';
    return `<span class="inline-flex items-center gap-gutter-xs h-7 px-gutter-sm rounded-full font-label text-label-sm ${classes}"${
      title ? ` title="${esc(title)}"` : ''
    }>${icon ? ICON(icon, 12) : ''}<span>${esc(text)}</span></span>`;
  }

  function releaseDetailChip(label, value, options = {}) {
    const { copy = value, copyLabel = label, mono = true, tone = 'text-on-surface', copyIcon = 'content_copy' } = options;
    const text = String(value || '').trim();
    if (!text) return '';
    return `<span class="inline-flex items-center gap-gutter-xs pl-gutter-sm pr-0.5 py-0.5 rounded bg-surface-container border border-divider max-w-full">
      <span class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider shrink-0">${esc(label)}</span>
      <span class="truncate max-w-[300px] ${mono ? 'font-mono text-mono-sm' : 'font-body text-body-sm'} ${tone}" title="${esc(
        text
      )}">${esc(text)}</span>
      ${iconCopyButton(copy, copyLabel, { icon: copyIcon })}
    </span>`;
  }

  function renderReleaseRow(row, ctx) {
    const service = String(row.service || '').trim();
    const version = String(row.version || '').trim();
    const buildMeta = releaseBuildMeta(row.build);
    const statusMeta = releaseStatusMeta(row.status);
    const statusValue = releaseStatusValue(row);
    const isActive = statusValue === 'active';
    const dateLabel = formatReleaseDate(row.date);
    const ageLabel = releaseAgeLabel(row.date);
    const env = String(row.env || '').trim();
    const isProd = env.toUpperCase() === 'PROD';
    const label = [service, version].filter(Boolean).join(' ') || 'release';

    const details = [];
    if (row.image) {
      details.push(
        releaseDetailChip('image', row.image, { copyLabel: 'Docker image' }),
        releaseDetailChip('pull', `docker pull ${row.image}`, {
          copyLabel: 'docker pull command',
          tone: 'text-primary',
          copyIcon: 'terminal',
        })
      );
    }
    if (row.server) details.push(releaseDetailChip('server', row.server, { copyLabel: 'server address' }));
    if (row.region) details.push(releaseDetailChip('region', row.region, { copyLabel: 'region' }));
    if (row.url) {
      details.push(`<span class="inline-flex items-center gap-gutter-xs pl-gutter-sm pr-0.5 py-0.5 rounded bg-surface-container border border-divider max-w-full">
        <span class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider shrink-0">url</span>
        <a href="${esc(row.url)}" data-action="open-link" data-url="${esc(
          row.url
        )}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-gutter-xs truncate max-w-[300px] font-mono text-mono-sm text-primary hover:underline" title="${esc(
          row.url
        )}"><span class="truncate">${esc(String(row.url).replace(/^https?:\/\//, ''))}</span>${ICON(
          'open_in_new',
          12,
          'shrink-0'
        )}</a>
        ${iconCopyButton(row.url, 'release URL')}
      </span>`);
    }
    if (row.commit) details.push(releaseDetailChip('commit', row.commit, { copyLabel: 'commit SHA' }));
    if (row.by) details.push(releaseDetailChip('by', row.by, { copyLabel: 'deployed by', mono: false }));

    const quickAction = isActive
      ? `<button type="button" data-action="release-rollback" data-row-id="${esc(
          row.id
        )}" title="Roll this release back and reactivate the previous one"
          class="inline-flex h-7 items-center gap-gutter-xs px-gutter-sm rounded border border-divider bg-surface-container text-on-surface font-label text-label-sm hover:bg-error-container hover:text-on-error-container hover:border-error transition-colors duration-state-change">
          ${ICON('undo', 13)}<span>Rollback</span>
        </button>`
      : `<button type="button" data-action="release-activate" data-row-id="${esc(
          row.id
        )}" title="Make this the active release for this service"
          class="inline-flex h-7 items-center gap-gutter-xs px-gutter-sm rounded border border-primary bg-primary text-on-primary font-label text-label-sm hover:bg-on-primary-container transition-colors duration-state-change">
          ${ICON('check_circle', 13)}<span>Set active</span>
        </button>`;

    const notes = String(row.notes || '').trim();

    return `<div class="group row-item grid grid-cols-[44px_1fr] items-start hover:bg-row-hover-bg searchable-row release-row" data-row-id="${esc(
      row.id
    )}" data-kind="release" data-service="${esc(service)}" data-status="${esc(statusValue)}" data-build="${esc(
      buildMeta.value || ''
    )}" data-release-env="${esc(env)}">
      ${lineCell(ctx.next(), 'py-2', 'items-start')}
      <div class="px-gutter-lg py-2 flex flex-col gap-gutter-sm min-w-0">
        <div class="flex flex-wrap items-start justify-between gap-gutter-sm">
          <div class="flex flex-wrap items-center gap-gutter-xs min-w-0 flex-1">
            ${releaseChip(service || 'SERVICE', 'bg-surface-container-high text-on-surface font-medium')}
            ${releaseChip(version || 'untagged', 'bg-primary-container text-on-primary-container font-mono')}
            ${version ? iconCopyButton(version, 'version') : ''}
            ${releaseChip(statusMeta.label, releaseStatusClasses(statusValue), { icon: statusMeta.icon })}
            ${releaseChip(buildMeta.label, 'bg-surface-container text-on-surface-variant border border-divider', {
              icon: buildMeta.icon,
            })}
            ${releaseChip(
              env || 'PROD',
              isProd ? 'bg-error-container text-on-error-container' : 'bg-surface-container-high text-on-surface-variant',
              { icon: isProd ? 'warning' : 'shield' }
            )}
            ${
              dateLabel
                ? releaseChip(ageLabel ? `${dateLabel} · ${ageLabel}` : dateLabel, 'bg-surface-container text-on-surface-variant border border-divider', {
                    icon: 'calendar_month',
                  })
                : ''
            }
            ${renderTags(row.tags)}
          </div>
          <div class="flex items-center gap-gutter-xs shrink-0">
            ${quickAction}
            ${rowUtilityButtons(row, `${label} release`)}
          </div>
        </div>
        ${details.length ? `<div class="flex flex-wrap items-center gap-gutter-xs">${details.join('')}</div>` : ''}
        ${
          notes
            ? `<div class="flex items-start gap-gutter-xs min-w-0">
                <span class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider shrink-0 pt-0.5">notes</span>
                <span class="edit-on-dblclick font-body text-body-sm text-on-surface-variant whitespace-pre-wrap break-words">${esc(
                  notes
                )}</span>
                ${iconCopyButton(notes, 'release notes')}
              </div>`
            : ''
        }
      </div>
    </div>`;
  }

  function renderCommandRow(row, ctx) {
    const command = String(row.command || '');
    const multiLine = command.includes('\n');
    const label = commandLabel(row);
    const tag = commandTag(row);
    const lineNumbers = multiLine
      ? `<div class="line-num py-2 pr-gutter-sm self-stretch flex flex-col items-end justify-start font-mono text-mono-sm text-on-surface-variant bg-surface-container-low/60 border-r border-divider select-none tabular-nums leading-[20px]">${command
          .split('\n')
          .map(() => `<span>${ctx.next()}</span>`)
          .join('')}</div>`
      : lineCell(ctx.next(), 'py-2', 'items-start');
    return `<div class="group row-item grid grid-cols-[44px_1fr] items-start hover:bg-row-hover-bg searchable-row" data-row-id="${esc(
      row.id
    )}" data-kind="command">
      ${lineNumbers}
      <div class="px-gutter-lg py-1.5 flex flex-wrap items-start justify-between gap-gutter-sm">
        <div class="flex flex-wrap items-start gap-gutter-sm min-w-0 flex-1">
          ${
            label
              ? `<span class="inline-flex items-center gap-gutter-xs px-gutter-sm py-0.5 rounded-full bg-primary-container text-on-primary-container font-label text-label-sm shrink-0">${ICON(
                  'tag',
                  12
                )}<span>${esc(label)}</span></span>`
              : ''
          }
          <div class="inline-flex items-start gap-gutter-sm px-gutter-md py-1 rounded bg-surface-container border border-divider max-w-full min-w-0">
            <span class="font-mono text-mono-sm text-primary select-none leading-[20px]">$</span>
            <code class="edit-on-dblclick font-mono text-mono-md text-on-surface whitespace-pre-wrap break-all">${esc(
              command
            )}</code>
          </div>
          ${
            tag
              ? `<span class="inline-flex items-center px-gutter-sm py-0.5 rounded-full bg-surface-container-high text-on-surface-variant border border-divider font-mono text-mono-sm shrink-0">${esc(
                  tag
                )}</span>`
              : ''
          }
          ${renderTags(row.tags)}
        </div>
        <div class="flex items-center gap-gutter-xs">
          ${copyButton(command, `command ${command.split('\n')[0]}`)}
          ${rowUtilityButtons(row, 'command')}
        </div>
      </div>
    </div>`;
  }

  function renderCheckRow(row, ctx) {
    return `<div class="group row-item grid grid-cols-[44px_1fr] items-center hover:bg-row-hover-bg searchable-row" data-row-id="${esc(
      row.id
    )}" data-kind="note">
      ${lineCell(ctx.next(), 'py-1.5')}
      <div class="px-gutter-lg py-1.5 flex items-center justify-between gap-gutter-sm">
        <div class="flex flex-wrap items-center gap-gutter-sm min-w-0">
          <label class="inline-flex items-start gap-gutter-sm cursor-pointer select-none">
            <input type="checkbox" data-action="qa-toggle" data-row-id="${esc(row.id)}" ${row.done ? 'checked' : ''}
              class="qa-check mt-0.5 rounded-sm border-divider text-primary focus:ring-primary" />
            <span class="qa-text edit-on-dblclick font-body text-body-sm text-on-surface-variant text-pretty ${
              row.done ? 'line-through opacity-60' : ''
            }">${esc(row.text)}</span>
          </label>
          ${renderTags(row.tags)}
        </div>
        ${rowUtilityButtons(row, 'checklist item')}
      </div>
    </div>`;
  }

  function renderLinkRow(row, ctx) {
    const display = String(row.url).replace(/^https?:\/\//, '');
    return `<div class="group row-item grid grid-cols-[44px_1fr] items-center hover:bg-row-hover-bg searchable-row" data-row-id="${esc(
      row.id
    )}" data-kind="link">
      ${lineCell(ctx.next())}
      <div class="px-gutter-lg py-1.5 flex flex-wrap items-center justify-between gap-gutter-sm">
        <div class="flex flex-wrap items-center gap-gutter-sm min-w-0">
          <span class="edit-on-dblclick font-label text-label-sm text-on-surface-variant w-32 shrink-0 truncate">${esc(
            row.label
          )}</span>
          <span class="inline-flex items-center gap-gutter-xs px-gutter-sm py-0.5 rounded bg-surface-container border border-divider font-mono text-mono-sm text-primary truncate max-w-lg" title="${esc(
            row.url
          )}">
            ${ICON('link', 14, 'shrink-0')}
            <span class="truncate">${esc(display)}</span>
          </span>
          ${renderTags(row.tags)}
        </div>
        <div class="flex items-center gap-gutter-xs shrink-0">
          <a href="${esc(row.url)}" data-action="open-link" data-url="${esc(row.url)}" target="_blank" rel="noopener noreferrer"
            class="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded text-on-surface-variant hover:bg-surface-container hover:text-on-surface font-label text-label-sm">
            ${ICON('open_in_new', 14)}<span>Open</span>
          </a>
          ${copyButton(row.url, `${row.label} URL`, { labelText: 'Copy URL' })}
          ${rowUtilityButtons(row, `${row.label} link`)}
        </div>
      </div>
    </div>`;
  }

  function bullets(value) {
    return '•'.repeat(Math.max(6, Math.min(String(value).length, 24)));
  }

  function renderCredentialRow(row, ctx) {
    const badges = (row.badges || []).map(renderBadge).join('');
    const password = typeof row.password === 'string' ? row.password : '';
    const secret = password
      ? `<div class="secret-row flex items-center gap-gutter-xs">
          <span class="font-label text-label-sm text-on-surface-variant">Pass:</span>
          <code class="secret-value font-mono text-mono-sm px-gutter-sm py-0.5 rounded bg-surface-container border border-divider text-on-surface"
            data-secret="${esc(password)}" data-revealed="false">${esc(bullets(password))}</code>
          <button type="button" data-action="reveal" aria-label="Reveal password for ${esc(
            row.email
          )}" class="reveal-btn inline-flex items-center justify-center w-7 h-7 rounded text-on-surface-variant hover:bg-surface-container hover:text-on-surface">
            ${ICON('visibility', 15)}
          </button>
          ${copyButton(password, `password for ${row.email}`, { variant: 'xs', icon: 'key' })}
        </div>`
      : `<span class="font-label text-label-sm text-on-surface-variant">No password saved</span>`;

    return `<div class="group row-item grid grid-cols-[44px_1fr] items-center hover:bg-row-hover-bg searchable-row" data-row-id="${esc(
      row.id
    )}" data-kind="credential">
      ${lineCell(ctx.next())}
      <div class="px-gutter-lg py-1.5 flex flex-wrap items-center justify-between gap-gutter-md">
        <div class="flex flex-wrap items-center gap-gutter-sm min-w-0">
          <span class="edit-on-dblclick font-mono text-mono-md text-on-surface break-all">${esc(row.email)}</span>
          ${badges}
          ${renderTags(row.tags)}
          ${copyButton(row.email, `email ${row.email}`, { variant: 'xs', icon: 'person' })}
          ${secret}
        </div>
        <div class="flex items-center gap-gutter-xs shrink-0">${rowUtilityButtons(row, `account ${row.email}`)}</div>
      </div>
    </div>`;
  }

  function renderEnvRow(row, ctx) {
    const isProd = row.scope === 'PROD';
    const badge = isProd
      ? `<span class="inline-flex items-center gap-gutter-xs px-gutter-sm py-0.5 rounded-full bg-error-container text-on-error-container font-label text-label-sm">${ICON(
          'warning',
          13
        )}<span>PROD</span></span>`
      : `<span class="inline-flex items-center px-gutter-sm py-0.5 rounded-full bg-surface-container-high text-on-surface-variant font-label text-label-sm">STAGING</span>`;

    return `<div class="group row-item grid grid-cols-[44px_1fr] items-center hover:bg-row-hover-bg searchable-row env-var-row" data-row-id="${esc(
      row.id
    )}" data-kind="env" data-env-scope="${esc(row.scope)}" data-env-key="${esc(row.key)}" data-env-val="${esc(
      row.value
    )}">
      ${lineCell(ctx.next())}
      <div class="px-gutter-lg py-1.5 flex flex-wrap items-center justify-between gap-gutter-md">
        <div class="flex flex-wrap items-center gap-gutter-sm">
          <span class="edit-on-dblclick font-mono text-mono-sm font-medium text-on-surface">${esc(row.key)}</span>
          ${badge}
          ${renderTags(row.tags)}
        </div>
        <div class="flex items-center gap-gutter-xs secret-row">
          <code class="secret-value font-mono text-mono-sm px-gutter-sm py-0.5 rounded bg-surface-container border border-divider text-on-surface"
            data-secret="${esc(row.value)}" data-revealed="false">${esc(bullets(row.value))}</code>
          <button type="button" data-action="reveal" aria-label="Reveal ${esc(
            row.key
          )}" class="reveal-btn inline-flex items-center justify-center w-7 h-7 rounded text-on-surface-variant hover:bg-surface-container hover:text-on-surface">
            ${ICON('visibility', 15)}
          </button>
          ${copyButton(row.value, row.key, { variant: 'xs' })}
          ${rowUtilityButtons(row, row.key)}
        </div>
      </div>
    </div>`;
  }

  function renderSshRow(row, ctx) {
    return `<div class="group row-item grid grid-cols-[44px_1fr] items-center hover:bg-row-hover-bg searchable-row" data-row-id="${esc(
      row.id
    )}" data-kind="env" data-env-scope="${esc(row.scope || 'STAGING')}">
      ${lineCell(ctx.next())}
      <div class="px-gutter-lg py-1.5 flex flex-wrap items-center justify-between gap-gutter-sm">
        <div class="flex flex-wrap items-center gap-gutter-sm min-w-0">
          <div class="inline-flex items-center gap-gutter-sm px-gutter-md py-1 rounded bg-surface-container border border-divider">
            <span class="font-mono text-mono-sm text-primary select-none">$</span>
            <code class="edit-on-dblclick font-mono text-mono-sm text-on-surface break-all">${esc(row.command)}</code>
          </div>
          ${renderTags(row.tags)}
        </div>
        <div class="flex items-center gap-gutter-xs">
          ${copyButton(row.command, 'SSH command', { labelText: 'Copy SSH' })}
          ${rowUtilityButtons(row, 'SSH connection')}
        </div>
      </div>
    </div>`;
  }

  function langBadgeTone(lang) {
    return /sql|python/.test(lang)
      ? 'bg-secondary-container text-on-secondary-container'
      : 'bg-primary-container text-on-primary-container';
  }

  function renderSnippetRow(row, ctx) {
    const codeLines = String(row.code ?? '').replace(/\r\n?/g, '\n').split('\n');
    const titleLine = ctx.next();
    const codeNumbers = codeLines.map(() => ctx.next());
    return `<div class="group row-item grid grid-cols-[44px_1fr] items-start hover:bg-row-hover-bg searchable-row snippet-card" data-row-id="${esc(
      row.id
    )}" data-kind="snippet" data-tags="${esc(tagTextList(row.tags))}">
      <div class="self-stretch py-2.5 pr-gutter-sm flex flex-col gap-gutter-sm bg-surface-container-low/60 border-r border-divider select-none font-mono text-mono-sm text-on-surface-variant tabular-nums">
        <div class="line-num h-7 flex items-center justify-end">${titleLine}</div>
        <div class="pt-[13px] flex flex-col leading-relaxed text-right">
          ${codeNumbers.map((line) => `<div class="line-num">${line}</div>`).join('')}
        </div>
      </div>
      <div class="px-gutter-lg py-2.5 flex flex-col gap-gutter-sm">
        <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div class="flex flex-wrap items-center gap-gutter-sm">
            <span class="edit-on-dblclick font-title text-title-sm text-on-surface">${esc(row.title)}</span>
            <span class="px-gutter-sm py-0.5 rounded-full ${langBadgeTone(
              row.lang
            )} font-mono text-mono-sm">${esc(row.lang)}</span>
            ${renderTags(row.tags)}
          </div>
          <div class="flex items-center gap-gutter-xs">
            ${copyButton(row.code, `${row.title} snippet`)}
            ${rowUtilityButtons(row, `${row.title} snippet`)}
          </div>
        </div>
        <pre class="snippet-code p-gutter-md rounded bg-code-bg text-code-text border border-divider font-mono text-mono-sm overflow-x-auto leading-relaxed">${highlightCode(
          row.code,
          row.lang
        )}</pre>
      </div>
    </div>`;
  }

  function defaultApiRuntime() {
    return {
      tone: 'ok',
      statusText: '200 OK',
      latency: '142 ms · 1.2 KB',
      bodyHtml: highlightCode(JSON.stringify({ status: 'ok', uptime: 86400, version: '1.2.3' }, null, 2), 'json'),
      rawBody: '',
    };
  }

  function apiRuntimeFor(request) {
    return state.apiRuntime.get(request?.id) || defaultApiRuntime();
  }

  function apiCollectionName(value) {
    return typeof D.normalizeApiCollectionName === 'function'
      ? D.normalizeApiCollectionName(value)
      : String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
  }

  function apiCollectionKey(value) {
    return (apiCollectionName(value) || 'General').toLowerCase();
  }

  /**
   * Returns the section's ordered collection list, creating "General" when the
   * section has none and mapping every request to a canonical collection name.
   */
  function apiCollections(section) {
    if (!section) return [];
    if (!Array.isArray(section.collections)) section.collections = [];
    const names = [];
    const seen = new Map();
    const register = (raw) => {
      const value = apiCollectionName(raw) || 'General';
      const key = value.toLowerCase();
      if (seen.has(key)) return seen.get(key);
      seen.set(key, value);
      names.push(value);
      return value;
    };
    for (const existing of section.collections) register(existing);
    for (const request of Array.isArray(section.requests) ? section.requests : []) {
      request.collection = register(request.collection);
    }
    if (!names.length) names.push(register('General'));
    section.collections = names;
    return names;
  }

  function apiRequests(section) {
    if (!section) return [];
    if (!Array.isArray(section.requests)) section.requests = [];
    if (!section.requests.length) {
      const base = section.api || {};
      section.requests.push({
        id: D.uid('api'),
        name: '',
        collection: apiCollections(section)[0] || 'General',
        method: String(base.method || 'GET'),
        url: String(base.url || ''),
        headers: (Array.isArray(base.headers) ? base.headers : []).map((header) => ({
          key: String(header.key || ''),
          value: String(header.value || ''),
        })),
        body: String(base.body || ''),
        bodyType: ['json', 'text', 'form'].includes(base.bodyType) ? base.bodyType : 'json',
      });
    }
    apiCollections(section);
    return section.requests;
  }

  function activeApiRequest(section) {
    const requests = apiRequests(section);
    return requests.find((request) => request.id === section.activeRequestId) || requests[0];
  }

  function apiRequestLabel(request) {
    if (!request) return 'Untitled request';
    if (request.name) return request.name;
    const url = String(request.url || '').trim();
    if (!url) return 'Untitled request';
    try {
      const parsed = new URL(url);
      return `${parsed.hostname}${parsed.pathname === '/' ? '' : parsed.pathname}`;
    } catch {
      return url;
    }
  }

  function renderApiSection(section, ctx, isFirstHeadingSection) {
      if (section.collapsed) return collapsedSectionHtml(section, isFirstHeadingSection ? 0 : 1, ctx);
      const requests = apiRequests(section);
      const collections = apiCollections(section);
      const activeRequest = activeApiRequest(section);
      const storedFilter = state.ui.apiCollection?.[section.id] || 'all';
      const collectionFilter =
        storedFilter === 'all'
          ? 'all'
          : collections.find((name) => name.toLowerCase() === String(storedFilter).toLowerCase()) || 'all';
      const visibleRequests =
        collectionFilter === 'all'
          ? requests
          : requests.filter((entry) => apiCollectionKey(entry.collection) === collectionFilter.toLowerCase());
      const request =
        collectionFilter === 'all'
          ? activeRequest
          : visibleRequests.find((entry) => entry.id === section.activeRequestId) || visibleRequests[0] || null;
      const runtime = request ? apiRuntimeFor(request) : defaultApiRuntime();
      const statusTone =
        runtime.tone === 'error'
          ? 'bg-error-container text-on-error-container'
          : 'bg-secondary-container text-on-secondary-container';
      const inputId = request ? `${esc(section.id)}-${esc(request.id)}` : esc(section.id);
      const method = request ? String(request.method || 'GET').toUpperCase() : 'GET';
      const allowsBody = request ? D.methodAllowsBody(method) : false;
      const collectionCount = (name) =>
        requests.filter((entry) => apiCollectionKey(entry.collection) === apiCollectionKey(name)).length;

      const requestChipHtml = (entry) => {
        const isActive = entry.id === request?.id;
        return `<div class="inline-flex items-center rounded-sm border overflow-hidden ${
          isActive
            ? 'bg-primary text-on-primary border-primary'
            : 'bg-surface-container text-on-surface-variant border-divider hover:bg-surface-container-high'
        }">
          <button type="button" data-action="api-select" data-section-id="${esc(section.id)}" data-request-id="${esc(
            entry.id
          )}" aria-pressed="${isActive}" class="inline-flex items-center gap-gutter-xs px-gutter-sm py-1 font-label text-label-sm">
            <span class="font-mono text-mono-sm ${isActive ? 'font-medium' : 'text-primary'}">${esc(
              entry.method || 'GET'
            )}</span>
            <span class="truncate max-w-[220px]">${esc(apiRequestLabel(entry))}</span>
          </button>
          ${
            requests.length > 1
              ? `<button type="button" data-action="api-remove" data-section-id="${esc(section.id)}" data-request-id="${esc(
                  entry.id
                )}" aria-label="Remove ${esc(apiRequestLabel(entry))}" title="Remove API"
                  class="inline-flex items-center justify-center w-6 h-6 border-l ${
                    isActive ? 'border-on-primary/30 hover:bg-on-primary/15' : 'border-divider hover:bg-surface-container-highest'
                  }">${ICON('close', 12)}</button>`
              : ''
          }
        </div>`;
      };

      let requestChips = '';
      if (collectionFilter === 'all' && collections.length > 1) {
        const groups = collections
          .map((name) => ({
            name,
            items: visibleRequests.filter((entry) => apiCollectionKey(entry.collection) === apiCollectionKey(name)),
          }))
          .filter((group) => group.items.length);
        requestChips = groups
          .map(
            (group) => `<div class="inline-flex flex-wrap items-center gap-gutter-xs">
              <span class="inline-flex items-center gap-gutter-xs font-label text-label-sm text-on-surface-variant uppercase tracking-wider">${ICON(
                'folder',
                13
              )}${esc(group.name)}</span>
              <div class="inline-flex flex-wrap items-center gap-gutter-xs">${group.items
                .map((entry) => requestChipHtml(entry))
                .join('')}</div>
            </div>`
          )
          .join('<span class="hidden sm:inline-block w-px h-4 bg-divider" aria-hidden="true"></span>');
      } else {
        requestChips = visibleRequests.map((entry) => requestChipHtml(entry)).join('');
      }
      if (!requestChips) {
        requestChips = `<span class="font-body text-body-sm text-on-surface-variant">No APIs in ${
          collectionFilter === 'all' ? 'this section' : `“${esc(collectionFilter)}”`
        } yet.</span>`;
      }

      const allTabActive = collectionFilter === 'all';
      const collectionTabs = [
        `<button type="button" data-action="api-collection-select" data-section-id="${esc(
          section.id
        )}" data-collection="all" aria-pressed="${allTabActive}"
          class="inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded-sm border font-label text-label-sm transition-colors duration-state-change ${
            allTabActive
              ? 'bg-primary text-on-primary border-primary'
              : 'bg-surface-container text-on-surface border-divider hover:bg-surface-container-high'
          }">
          ${ICON('workspaces', 13)}<span>All</span><span class="font-mono text-mono-sm ${
            allTabActive ? 'opacity-80' : 'text-on-surface-variant'
          }">${requests.length}</span>
        </button>`,
        ...collections.map((name) => {
          const isActive = collectionFilter.toLowerCase() === name.toLowerCase();
          return `<div class="inline-flex items-center rounded-sm border overflow-hidden ${
            isActive
              ? 'bg-primary text-on-primary border-primary'
              : 'bg-surface-container text-on-surface border-divider hover:bg-surface-container-high'
          }">
            <button type="button" data-action="api-collection-select" data-section-id="${esc(
              section.id
            )}" data-collection="${esc(name)}" aria-pressed="${isActive}"
              class="inline-flex items-center gap-gutter-xs px-gutter-sm py-1 font-label text-label-sm">
              ${ICON('folder', 13)}<span class="truncate max-w-[180px]">${esc(name)}</span><span class="font-mono text-mono-sm ${
                isActive ? 'opacity-80' : 'text-on-surface-variant'
              }">${collectionCount(name)}</span>
            </button>
            ${
              isActive
                ? `<button type="button" data-action="api-collection-rename" data-section-id="${esc(
                    section.id
                  )}" data-collection="${esc(name)}" aria-label="Rename collection ${esc(
                    name
                  )}" title="Rename collection" class="inline-flex items-center justify-center w-6 h-6 border-l ${
                    isActive ? 'border-on-primary/30 hover:bg-on-primary/15' : 'border-divider hover:bg-surface-container-highest'
                  }">${ICON('edit', 12)}</button>${
                    collections.length > 1
                      ? `<button type="button" data-action="api-collection-remove" data-section-id="${esc(
                          section.id
                        )}" data-collection="${esc(name)}" aria-label="Delete collection ${esc(
                          name
                        )}" title="Delete collection" class="inline-flex items-center justify-center w-6 h-6 hover:bg-on-primary/15">${ICON(
                          'close',
                          12
                        )}</button>`
                      : ''
                  }`
                : ''
            }
          </div>`;
        }),
      ].join('');

      const collectionForm = state.ui.apiCollectionForm?.sectionId === section.id ? state.ui.apiCollectionForm : null;
      const collectionFormHtml = collectionForm
        ? `<div class="flex flex-wrap items-center gap-gutter-xs pt-gutter-xs border-t border-divider/60">
            <label for="api-collection-input-${esc(section.id)}" class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">${
              collectionForm.mode === 'rename' ? 'Rename collection' : 'New collection'
            }</label>
            <input id="api-collection-input-${esc(section.id)}" data-api-collection-input type="text" maxlength="60" spellcheck="false"
              value="${esc(collectionForm.value || '')}" placeholder="e.g. User Management"
              class="w-56 px-gutter-sm py-1 rounded bg-input-bg border border-input-border font-body text-body-sm text-on-surface focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary" />
            <button type="button" data-action="api-collection-save" data-section-id="${esc(
              section.id
            )}" class="inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded bg-primary text-on-primary font-label text-label-sm hover:bg-on-primary-container">
              ${ICON('check', 13)}<span>${collectionForm.mode === 'rename' ? 'Rename' : 'Create'}</span>
            </button>
            <button type="button" data-action="api-collection-cancel" data-section-id="${esc(
              section.id
            )}" class="px-gutter-sm py-1 rounded bg-surface-container text-on-surface border border-divider font-label text-label-sm hover:bg-surface-container-high">Cancel</button>
          </div>`
        : '';
      const addApiLabel = collectionFilter === 'all' ? 'Add API' : `Add API to ${collectionFilter}`;
      const addApiButton = `<button type="button" data-action="api-add" data-section-id="${esc(
        section.id
      )}" class="inline-flex items-center gap-gutter-xs bg-surface-container text-on-surface border border-divider px-gutter-sm py-1 rounded font-label text-label-sm hover:bg-surface-container-high">
        ${ICON('add', 13)}<span>${esc(addApiLabel)}</span>
      </button>`;

      const panelHtml = request
        ? `<div class="grid grid-cols-[44px_1fr] items-start searchable-row" data-kind="api" data-api-request-panel="${esc(
            request.id
          )}">
          ${lineCell(ctx.next(), 'pt-[18px]', 'items-start')}
          <div class="px-gutter-lg py-3 flex flex-col gap-gutter-md">
            <div class="flex flex-wrap items-center gap-gutter-sm">
              <div class="flex items-center gap-gutter-xs flex-1 min-w-[220px]">
                <label for="api-name-${inputId}" class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider whitespace-nowrap">Name</label>
                <input id="api-name-${inputId}" data-api-name type="text" spellcheck="false" value="${esc(
                  request.name || ''
                )}" placeholder="Request name (optional) — e.g. List users"
                  class="flex-1 min-w-0 px-gutter-sm py-1.5 rounded bg-input-bg border border-input-border font-body text-body-sm text-on-surface focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary" />
              </div>
              <div class="flex items-center gap-gutter-xs">
                <label for="api-collection-${inputId}" class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider whitespace-nowrap">Collection</label>
                <select id="api-collection-${inputId}" data-api-collection
                  class="px-gutter-sm py-1.5 rounded bg-input-bg border border-input-border font-label text-label-lg text-on-surface focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary">
                  ${collections
                    .map(
                      (name) => `<option value="${esc(name)}" ${
                        apiCollectionKey(name) === apiCollectionKey(request.collection) ? 'selected' : ''
                      }>${esc(name)}</option>`
                    )
                    .join('')}
                  <option value="__new__">+ New collection…</option>
                </select>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-gutter-sm">
              <label for="api-method-${inputId}" class="sr-only">HTTP Method</label>
              <select id="api-method-${inputId}" data-api-method class="px-gutter-md py-1.5 rounded bg-surface-container border border-divider font-mono text-mono-sm font-medium text-primary focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary">
                ${['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
                  .map((verb) => `<option value="${verb}" ${request.method === verb ? 'selected' : ''}>${verb}</option>`)
                  .join('')}
              </select>
              <label for="api-url-${inputId}" class="sr-only">Request URL</label>
              <input id="api-url-${inputId}" data-api-url type="url" spellcheck="false" value="${esc(request.url)}"
                placeholder="https://api.example.com/resource — or paste a cURL command"
                title="Paste a cURL command here to fill method, URL, headers and body"
                class="flex-1 min-w-[260px] px-gutter-md py-1.5 rounded bg-surface-container-low border border-divider font-mono text-mono-sm text-on-surface focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary" />
              <button type="button" data-action="api-send" data-section-id="${esc(section.id)}"
                class="inline-flex items-center gap-gutter-xs bg-primary text-on-primary px-gutter-md py-1.5 rounded font-label text-label-lg hover:bg-on-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change">
                ${ICON('send', 16)}<span>Send</span>
              </button>
            </div>

            <div class="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
              <div class="p-gutter-md rounded-md bg-surface-container-low border border-divider flex flex-col gap-gutter-sm">
                <div class="flex items-center justify-between">
                  <span class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">Headers</span>
                  <button type="button" data-action="api-add-header" data-section-id="${esc(
                    section.id
                  )}" class="inline-flex items-center gap-gutter-xs text-primary hover:underline font-label text-label-sm">
                    ${ICON('add', 14)}<span>Add header</span>
                  </button>
                </div>
                <div class="flex flex-col gap-gutter-xs">
                  ${
                    request.headers.length
                      ? request.headers
                          .map(
                            (header, index) => `<div class="api-header-row flex items-center gap-gutter-xs min-w-0">
                        <input type="text" value="${esc(header.key)}" placeholder="X-Custom-Header" aria-label="Header key"
                          data-api-header-index="${index}" data-api-header-field="key"
                          class="api-hdr-key w-28 shrink-0 px-gutter-sm py-1 rounded bg-input-bg border border-input-border font-mono text-mono-sm text-on-surface focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary" />
                        <input type="text" value="${esc(header.value)}" placeholder="value" aria-label="Header value"
                          data-api-header-index="${index}" data-api-header-field="value"
                          class="api-hdr-val flex-1 min-w-0 px-gutter-sm py-1 rounded bg-input-bg border border-input-border font-mono text-mono-sm text-on-surface focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary" />
                        <button type="button" data-action="api-del-header" data-section-id="${esc(
                          section.id
                        )}" data-index="${index}" aria-label="Remove header"
                          class="shrink-0 inline-flex items-center justify-center w-6 h-6 rounded-sm text-on-surface-variant hover:bg-surface-container-high">
                          ${ICON('close', 14)}
                        </button>
                      </div>`
                          )
                          .join('')
                      : '<span class="font-body text-body-sm text-on-surface-variant">No headers yet.</span>'
                  }
                </div>

                ${
                  allowsBody
                    ? `<div class="flex flex-col gap-gutter-sm pt-gutter-sm border-t border-divider">
                  <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
                    <span class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">Body</span>
                    <div class="inline-flex items-center border border-divider overflow-hidden" role="group" aria-label="Request body type">
                      ${[
                        { key: 'json', label: 'JSON' },
                        { key: 'text', label: 'Text' },
                        { key: 'form', label: 'Form' },
                      ]
                        .map((option) => {
                          const active = (request.bodyType || 'json') === option.key;
                          return `<button type="button" data-action="api-body-type" data-section-id="${esc(
                            section.id
                          )}" data-body-type="${option.key}" aria-pressed="${active}"
                            class="px-gutter-sm py-0.5 font-label text-label-sm ${
                              active
                                ? 'bg-primary text-on-primary'
                                : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high'
                            }">${option.label}</button>`;
                        })
                        .join('')}
                    </div>
                  </div>
                  <label for="api-body-${inputId}" class="sr-only">Request body</label>
                  <textarea id="api-body-${inputId}" data-api-body-input rows="4" spellcheck="false"
                    placeholder="${esc(
                      request.bodyType === 'form'
                        ? 'key=value&other=value'
                        : request.bodyType === 'text'
                          ? 'Plain text body'
                          : '{\n  "key": "value"\n}'
                    )}"
                    class="w-full px-gutter-sm py-1 rounded bg-input-bg border border-input-border font-mono text-mono-sm text-on-surface focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary resize-y">${esc(
                      request.body || ''
                    )}</textarea>
                  ${
                    request.bodyType === 'json' && request.body
                      ? `<span data-api-body-hint class="font-body text-label-sm ${isValidJson(
                          request.body
                        ) ? 'text-on-surface-variant' : 'text-error'}">${
                          isValidJson(request.body) ? 'Valid JSON' : 'Invalid JSON — sent as-is'
                        }</span>`
                      : ''
                  }
                </div>`
                    : `<div class="pt-gutter-sm border-t border-divider font-body text-label-sm text-on-surface-variant">Body is not sent for ${esc(
                        method
                      )} requests. Switch the method to POST, PUT, PATCH or DELETE to add one.</div>`
                }
              </div>

              <div class="p-gutter-md rounded-md bg-surface-container-low border border-divider flex flex-col gap-gutter-sm">
                <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
                  <div class="flex items-center gap-gutter-sm">
                    <span class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">Response</span>
                    <span data-api-status class="inline-flex items-center px-gutter-sm py-0.5 rounded-full ${statusTone} font-mono text-mono-sm">${esc(
                      runtime.statusText
                    )}</span>
                    <span data-api-latency class="font-mono text-mono-sm text-on-surface-variant tabular-nums">${esc(
                      runtime.latency
                    )}</span>
                  </div>
                  <button type="button" data-action="api-copy-json" data-section-id="${esc(
                    section.id
                  )}" class="inline-flex items-center gap-gutter-xs bg-surface-container text-on-surface border border-divider px-gutter-sm py-0.5 rounded font-label text-label-sm hover:bg-surface-container-high">
                    ${ICON('content_copy', 13)}<span>Copy JSON</span>
                  </button>
                </div>
                <pre data-api-body class="p-gutter-sm rounded bg-code-bg text-code-text border border-divider font-mono text-mono-sm overflow-x-auto leading-relaxed">${runtime.bodyHtml}</pre>
              </div>
            </div>
          </div>
        </div>`
        : `<div class="grid grid-cols-[44px_1fr] items-start searchable-row" data-kind="api">
          ${lineCell(ctx.next(), 'pt-[18px]', 'items-start')}
          <div class="px-gutter-lg py-4 flex flex-wrap items-center justify-between gap-gutter-sm">
            <span class="font-body text-body-sm text-on-surface-variant">No API requests in “${esc(
              collectionFilter === 'all' ? 'this section' : collectionFilter
            )}” yet. Add one to start building this collection.</span>
            ${addApiButton}
          </div>
        </div>`;

      return `<section id="sec-${esc(section.id)}" class="smart-block transition-opacity duration-state-change bg-section-bg" data-section-id="${esc(
        section.id
      )}" data-kind="api">
        ${renderSectionHeader(section, ctx.next(), isFirstHeadingSection)}
        <div class="grid grid-cols-[44px_1fr] items-start bg-section-header-bg border-y border-section-border/60">
          ${emptyLineGutter('py-1.5')}
          <div class="px-gutter-lg py-1.5 flex flex-col gap-gutter-sm min-w-0">
            <div class="flex flex-wrap items-center gap-gutter-xs">
              <span class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider mr-gutter-xs">Collections</span>
              ${collectionTabs}
              <button type="button" data-action="api-collection-new" data-section-id="${esc(
                section.id
              )}" title="Create a collection to group API requests"
                class="inline-flex items-center gap-gutter-xs bg-surface-container text-on-surface border border-divider px-gutter-sm py-1 rounded font-label text-label-sm hover:bg-surface-container-high">
                ${ICON('create_new_folder', 13)}<span>Collection</span>
              </button>
            </div>
            ${collectionFormHtml}
            <div class="flex flex-wrap items-center gap-gutter-xs">
              ${requestChips}
              ${addApiButton}
            </div>
          </div>
        </div>
        ${panelHtml}
        ${renderRowsFor(section, ctx)}
      </section>`;
    }

  function renderSectionHeader(section, line, isFirst) {
    const badge = section.badge ? renderBadge(section.badge) : '';
    const accent = TAG_COLOR_KEYS.has(section.color) ? section.color : 'neutral';
    const accentBar = sectionAccentBar(accent);

    const titleMarkup =
      section.headingSize === 'lg'
        ? `<span class="font-mono text-mono-sm text-section-header-text opacity-60">##</span>
           <h1 class="section-title edit-on-dblclick font-headline text-headline-md text-section-header-text" title="Double-click to edit title">${esc(
             section.title
           )}</h1>`
        : section.headingSize === 'md'
          ? `<span class="font-mono text-mono-sm text-section-header-text opacity-60">##</span>
             <h2 class="section-title edit-on-dblclick font-headline text-title-md text-section-header-text" title="Double-click to edit title">${esc(
               section.title
             )}</h2>`
          : `<h2 class="section-title edit-on-dblclick font-title text-title-sm text-section-header-text" title="Double-click to edit title">${esc(
              section.title
            )}</h2>`;

    const envControls =
      section.controls === 'env'
        ? `<div class="inline-flex items-center gap-gutter-xs" role="group" aria-label="Filter environment variables">
            ${[
              { key: 'all', label: 'All' },
              { key: 'STAGING', label: 'STAGING' },
              { key: 'PROD', label: 'PROD' },
            ]
              .map((filter) => {
                const active = state.ui.envFilter === filter.key;
                return `<button type="button" data-action="env-filter" data-env-filter="${filter.key}"
                  class="env-filter-btn px-gutter-sm py-0.5 rounded-sm font-label text-label-sm ${
                    active
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface-container text-on-surface-variant border border-divider hover:bg-surface-container-high'
                  }">${filter.label}</button>`;
              })
              .join('')}
          </div>`
        : '';

    const snippetTagMap = new Map();
    for (const row of section.rows || []) {
      for (const tag of normalizeTags(row.tags)) {
        const key = tag.text.toLowerCase();
        if (!snippetTagMap.has(key)) snippetTagMap.set(key, tag.text);
      }
    }
    const snippetTags = Array.from(snippetTagMap.values());

    const snippetControls =
      section.controls === 'snippets'
        ? `<div class="flex flex-wrap items-center gap-gutter-xs" role="group" aria-label="Filter snippets by tag">
            ${[
              { key: 'all', label: `All (${section.rows.length})`, mono: false },
              ...snippetTags.map((tag) => ({ key: tag, label: `#${tag}`, mono: true })),
            ]
              .map((tag) => {
                const active = (state.ui.snippetTags[section.id] || 'all') === tag.key;
                return `<button type="button" data-action="snippet-tag" data-section-id="${esc(
                  section.id
                )}" data-snippet-tag="${tag.key}"
                  class="snippet-tag-btn px-gutter-sm py-0.5 rounded-sm font-label text-label-sm ${
                    tag.mono ? 'font-mono text-mono-sm' : ''
                  } ${
                    active
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface-container text-on-surface-variant border border-divider hover:bg-surface-container-high'
                  }">${esc(tag.label)}</button>`;
              })
              .join('')}
          </div>`
        : '';

    const releaseRows = section.rows || [];
    const releaseServices = Array.from(
      new Set([
        ...RELEASE_SERVICES,
        ...releaseRows.map((row) => String(row.service || '').trim()).filter(Boolean),
      ])
    );
    const releaseFilter = state.ui.releaseFilters[section.id] || { service: 'all', status: 'all' };
    const releaseFilterSelect = (field, label, options) =>
      `<label class="sr-only" for="release-${field}-filter-${esc(section.id)}">${esc(label)}</label>
      <select id="release-${field}-filter-${esc(section.id)}" data-release-filter="${field}" data-section-id="${esc(
        section.id
      )}" aria-label="${esc(label)}"
        class="h-7 px-gutter-sm rounded-sm bg-surface-container text-on-surface border border-divider font-label text-label-sm focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary">
        ${options
          .map(
            (option) =>
              `<option value="${esc(option.value)}" ${releaseFilter[field] === option.value ? 'selected' : ''}>${esc(
                option.label
              )}</option>`
          )
          .join('')}
      </select>`;
    const releaseControls =
      section.controls === 'release'
        ? `<div class="flex flex-wrap items-center gap-gutter-xs" role="group" aria-label="Filter releases">
            ${releaseFilterSelect('service', 'Filter releases by service', [
              { value: 'all', label: 'All services' },
              ...releaseServices.map((service) => ({ value: service, label: service })),
            ])}
            ${releaseFilterSelect('status', 'Filter releases by status', [
              { value: 'all', label: 'All statuses' },
              ...RELEASE_STATUSES.map((status) => ({ value: status.value, label: status.label })),
            ])}
          </div>`
        : '';

    const rightSide =
      section.controls === 'env'
        ? `<div class="flex items-center gap-gutter-xs">
            <button type="button" data-action="env-add-toggle" data-section-id="${esc(
              section.id
            )}" class="inline-flex items-center gap-gutter-xs bg-surface-container text-on-surface border border-divider px-gutter-sm py-0.5 rounded font-label text-label-sm hover:bg-surface-container-high">
              ${ICON('add', 13)}<span>Add variable</span>
            </button>
            <button type="button" data-action="env-export" class="inline-flex items-center gap-gutter-xs bg-primary text-on-primary px-gutter-sm py-0.5 rounded font-label text-label-sm hover:bg-on-primary-container">
              ${ICON('output', 13)}<span>Export .env</span>
            </button>
          </div>`
        : section.controls === 'release'
          ? `<div class="flex items-center gap-gutter-xs">
              <button type="button" data-action="release-copy-active" data-section-id="${esc(
                section.id
              )}" class="inline-flex items-center gap-gutter-xs bg-surface-container text-on-surface border border-divider px-gutter-sm py-0.5 rounded font-label text-label-sm hover:bg-surface-container-high">
                ${ICON('content_copy', 13)}<span>Copy active</span>
              </button>
              <button type="button" data-action="release-add" data-section-id="${esc(
                section.id
              )}" class="inline-flex items-center gap-gutter-xs bg-primary text-on-primary px-gutter-sm py-0.5 rounded font-label text-label-sm hover:bg-on-primary-container">
                ${ICON('add', 13)}<span>Add release</span>
              </button>
            </div>`
          : section.controls === 'api'
            ? `<div class="flex items-center gap-gutter-xs">
                <button type="button" data-action="api-add" data-section-id="${esc(
                  section.id
                )}" class="inline-flex items-center gap-gutter-xs bg-primary text-on-primary px-gutter-sm py-0.5 rounded font-label text-label-sm hover:bg-on-primary-container">
                  ${ICON('add', 13)}<span>Add API</span>
                </button>
                <button type="button" data-action="api-copy-curl" data-section-id="${esc(
                  section.id
                )}" class="inline-flex items-center gap-gutter-xs bg-surface-container text-on-surface border border-divider px-gutter-sm py-0.5 rounded font-label text-label-sm hover:bg-surface-container-high">
                  ${ICON('content_copy', 13)}<span>Copy cURL</span>
                </button>
              </div>`
            : `<span class="font-label text-label-sm text-section-header-text/70">${esc(section.meta || '')}</span>`;

    const formOpen = section.controls === 'env' && state.ui.envFormSectionId === section.id;

    return `<div class="group grid grid-cols-[44px_1fr] items-center bg-section-header-bg border-l-2 ${sectionAccentBorder(
      accent
    )} hover:bg-row-hover-bg">
      ${line == null ? emptyLineGutter('py-1.5') : lineCell(line, 'py-1.5')}
      <div class="px-gutter-lg py-1.5 flex flex-wrap items-center justify-between gap-gutter-sm">
        <div class="flex flex-wrap items-center gap-gutter-sm">
          <button type="button" data-action="toggle-section-collapse" data-section-id="${esc(
            section.id
          )}" aria-expanded="${!section.collapsed}" aria-label="${
      section.collapsed ? 'Expand' : 'Collapse'
    } ${esc(section.title)}" title="${section.collapsed ? 'Expand section' : 'Collapse section'}"
            class="inline-flex items-center justify-center w-6 h-7 rounded text-section-header-text/70 hover:text-primary hover:bg-row-hover-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            ${ICON(section.collapsed ? 'expand_more' : 'unfold_less', 16)}
          </button>
          <button type="button" class="drag-handle inline-flex items-center justify-center text-section-header-text/70 hover:text-primary cursor-grab active:cursor-grabbing rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" aria-label="Drag to reorder ${esc(
            section.title
          )} section" title="Drag to reorder section">
            ${ICON('drag_indicator', 16)}
          </button>
          <span class="inline-flex items-center self-stretch" aria-hidden="true"><span class="w-1.5 h-4 ${accentBar}"></span></span>
          ${titleMarkup}
          ${badge}
          ${renderTags(section.tags)}
          ${envControls}
          ${releaseControls}
        </div>
        <div class="flex flex-wrap items-center gap-gutter-xs">
          ${snippetControls}
          ${rightSide}
          ${sectionUtilityButtons(section)}
        </div>
      </div>
    </div>
    ${
      formOpen
        ? `<div class="grid grid-cols-[44px_1fr] items-center bg-section-header-bg/60 border-b border-section-border">
            <div class="py-2 pr-gutter-sm self-stretch flex items-center justify-end font-mono text-mono-sm text-on-surface-variant border-r border-divider select-none">+</div>
            <div class="px-gutter-lg py-2 flex flex-wrap items-center gap-gutter-sm">
              <label for="new-env-key-${esc(section.id)}" class="sr-only">Variable key</label>
              <input id="new-env-key-${esc(section.id)}" data-env-new-key type="text" placeholder="API_KEY" spellcheck="false"
                class="w-40 px-gutter-sm py-1 rounded bg-input-bg border border-input-border font-mono text-mono-sm text-on-surface focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary" />
              <span class="font-mono text-mono-sm text-on-surface-variant">=</span>
              <label for="new-env-val-${esc(section.id)}" class="sr-only">Variable value</label>
              <input id="new-env-val-${esc(section.id)}" data-env-new-val type="text" placeholder="sk_test_..." spellcheck="false"
                class="flex-1 min-w-[180px] px-gutter-sm py-1 rounded bg-input-bg border border-input-border font-mono text-mono-sm text-on-surface focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary" />
              <label for="new-env-scope-${esc(section.id)}" class="sr-only">Environment</label>
              <select id="new-env-scope-${esc(section.id)}" data-env-new-scope class="px-gutter-sm py-1 rounded bg-input-bg border border-input-border font-label text-label-sm text-on-surface focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary">
                <option value="STAGING">STAGING</option>
                <option value="PROD">PROD</option>
              </select>
              <button type="button" data-action="env-save" data-section-id="${esc(section.id)}" class="px-gutter-md py-1 rounded bg-primary text-on-primary font-label text-label-sm hover:bg-on-primary-container">Save</button>
            </div>
          </div>`
        : ''
    }`;
  }

  function renderRow(row, ctx) {
    switch (row.type) {
      case 'command':
        return renderCommandRow(row, ctx);
      case 'check':
        return renderCheckRow(row, ctx);
      case 'link':
        return renderLinkRow(row, ctx);
      case 'credential':
        return renderCredentialRow(row, ctx);
      case 'env':
        return renderEnvRow(row, ctx);
      case 'ssh':
        return renderSshRow(row, ctx);
      case 'snippet':
        return renderSnippetRow(row, ctx);
      case 'release':
        return renderReleaseRow(row, ctx);
      default:
        return `<div class="group row-item grid grid-cols-[44px_1fr] items-center hover:bg-row-hover-bg searchable-row" data-row-id="${esc(
          row.id
        )}" data-kind="note">
          ${lineCell(ctx.next(), 'py-1.5')}
          <div class="px-gutter-lg py-1.5 flex flex-wrap items-center justify-between gap-gutter-sm">
            <div class="flex flex-wrap items-center gap-gutter-sm min-w-0">
              <span class="edit-on-dblclick font-body text-body-sm text-on-surface-variant">${esc(row.text || '')}</span>
              ${renderTags(row.tags)}
            </div>
            <div class="flex items-center gap-gutter-xs">
              ${copyButton(row.text || '', 'note', { variant: 'xs' })}
              ${rowUtilityButtons(row, 'note')}
            </div>
          </div>
        </div>`;
    }
  }

  function renderRowsFor(section, ctx) {
    return (section.rows || []).map((row) => renderRow(row, ctx)).join('');
  }

  function renderSectionMarkdown(section, ctx) {
    const text = sectionMarkdownText(section);
    const line = ctx.next();
    const body = text.trim()
      ? D.renderMarkdown(text, { renderCode: highlightMarkdownCode })
      : '<p class="md-empty">Nothing here yet. Switch to Raw to write Markdown for this section.</p>';
    return `<div class="grid grid-cols-[44px_1fr] items-start searchable-row" data-kind="note" data-section-markdown="${esc(section.id)}">
      ${lineCell(line, 'pt-[18px]', 'items-start')}
      <div class="markdown-preview px-gutter-lg py-3">
        <div class="markdown-body max-w-3xl">${body}</div>
      </div>
    </div>`;
  }

  function metaToggleButton() {
    const hidden = state.ui.hideRawMeta;
    return `<button type="button" data-action="toggle-raw-meta" aria-pressed="${hidden}" title="${
      hidden ? 'Show the hidden GUI metadata comments' : 'Hide the GUI metadata comments'
    }"
      class="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded font-label text-label-sm border transition-colors duration-state-change ${
        hidden
          ? 'bg-primary text-on-primary border-primary'
          : 'bg-surface-container text-on-surface border-divider hover:bg-surface-container-high'
      }">
      ${ICON(hidden ? 'visibility_off' : 'visibility', 14)}<span>Metadata</span>
    </button>`;
  }

  function shortcutsButton() {
    const open = state.ui.shortcutsOpen;
    return `<button type="button" data-action="toggle-shortcuts" aria-expanded="${open}" title="Keyboard shortcuts for the raw editor"
      class="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded font-label text-label-sm border transition-colors duration-state-change ${
        open
          ? 'bg-primary text-on-primary border-primary'
          : 'bg-surface-container text-on-surface border-divider hover:bg-surface-container-high'
      }">
      ${ICON('keyboard', 14)}<span>Shortcuts</span>
    </button>`;
  }

  function rawHighlightingEnabled() {
    return state.ui.rawHighlighting !== false && state.workspace?.settings?.rawHighlighting !== false;
  }

  function rawEditorLanguageFor(section, value) {
    const settings = state.workspace?.settings || {};
    const override = String(state.ui.rawEditorLanguage || settings.rawEditorLanguage || 'auto').toLowerCase();
    if (override && override !== 'auto') return override;
    if (section?.kind) {
      const kindLang = {
        snippet: (section.rows || []).find((row) => row.type === 'snippet')?.lang || '',
        command: (section.rows || []).find((row) => row.type === 'command')?.lang || '',
      };
      const fromKind = kindLang[section.kind];
      if (fromKind) return fromKind;
    }
    if (D.highlight?.detectLanguage) {
      const detected = D.highlight.detectLanguage(value || '');
      if (detected && detected !== 'text') return detected;
    }
    return 'markdown';
  }

  function rawLanguageOptions() {
    const options = [{ id: 'auto', label: 'Auto-detect' }];
    if (D.highlight?.supportedLanguages) options.push(...D.highlight.supportedLanguages());
    else options.push({ id: 'markdown', label: 'Markdown' });
    return options;
  }

  function rawLanguageSelect() {
    const selected = String(state.ui.rawEditorLanguage || state.workspace?.settings?.rawEditorLanguage || 'auto').toLowerCase();
    return `<label class="inline-flex items-center gap-gutter-xs font-label text-label-sm text-on-surface-variant">Language
      <select data-raw-language aria-label="Raw editor language" class="px-gutter-sm py-gutter-xs rounded bg-input-bg border border-input-border font-label text-label-sm text-on-surface focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary">
        ${rawLanguageOptions()
          .map((option) => `<option value="${esc(option.id)}" ${option.id === selected || (selected === 'auto' && option.id === 'auto') ? 'selected' : ''}>${esc(option.label)}</option>`)
          .join('')}
      </select>
    </label>`;
  }

  function rawHighlightToggle() {
    const enabled = rawHighlightingEnabled();
    return `<button type="button" data-action="toggle-raw-highlight" aria-pressed="${enabled}" title="${enabled ? 'Turn syntax highlighting off' : 'Turn syntax highlighting on'}"
      class="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded font-label text-label-sm border transition-colors duration-state-change ${
        enabled
          ? 'bg-primary text-on-primary border-primary hover:bg-on-primary-container'
          : 'bg-surface-container text-on-surface border-divider hover:bg-surface-container-high'
      }">
      ${ICON('palette', 14)}<span>Syntax</span>
    </button>`;
  }

  function shortcutsPanel() {
    if (!state.ui.shortcutsOpen) return '';
    return `<div class="rounded border border-divider bg-surface-container-low p-gutter-md flex flex-col gap-gutter-sm" role="region" aria-label="Raw editor shortcuts">
      <div class="flex items-center justify-between gap-gutter-sm">
        <span class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">Raw editor</span>
        <span class="font-body text-label-sm text-on-surface-variant">Cmd (macOS) works in place of Ctrl</span>
      </div>
      ${SHORTCUT_GROUPS.map(
        (group) => `<div class="flex flex-col gap-gutter-xs">
          <span class="font-title text-title-sm text-on-surface">${esc(group.title)}</span>
          <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-x-gutter-lg gap-y-1">
            ${group.items
              .map(
                ([keys, label]) => `<div class="flex items-center justify-between gap-gutter-sm min-w-0">
                  <span class="font-body text-body-sm text-on-surface-variant truncate" title="${esc(label)}">${esc(label)}</span>
                  <kbd class="shrink-0 px-1.5 py-0.5 border border-divider bg-surface-container-high font-mono text-mono-sm text-on-surface rounded-sm whitespace-nowrap">${esc(
                    keys
                  )}</kbd>
                </div>`
              )
              .join('')}
          </div>
        </div>`
      ).join('')}
    </div>`;
  }

  function renderSectionRaw(section, ctx, index) {
    if (section.collapsed) return collapsedSectionHtml(section, index, ctx);
    const markdown = D.sectionsToMarkdown({ sections: [section] });
    const hideMeta = state.ui.hideRawMeta;
    const lines = rawLines(markdown, hideMeta);
    const height = state.sectionHeights[section.id];
    const header = renderSectionHeader(section, ctx.next(), index === 0);
    const lineStart = ctx.line;
    const numbers = lines.map(() => ctx.next());
    const value = lines.map((entry) => entry.line).join('\n');
    const language = rawEditorLanguageFor(section, value);
    const editorStyle = height ? ` style="height:${Number(height)}px;flex:0 0 auto"` : '';
    const markdownSection = isMarkdownSection(section);
    return `<section id="sec-${esc(section.id)}" class="smart-block transition-opacity duration-state-change bg-section-bg flex flex-col flex-1 min-h-[220px]" data-section-id="${esc(
      section.id
    )}" data-kind="${esc(section.kind)}">
      ${header}
      <div class="grid grid-cols-[44px_1fr] items-start flex-1 bg-section-bg">
        <div data-raw-gutter data-line-start="${lineStart}" class="line-num py-2 pr-gutter-sm self-stretch flex flex-col items-end font-mono text-mono-sm text-on-surface-variant border-r border-divider select-none tabular-nums leading-[20px]">${numbers
          .map((line) => `<span>${line}</span>`)
          .join('')}</div>
        <div class="px-gutter-lg py-2 flex flex-col gap-gutter-sm h-full min-h-0">
          <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
            <span class="font-label text-label-sm text-on-surface-variant">${
              markdownSection
                ? 'Markdown document · edit, then apply — saved as one note, not one row per line'
                : 'Raw text · edit, then apply to rebuild this section'
            }</span>
            <div class="flex items-center gap-gutter-xs">
              ${shortcutsButton()}
              ${metaToggleButton()}
              ${rawHighlightToggle()}
              ${rawLanguageSelect()}
              <button type="button" data-action="apply-section-raw" data-section-id="${esc(
                section.id
              )}" class="inline-flex items-center gap-gutter-xs bg-primary text-on-primary px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-on-primary-container">
                ${ICON('refresh', 14)}<span>Apply</span>
              </button>
              <button type="button" data-action="toggle-section-view" data-section-id="${esc(
                section.id
              )}" class="inline-flex items-center gap-gutter-xs bg-surface-container text-on-surface border border-divider px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-surface-container-high">
                ${ICON('data_object', 14)}<span>GUI</span>
              </button>
            </div>
          </div>
          ${shortcutsPanel()}
          <div class="raw-editor relative flex flex-1 min-h-[112px] resize-y overflow-hidden bg-input-bg border border-input-border rounded focus-within:border-primary focus-within:ring-1 focus-within:ring-primary"
            data-raw-resize data-section-id="${esc(section.id)}"${editorStyle}>
            <div aria-hidden="true" data-raw-language="${esc(language)}" class="raw-editor-highlight absolute inset-0 overflow-hidden pointer-events-none p-gutter-md font-mono text-mono-sm leading-[20px] whitespace-pre-wrap break-words text-on-surface">${rawHighlightHtml(
              lines,
              { language, highlighting: rawHighlightingEnabled() }
            )}</div>
            <textarea data-section-raw="${esc(section.id)}" spellcheck="false" wrap="soft"
              class="raw-editor-input relative z-10 w-full h-full p-gutter-md font-mono text-mono-sm leading-[20px] bg-transparent text-transparent caret-on-surface resize-none focus:outline-none">${esc(
                value
              )}</textarea>
            <span class="resize-hint absolute right-1 bottom-1 z-20 pointer-events-none text-on-surface-variant" aria-hidden="true">${ICON(
              'drag_indicator',
              14
            )}</span>
          </div>
        </div>
      </div>
    </section>`;
  }

  function collapsedSectionHtml(section, index, ctx) {
    const header = renderSectionHeader(section, ctx.next(), index === 0);
    return `<section id="sec-${esc(section.id)}" class="smart-block transition-opacity duration-state-change bg-section-bg" data-section-id="${esc(
      section.id
    )}" data-kind="${esc(section.kind)}" data-collapsed="true">
      ${header}
    </section>`;
  }

  function renderSection(section, index, ctx) {
    if (section.collapsed) return collapsedSectionHtml(section, index, ctx);
    if (sectionView(section) === 'raw') return renderSectionRaw(section, ctx, index);
    if (section.kind === 'api') return renderApiSection(section, ctx, index === 0);

    // Reserve the header's line number before rows consume the counter.
    const header = renderSectionHeader(section, ctx.next(), index === 0);

    return `<section id="sec-${esc(section.id)}" class="smart-block transition-opacity duration-state-change bg-section-bg" data-section-id="${esc(
      section.id
    )}" data-kind="${esc(section.kind)}">
      ${header}
      ${isMarkdownSection(section) ? renderSectionMarkdown(section, ctx) : renderRowsFor(section, ctx)}
    </section>`;
  }

  function renderSmartView(tab) {
    const ctx = { line: 1, next() { return this.line++; } };
    const sections = tab.sections.map((section, index) => renderSection(section, index, ctx)).join('');
    return {
      html: `<div class="divide-y divide-section-border/40 flex flex-col min-h-full">${sections}</div>
        <div id="no-results" class="hidden p-gutter-xl text-center font-body text-body-sm text-on-surface-variant">
          No tokens match the current filters.
        </div>`,
      lineCount: Math.max(1, ctx.line - 1),
      tokenCount: D.countTokens(tab.sections).all,
    };
  }

  function renderRawView(tab) {
    const draft = state.formatDraft?.tabId === tab.id ? state.formatDraft : null;
    const raw = draft ? draft.text : tab.rawText || '';
    const hideMeta = state.ui.hideRawMeta;
    const preview = Boolean(state.ui.rawMarkdownPreview);
    const lines = rawLines(raw, hideMeta);
    const value = lines.map((entry) => entry.line).join('\n');
    const lineCount = lines.length;
    const usingOllama = Boolean(state.workspace.settings?.ollamaEnabled);
    const previewSource = stripRawMeta(splitMetaLines(raw));
    const statusText = draft
      ? 'Formatted preview · Save to keep or Undo to discard'
      : preview
        ? 'Markdown preview · rendered from the raw Markdown'
        : 'Raw notepad · edits are saved automatically';
    const markdownToggle = `<button type="button" data-action="toggle-raw-markdown" aria-pressed="${preview}" title="${
      preview ? 'Switch back to the raw Markdown editor' : 'Render this note as read-only Markdown'
    }"
      class="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded font-label text-label-sm border transition-colors duration-state-change ${
        preview
          ? 'bg-primary text-on-primary border-primary hover:bg-on-primary-container'
          : 'bg-surface-container text-on-surface border-divider hover:bg-surface-container-high'
      }">
      ${ICON(preview ? 'code' : 'description', 14)}<span>${preview ? 'Raw editor' : 'View as Markdown'}</span>
    </button>`;
    const language = rawEditorLanguageFor(null, value);
    const editorPane = `<label for="raw-editor-textarea" class="sr-only">Raw Notepad++ text</label>
        <div class="raw-editor relative flex flex-1 min-h-[320px] resize-y overflow-hidden bg-input-bg border border-input-border rounded-md focus-within:border-primary focus-within:ring-1 focus-within:ring-primary"
          data-raw-resize>
          <div aria-hidden="true" data-raw-language="${esc(language)}" class="raw-editor-highlight absolute inset-0 overflow-hidden pointer-events-none p-gutter-md font-mono text-mono-md leading-[20px] whitespace-pre-wrap break-words text-on-surface">${rawHighlightHtml(
            lines,
            { language, highlighting: rawHighlightingEnabled() }
          )}</div>
          <textarea id="raw-editor-textarea" spellcheck="false" wrap="soft"
            class="raw-editor-input relative z-10 w-full h-full p-gutter-md font-mono text-mono-md leading-[20px] bg-transparent text-transparent caret-on-surface resize-none focus:outline-none">${esc(
              value
            )}</textarea>
          <span class="resize-hint absolute right-1 bottom-1 z-20 pointer-events-none text-on-surface-variant" aria-hidden="true">${ICON(
            'drag_indicator',
            14
          )}</span>
        </div>`;
    const previewPane = `<div class="markdown-preview flex-1 min-h-[320px] overflow-auto rounded-md border border-divider p-gutter-lg"
          data-markdown-preview tabindex="0" aria-label="Markdown preview">
          <div class="markdown-body max-w-3xl mx-auto">${
            previewSource.trim()
              ? D.renderMarkdown(raw, { renderCode: highlightMarkdownCode })
              : '<p class="md-empty">Nothing to preview yet. Switch to the raw editor and write some Markdown.</p>'
          }</div>
        </div>`;
    return {
      html: `<div class="p-gutter-lg flex flex-col gap-gutter-md h-full min-h-0">
        <div class="flex flex-wrap items-center justify-between gap-gutter-sm shrink-0">
          <span class="font-label text-label-sm ${
            draft ? 'text-primary' : 'text-on-surface-variant'
          }">${statusText}</span>
          <div class="flex flex-wrap items-center gap-gutter-xs">
            ${markdownToggle}
            ${preview ? copyButton(previewSource, 'Markdown', { labelText: 'Copy Markdown' }) : ''}
            ${preview ? '' : `${shortcutsButton()}${metaToggleButton()}${rawHighlightToggle()}${rawLanguageSelect()}`}
            <button type="button" data-action="format-raw" ${state.formatting ? 'disabled' : ''}
              class="inline-flex items-center gap-gutter-xs bg-surface-container text-on-surface border border-divider px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-surface-container-high disabled:opacity-50 disabled:cursor-not-allowed">
              ${ICON('format_quote', 14)}<span>${state.formatting ? 'Formatting…' : usingOllama ? 'Format with Ollama' : 'Auto-format'}</span>
            </button>
            ${
              draft
                ? `<button type="button" data-action="undo-format"
                    class="inline-flex items-center gap-gutter-xs bg-surface-container text-on-surface border border-divider px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-surface-container-high">
                    ${ICON('refresh', 14)}<span>Undo</span>
                  </button>`
                : ''
            }
            <button type="button" data-action="rebuild-raw"
              class="inline-flex items-center gap-gutter-xs bg-surface-container text-on-surface border border-divider px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-surface-container-high">
              ${ICON('refresh', 14)}<span>Rebuild smart view</span>
            </button>
            <button type="button" data-action="save-raw"
              class="inline-flex items-center gap-gutter-xs bg-primary text-on-primary px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-on-primary-container">
              ${ICON('save', 14)}<span>${draft ? 'Save formatted' : 'Save'}</span>
            </button>
          </div>
        </div>
        ${preview ? '' : shortcutsPanel()}
        ${preview ? previewPane : editorPane}
      </div>`,
      lineCount,
      charCount: raw.length,
    };
  }

  function renderDocView(tab) {
    return `<div class="p-gutter-xl">
      <div class="max-w-2xl flex flex-col gap-gutter-md">
        <h2 class="font-headline text-headline-md text-on-surface">${esc(tab.title)}</h2>
        <p class="font-body text-body-sm text-on-surface-variant">${esc(tab.description || '')}</p>
        <div id="doc-overview" class="flex flex-col gap-gutter-sm">
          ${(tab.rows || [])
            .map(
              (row) => `<div class="doc-row searchable-row p-gutter-md rounded-md bg-surface-container-low border border-divider flex items-center justify-between gap-gutter-md">
                <code class="font-mono text-mono-sm text-on-surface break-all">${esc(row.code)}</code>
                ${copyButton(row.code, 'line')}
              </div>`
            )
            .join('')}
        </div>
      </div>
      <div id="no-results" class="hidden p-gutter-xl text-center font-body text-body-sm text-on-surface-variant">No lines match the current filters.</div>
    </div>`;
  }

  function renderLibraryView(tab) {
    const langs = Array.from(new Set((tab.cards || []).map((card) => card.lang)));
    return `<div class="p-gutter-xl">
      <div class="max-w-4xl flex flex-col gap-gutter-lg">
        <div class="flex flex-wrap items-center justify-between gap-gutter-md">
          <div>
            <h2 class="font-headline text-headline-md text-on-surface">Snippets Library</h2>
            <p class="font-body text-body-sm text-on-surface-variant">${esc(tab.description || '')}</p>
          </div>
          <div class="flex flex-wrap items-center gap-gutter-xs" role="group" aria-label="Filter library by language">
            ${[{ key: 'all', label: `All (${(tab.cards || []).length})` }, ...langs.map((lang) => ({ key: lang, label: lang.charAt(0).toUpperCase() + lang.slice(1) }))]
              .map((filter) => {
                const active = state.ui.libLang === filter.key;
                const mono = filter.key === 'all' ? '' : 'font-mono text-mono-sm';
                return `<button type="button" data-action="lib-lang" data-lib-lang="${esc(filter.key)}"
                  class="lib-lang-btn px-gutter-sm py-0.5 rounded-sm font-label text-label-sm ${mono} ${
                    active
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface-container text-on-surface-variant border border-divider hover:bg-surface-container-high'
                  }">${esc(filter.label)}</button>`;
              })
              .join('')}
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
          ${(tab.cards || [])
            .map(
              (card) => `<div id="lib-card-${esc(card.id)}" class="lib-card searchable-row p-gutter-md rounded-md bg-surface-container-low border border-divider flex flex-col gap-gutter-sm" data-lang="${esc(
                card.lang
              )}">
                <div class="flex items-center justify-between gap-gutter-sm">
                  <div class="flex items-center gap-gutter-sm">
                    <span class="font-title text-title-sm text-on-surface">${esc(card.title)}</span>
                    <span class="px-gutter-sm py-0.5 rounded-full ${langBadgeTone(
                      card.lang
                    )} font-mono text-mono-sm">${esc(card.lang)}</span>
                  </div>
                  ${copyButton(card.code, `${card.title} snippet`)}
                </div>
                <pre class="snippet-code p-gutter-sm rounded bg-code-bg text-code-text border border-divider font-mono text-mono-sm overflow-x-auto leading-relaxed">${highlightCode(
                  card.code,
                  card.lang
                )}</pre>
              </div>`
            )
            .join('')}
        </div>
      </div>
      <div id="no-results" class="hidden p-gutter-xl text-center font-body text-body-sm text-on-surface-variant">No snippets match the current filters.</div>
    </div>`;
  }

  function displayPath(value) {
    if (!value) return '';
    return String(value)
      .replace(/^[A-Za-z]:\\Users\\[^\\]+\\AppData\\Roaming/i, '%APPDATA%')
      .replace(/^\/Users\/[^/]+/i, '~')
      .replace(/^\/home\/[^/]+/i, '~');
  }

  function updateCheckLabel() {
    if (state.update.portable) return 'Installer required';
    if (state.update.state === 'checking') return 'Checking…';
    if (state.update.state === 'downloading') return 'Downloading…';
    return 'Check for updates';
  }

  function currentTheme() {
    if (!THEMES) return null;
    const settings = state.workspace?.settings || {};
    return THEMES.resolveTheme(settings.themeId, settings.customThemes);
  }

  function applyCurrentTheme() {
    const theme = currentTheme();
    if (!theme || !THEMES) return;
    if (state.workspace?.settings && state.workspace.settings.themeId !== theme.id) {
      state.workspace.settings.themeId = theme.id;
    }
    THEMES.applyTheme(theme);
    applyCurrentSyntaxTheme();
    persistThemeCache();
  }

  function persistThemeCache() {
    const settings = state.workspace?.settings || {};
    try {
      localStorage.setItem(
        'devpad.theme-cache',
        JSON.stringify({
          themeId: settings.themeId || '',
          customThemes: settings.customThemes || [],
          syntaxThemeId: settings.syntaxThemeId || 'auto',
          customSyntaxThemes: settings.customSyntaxThemes || [],
        })
      );
    } catch {
      /* localStorage can be unavailable in hardened environments */
    }
  }

  function customSyntaxThemeSpecs() {
    return state.workspace?.settings?.customSyntaxThemes || [];
  }

  function customSyntaxThemeList() {
    if (!THEMES) return [];
    return THEMES.customSyntaxThemes(customSyntaxThemeSpecs());
  }

  function currentSyntaxTheme() {
    if (!THEMES) return null;
    const settings = state.workspace?.settings || {};
    const requested = String(settings.syntaxThemeId || 'auto').toLowerCase();
    if (requested && requested !== 'auto') {
      return THEMES.resolveSyntaxTheme(requested, settings.customSyntaxThemes || []);
    }
    const appTheme = currentTheme();
    const fallbackId = appTheme?.mode === 'light' ? 'editor-light-plus' : 'editor-dark-plus';
    return THEMES.resolveSyntaxTheme(fallbackId, settings.customSyntaxThemes || []);
  }

  function applyCurrentSyntaxTheme() {
    if (!THEMES?.applySyntaxTheme) return;
    const theme = currentSyntaxTheme();
    if (!theme) return;
    THEMES.applySyntaxTheme(theme, customSyntaxThemeSpecs());
    return theme;
  }

  function renderSyntaxThemeCard(theme, selected, custom = false) {
    const colors = theme.colors || {};
    const swatchKeys = ['keyword', 'string', 'number', 'type', 'function', 'constant', 'comment', 'regexp'];
    const swatches = swatchKeys
      .map(
        (key) =>
          `<span class="h-6 flex-1" style="background:${esc(colors[key] || '#000000')}" title="${esc(key)}"></span>`
      )
      .join('');
    const bg = colors.editorBackground || '#000000';
    const fg = colors.editorForeground || '#FFFFFF';
    return `<div class="group flex flex-col border ${
      selected
        ? 'border-primary bg-primary-container/20'
        : 'border-divider bg-surface-container-low hover:bg-surface-container'
    }">
      <button type="button" data-action="syntax-theme-select" data-theme-id="${esc(
        theme.id
      )}" aria-pressed="${selected}" class="w-full text-left p-gutter-md flex flex-col gap-gutter-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
        <span class="flex items-start justify-between gap-gutter-sm">
          <span class="flex flex-col gap-0.5 min-w-0">
            <span class="font-title text-title-sm text-on-surface truncate">${esc(theme.name)}</span>
            <span class="font-body text-label-sm text-on-surface-variant">${
              theme.mode === 'light' ? 'Light' : 'Dark'
            }${custom ? ' · Custom' : ' · Built-in'}</span>
          </span>
          <span class="inline-flex items-center px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${
            selected
              ? 'bg-primary text-on-primary'
              : 'bg-surface-container-high text-on-surface-variant'
          }">${selected ? 'Active' : 'Use'}</span>
        </span>
        <span class="flex h-7 border border-divider overflow-hidden">${swatches}</span>
        <span class="flex items-center gap-gutter-xs min-w-0">
          <span class="w-3.5 h-3.5 shrink-0 border border-divider" style="background:${esc(bg)}" title="editorBackground"></span>
          <span class="w-3.5 h-3.5 shrink-0 border border-divider" style="background:${esc(fg)}" title="editorForeground"></span>
          <span class="font-mono text-mono-sm text-on-surface-variant truncate">${esc(bg)} ${esc(fg)}</span>
        </span>
        <span class="flex flex-col gap-0.5 rounded-sm px-gutter-sm py-1 font-mono text-mono-sm leading-[18px]" style="background:${esc(bg)};color:${esc(fg)}">
          <span><span style="color:${esc(colors.keyword || fg)}">const</span> total = <span style="color:${esc(colors.number || fg)}">42</span>; <span style="color:${esc(colors.comment || fg)}">// hi</span></span>
          <span><span style="color:${esc(colors.string || fg)}">"text"</span> <span style="color:${esc(colors.mdHeading || colors.keyword || fg)}">## Note</span></span>
        </span>
      </button>
      ${
        custom
          ? `<div class="flex items-center justify-end gap-gutter-xs px-gutter-md py-gutter-xs border-t border-divider">
              <button type="button" data-action="syntax-theme-edit" data-theme-id="${esc(
                theme.id
              )}" aria-label="Edit ${esc(theme.name)} syntax theme" title="Edit syntax theme"
                class="row-action-btn inline-flex items-center justify-center w-7 h-7 rounded text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                ${ICON('edit', 13)}
              </button>
              <button type="button" data-action="syntax-theme-delete" data-theme-id="${esc(
                theme.id
              )}" aria-label="Delete ${esc(theme.name)} syntax theme" title="Delete syntax theme"
                class="row-action-btn inline-flex items-center justify-center w-7 h-7 rounded text-on-surface-variant hover:bg-error-container hover:text-on-error-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                ${ICON('delete', 13)}
              </button>
            </div>`
          : ''
      }
    </div>`;
  }

  function customThemeSpecs() {
    return state.workspace?.settings?.customThemes || [];
  }

  function customThemeList() {
    if (!THEMES) return [];
    return THEMES.customThemes(customThemeSpecs());
  }

  function renderThemeCard(theme, selected, custom = false) {
    const swatches = theme.palette
      .map(
        (color) =>
          `<span class="h-6 flex-1" style="background:${esc(color)}" title="${esc(color)}"></span>`
      )
      .join('');
    const roleSwatches = ['background', 'surface', 'primary', 'accent']
      .map(
        (role) =>
          `<span class="w-3.5 h-3.5 shrink-0 border border-divider" style="background:${esc(
            theme.roles[role]
          )}" title="${role}"></span>`
      )
      .join('');
    return `<div class="group flex flex-col border ${
      selected
        ? 'border-primary bg-primary-container/20'
        : 'border-divider bg-surface-container-low hover:bg-surface-container'
    }">
      <button type="button" data-action="theme-select" data-theme-id="${esc(
        theme.id
      )}" aria-pressed="${selected}" class="w-full text-left p-gutter-md flex flex-col gap-gutter-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
        <span class="flex items-start justify-between gap-gutter-sm">
          <span class="flex flex-col gap-0.5 min-w-0">
            <span class="font-title text-title-sm text-on-surface truncate">${esc(theme.name)}</span>
            <span class="font-body text-label-sm text-on-surface-variant">${
              theme.mode === 'light' ? 'Light' : 'Dark'
            }${custom ? ' · Custom' : ' · Built-in'}</span>
          </span>
          <span class="inline-flex items-center px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${
            selected
              ? 'bg-primary text-on-primary'
              : 'bg-surface-container-high text-on-surface-variant'
          }">${selected ? 'Active' : 'Use'}</span>
        </span>
        <span class="flex h-7 border border-divider overflow-hidden">${swatches}</span>
        <span class="flex items-center gap-gutter-xs min-w-0">
          ${roleSwatches}
          <span class="font-mono text-mono-sm text-on-surface-variant truncate">${esc(
            theme.palette.join(' ')
          )}</span>
        </span>
      </button>
      ${
        custom
          ? `<div class="flex items-center justify-end gap-gutter-xs px-gutter-md py-gutter-xs border-t border-divider">
              <button type="button" data-action="theme-edit" data-theme-id="${esc(
                theme.id
              )}" aria-label="Edit ${esc(theme.name)} theme" title="Edit theme"
                class="row-action-btn inline-flex items-center justify-center w-7 h-7 rounded text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                ${ICON('edit', 13)}
              </button>
              <button type="button" data-action="theme-delete" data-theme-id="${esc(
                theme.id
              )}" aria-label="Delete ${esc(theme.name)} theme" title="Delete theme"
                class="row-action-btn inline-flex items-center justify-center w-7 h-7 rounded text-on-surface-variant hover:bg-error-container hover:text-on-error-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                ${ICON('delete', 13)}
              </button>
            </div>`
          : ''
      }
    </div>`;
  }

  function renderAppearanceSettings() {
    if (!THEMES) {
      return `<div id="settings-appearance" class="flex flex-col gap-gutter-md">
        <h3 class="font-headline text-headline-md text-on-surface">Appearance</h3>
        <p class="font-body text-body-sm text-on-surface-variant">The theme engine could not be loaded.</p>
      </div>`;
    }
    const settings = state.workspace.settings;
    const builtIns = THEMES.THEMES;
    const darkThemes = builtIns.filter((theme) => theme.mode === 'dark');
    const lightThemes = builtIns.filter((theme) => theme.mode === 'light');
    const customThemes = customThemeList();
    const selectedId = settings.themeId;
    const syntaxBuiltIns = THEMES.SYNTAX_THEMES || [];
    const syntaxCustom = customSyntaxThemeList();
    const currentSyntax = currentSyntaxTheme();
    const syntaxSelectedId = currentSyntax?.id || '';
    const syntaxMode = String(settings.syntaxThemeId || 'auto').toLowerCase();
    const syntaxGrid = (items, custom = false) =>
      items
        .map((theme) => renderSyntaxThemeCard(theme, theme.id === syntaxSelectedId, custom))
        .join('');
    const themeGrid = (items, custom = false) =>
      items
        .map((theme) => renderThemeCard(theme, theme.id === selectedId, custom))
        .join('');
    const autoCard = `<div class="group flex flex-col border ${
      syntaxMode === 'auto'
        ? 'border-primary bg-primary-container/20'
        : 'border-divider bg-surface-container-low hover:bg-surface-container'
    }">
      <button type="button" data-action="syntax-theme-select" data-theme-id="auto" aria-pressed="${syntaxMode === 'auto'}" class="w-full text-left p-gutter-md flex flex-col gap-gutter-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
        <span class="flex items-start justify-between gap-gutter-sm">
          <span class="flex flex-col gap-0.5 min-w-0">
            <span class="font-title text-title-sm text-on-surface truncate">Auto (follow app theme)</span>
            <span class="font-body text-label-sm text-on-surface-variant">Dark+ in dark themes · Light+ in light themes</span>
          </span>
          <span class="inline-flex items-center px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${
            syntaxMode === 'auto'
              ? 'bg-primary text-on-primary'
              : 'bg-surface-container-high text-on-surface-variant'
          }">${syntaxMode === 'auto' ? 'Active' : 'Use'}</span>
        </span>
        <span class="flex flex-col gap-0.5 rounded-sm px-gutter-sm py-1 font-mono text-mono-sm leading-[18px] bg-surface-container-lowest text-on-surface">
          <span>Current editor theme: <strong>${esc(currentSyntax?.name || '—')}</strong></span>
        </span>
      </button>
    </div>`;
    return `<div id="settings-appearance" class="flex flex-col gap-gutter-md">
      <div class="flex flex-wrap items-start justify-between gap-gutter-md">
        <div class="flex flex-col gap-0.5">
          <h3 class="font-headline text-headline-md text-on-surface">Appearance</h3>
          <p class="font-body text-body-sm text-on-surface-variant">Switch palettes or build your own theme. Changes apply instantly and are saved with this workspace. The editor syntax theme below is independent of the app theme.</p>
        </div>
        <div class="flex flex-wrap items-center gap-gutter-xs">
          <button type="button" data-action="theme-import-open"
            class="inline-flex items-center gap-gutter-xs bg-surface-container text-on-surface border border-divider px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-surface-container-high">
            ${ICON('download', 14)}<span>Import JSON</span>
          </button>
          <button type="button" data-action="theme-new"
            class="inline-flex items-center gap-gutter-xs bg-primary text-on-primary px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-on-primary-container">
            ${ICON('add', 14)}<span>New theme</span>
          </button>
        </div>
      </div>

      <div class="flex flex-col gap-gutter-sm">
        <span class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">Dark themes</span>
        <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-gutter-sm">${themeGrid(darkThemes)}</div>
      </div>

      <div class="flex flex-col gap-gutter-sm">
        <span class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">Light themes</span>
        <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-gutter-sm">${themeGrid(lightThemes)}</div>
      </div>

      <div class="flex flex-col gap-gutter-sm">
        <span class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">Custom themes</span>
        ${
          customThemes.length
            ? `<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-gutter-sm">${themeGrid(
                customThemes,
                true
              )}</div>`
            : `<div class="border border-dashed border-divider bg-surface-container-low p-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
                <span class="font-body text-body-sm text-on-surface-variant">No custom themes yet. Start from a palette or paste theme JSON.</span>
                <button type="button" data-action="theme-new"
                  class="inline-flex items-center gap-gutter-xs bg-surface-container text-on-surface border border-divider px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-surface-container-high">
                  ${ICON('add', 14)}<span>Create theme</span>
                </button>
              </div>`
        }
      </div>

      <div id="settings-syntax-appearance" class="flex flex-col gap-gutter-md border-t border-divider pt-gutter-lg">
        <div class="flex flex-wrap items-start justify-between gap-gutter-md">
          <div class="flex flex-col gap-0.5">
            <h3 class="font-headline text-headline-md text-on-surface">Editor syntax theme</h3>
            <p class="font-body text-body-sm text-on-surface-variant">Colours for the raw editor, snippets and Markdown preview code. Independent of the app theme above. Current: <strong class="text-on-surface">${esc(currentSyntax?.name || '—')}</strong></p>
          </div>
          <div class="flex flex-wrap items-center gap-gutter-xs">
            <button type="button" data-action="syntax-theme-import-open"
              class="inline-flex items-center gap-gutter-xs bg-surface-container text-on-surface border border-divider px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-surface-container-high">
              ${ICON('download', 14)}<span>Import JSON</span>
            </button>
            <button type="button" data-action="syntax-theme-new"
              class="inline-flex items-center gap-gutter-xs bg-primary text-on-primary px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-on-primary-container">
              ${ICON('add', 14)}<span>New syntax theme</span>
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-gutter-sm">${autoCard}</div>

        <div class="flex flex-col gap-gutter-sm">
          <span class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">Built-in editor themes</span>
          <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-gutter-sm">${syntaxGrid(syntaxBuiltIns)}</div>
        </div>

        <div class="flex flex-col gap-gutter-sm">
          <span class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">Custom syntax themes</span>
          ${
            syntaxCustom.length
              ? `<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-gutter-sm">${syntaxGrid(
                  syntaxCustom,
                  true
                )}</div>`
              : `<div class="border border-dashed border-divider bg-surface-container-low p-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
                  <span class="font-body text-body-sm text-on-surface-variant">No custom syntax themes yet. Create one from the current editor palette or import syntax JSON.</span>
                  <button type="button" data-action="syntax-theme-new"
                    class="inline-flex items-center gap-gutter-xs bg-surface-container text-on-surface border border-divider px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-surface-container-high">
                    ${ICON('add', 14)}<span>Create syntax theme</span>
                  </button>
                </div>`
          }
        </div>
      </div>
    </div>`;
  }

  function renderThemePickerContent() {
    if (!THEMES) {
      return `<p class="font-body text-body-sm text-on-surface-variant">The theme engine could not be loaded.</p>`;
    }
    const settings = state.workspace.settings;
    const selectedId = settings.themeId;
    const builtIns = THEMES.THEMES;
    const customThemes = customThemeList();
    const syntaxBuiltIns = THEMES.SYNTAX_THEMES || [];
    const syntaxCustom = customSyntaxThemeList();
    const currentSyntax = currentSyntaxTheme();
    const syntaxMode = String(settings.syntaxThemeId || 'auto').toLowerCase();
    const grid = (items, custom = false) =>
      `<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-gutter-sm">${items
        .map((theme) => renderThemeCard(theme, theme.id === selectedId, custom))
        .join('')}</div>`;
    const syntaxGrid = (items, custom = false) =>
      `<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-gutter-sm">${items
        .map((theme) => renderSyntaxThemeCard(theme, theme.id === currentSyntax?.id, custom))
        .join('')}</div>`;
    const section = (label, items, custom = false) =>
      items.length
        ? `<div class="flex flex-col gap-gutter-sm">
            <span class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">${esc(label)}</span>
            ${grid(items, custom)}
          </div>`
        : '';
    const syntaxSection = (label, items, custom = false) =>
      items.length
        ? `<div class="flex flex-col gap-gutter-sm">
            <span class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">${esc(label)}</span>
            ${syntaxGrid(items, custom)}
          </div>`
        : '';
    return `
      <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
        <span class="font-body text-body-sm text-on-surface-variant">App theme: <strong class="text-on-surface">${esc(
          currentTheme()?.name || 'Custom'
        )}</strong> · Editor theme: <strong class="text-on-surface">${esc(currentSyntax?.name || '—')}</strong>${syntaxMode === 'auto' ? ' <span class="text-on-surface-variant">(auto)</span>' : ''}</span>
        <div class="flex flex-wrap items-center gap-gutter-xs">
          <button type="button" data-action="theme-import-open"
            class="inline-flex items-center gap-gutter-xs bg-surface-container text-on-surface border border-divider px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-surface-container-high">
            ${ICON('download', 14)}<span>Import JSON</span>
          </button>
          <button type="button" data-action="theme-new"
            class="inline-flex items-center gap-gutter-xs bg-primary text-on-primary px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-on-primary-container">
            ${ICON('add', 14)}<span>New theme</span>
          </button>
        </div>
      </div>
      ${section(
        'Dark themes',
        builtIns.filter((theme) => theme.mode === 'dark')
      )}
      ${section(
        'Light themes',
        builtIns.filter((theme) => theme.mode === 'light')
      )}
      ${
        customThemes.length
          ? section('Custom themes', customThemes, true)
          : `<div class="flex flex-col gap-gutter-sm">
              <span class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">Custom themes</span>
              <div class="border border-dashed border-divider bg-surface-container-low p-gutter-md font-body text-body-sm text-on-surface-variant">No custom themes yet. Create one from a palette or import theme JSON.</div>
            </div>`
      }
      <div class="flex flex-col gap-gutter-md border-t border-divider pt-gutter-lg">
        <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
          <span class="font-body text-body-sm text-on-surface-variant">Editor syntax theme (independent): <strong class="text-on-surface">${esc(currentSyntax?.name || '—')}</strong>${syntaxMode === 'auto' ? ' <span class="text-on-surface-variant">(auto)</span>' : ''}</span>
          <div class="flex flex-wrap items-center gap-gutter-xs">
            <button type="button" data-action="syntax-theme-import-open"
              class="inline-flex items-center gap-gutter-xs bg-surface-container text-on-surface border border-divider px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-surface-container-high">
              ${ICON('download', 14)}<span>Import JSON</span>
            </button>
            <button type="button" data-action="syntax-theme-new"
              class="inline-flex items-center gap-gutter-xs bg-primary text-on-primary px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-on-primary-container">
              ${ICON('add', 14)}<span>New syntax theme</span>
            </button>
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-gutter-sm">
          <div class="group flex flex-col border ${
            syntaxMode === 'auto'
              ? 'border-primary bg-primary-container/20'
              : 'border-divider bg-surface-container-low hover:bg-surface-container'
          }">
            <button type="button" data-action="syntax-theme-select" data-theme-id="auto" aria-pressed="${syntaxMode === 'auto'}" class="w-full text-left p-gutter-md flex flex-col gap-gutter-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <span class="flex items-start justify-between gap-gutter-sm">
                <span class="flex flex-col gap-0.5 min-w-0">
                  <span class="font-title text-title-sm text-on-surface truncate">Auto (follow app theme)</span>
                  <span class="font-body text-label-sm text-on-surface-variant">Dark+ in dark themes · Light+ in light themes</span>
                </span>
                <span class="inline-flex items-center px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${
                  syntaxMode === 'auto'
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-container-high text-on-surface-variant'
                }">${syntaxMode === 'auto' ? 'Active' : 'Use'}</span>
              </span>
            </button>
          </div>
        </div>
        ${syntaxSection('Built-in editor themes', syntaxBuiltIns)}
        ${
          syntaxCustom.length
            ? syntaxSection('Custom syntax themes', syntaxCustom, true)
            : `<div class="flex flex-col gap-gutter-sm">
                <span class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">Custom syntax themes</span>
                <div class="border border-dashed border-divider bg-surface-container-low p-gutter-md font-body text-body-sm text-on-surface-variant">No custom syntax themes yet. Create one or import syntax JSON.</div>
              </div>`
        }
      </div>`;
  }

  function openThemePicker() {
    if (!THEMES) {
      showToast('Theme engine unavailable');
      return;
    }
    const modal = $('#theme-picker-modal');
    if (!modal) return;
    const body = $('#theme-picker-body');
    if (body) body.innerHTML = renderThemePickerContent();
    const subtitle = $('#theme-picker-subtitle');
    if (subtitle) {
      subtitle.textContent = `App: ${currentTheme()?.name || '—'} · Editor: ${currentSyntaxTheme()?.name || '—'}. Click a theme to apply it instantly.`;
    }
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    setTimeout(() => {
      modal.querySelector('[aria-pressed="true"]')?.focus();
    }, 40);
  }

  function closeThemePicker() {
    const modal = $('#theme-picker-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }

  function isThemePickerOpen() {
    const modal = $('#theme-picker-modal');
    return Boolean(modal && !modal.classList.contains('hidden'));
  }

  function isSyntaxThemePickerOpen() {
    return isThemePickerOpen();
  }

  const SYNTAX_PREVIEW_CODE = [
    '## Release notes',
    '',
    '- [x] Ship **fast** APIs',
    '- [ ] Review *docs*',
    '',
    '> Tip: paste `curl` from Chrome',
    '',
    '```typescript',
    'const total: number = 42; // answer',
    'function greet(name: string) {',
    '  return `hi ${name}`;',
    '}',
    '```',
    '',
    '| Service | Version |',
    '| --- | --- |',
  ].join('\n');

  function syntaxDraftTheme() {
    if (!THEMES || !state.syntaxThemeDraft) return null;
    const nameInput = $('#syntax-theme-name');
    const name = (nameInput?.value || state.syntaxThemeDraft.name || 'Syntax preview').trim();
    return THEMES.buildSyntaxTheme({
      ...state.syntaxThemeDraft,
      name,
      colors: { ...(state.syntaxThemeDraft.colors || {}) },
    });
  }

  function renderSyntaxThemeFields() {
    const host = $('#syntax-theme-ui-fields');
    if (!host || !THEMES || !state.syntaxThemeDraft) return;
    const theme = syntaxDraftTheme();
    if (!theme) return;
    host.innerHTML = THEMES.SYNTAX_TOKEN_GROUPS.map(
      (group) => `<section class="flex flex-col gap-gutter-xs">
        <span class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">${esc(group.label)}</span>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-xs">
          ${group.tokens
            .map((token) => {
              const value = theme.colors[token.key] || '#000000';
              return `<label class="flex items-center gap-gutter-xs border border-divider bg-surface-container-lowest px-2 py-1 cursor-pointer min-w-0" data-syntax-token-field="${esc(token.key)}" title="${esc(`${token.label} — ${value}`)}">
                <input type="color" data-syntax-theme-token="${esc(token.key)}" value="${esc(value)}" aria-label="${esc(token.label)}" class="theme-color-input w-6 h-6 p-0 border border-divider bg-transparent cursor-pointer shrink-0" />
                <span class="flex flex-col min-w-0 flex-1">
                  <span class="font-body text-label-sm text-on-surface truncate" title="${esc(token.label)}">${esc(token.label)}</span>
                  <span class="font-mono text-mono-sm text-on-surface-variant truncate" data-syntax-token-label="${esc(token.key)}">${esc(value)}</span>
                </span>
              </label>`;
            })
            .join('')}
        </div>
      </section>`
    ).join('');
  }

  function syncSyntaxThemeTokenInputs(theme) {
    const host = $('#syntax-theme-ui-fields');
    if (!host || !theme) return;
    host.querySelectorAll('[data-syntax-token-field]').forEach((field) => {
      const key = field.dataset.syntaxTokenField;
      const value = theme.colors[key];
      if (!value) return;
      const input = field.querySelector('[data-syntax-theme-token]');
      if (input && document.activeElement !== input) input.value = value;
      const label = field.querySelector('[data-syntax-token-label]');
      if (label) label.textContent = value;
    });
  }

  function renderSyntaxThemePreview() {
    const preview = $('#syntax-theme-preview');
    if (!preview || !THEMES || !state.syntaxThemeDraft) return;
    const theme = syntaxDraftTheme();
    if (!theme) return;
    const colors = theme.colors;
    const codeHtml = D.highlight ? D.highlight.highlightCode(SYNTAX_PREVIEW_CODE, 'markdown') : esc(SYNTAX_PREVIEW_CODE);
    preview.innerHTML = `<div class="flex flex-col overflow-hidden" style="background:${esc(colors.editorBackground)};color:${esc(colors.editorForeground)};border:1px solid ${esc(colors.editorIndentGuide)}">
      <div class="px-gutter-sm py-1.5 flex items-center justify-between gap-gutter-sm" style="border-bottom:1px solid ${esc(colors.editorIndentGuide)}">
        <span class="font-title text-title-sm truncate">${esc(theme.name || 'Syntax preview')}</span>
        <span class="px-gutter-sm py-0.5 rounded-full font-label text-label-sm shrink-0" style="background:${esc(colors.editorLineHighlight)};color:${esc(colors.editorForeground)}">${theme.mode === 'light' ? 'Light' : 'Dark'}</span>
      </div>
      <pre class="raw-editor-highlight whitespace-pre-wrap break-words p-gutter-md font-mono text-mono-sm leading-[20px]" style="background:${esc(colors.editorBackground)};color:${esc(colors.editorForeground)}">${codeHtml}\n</pre>
    </div>`;
    syncSyntaxThemeTokenInputs(theme);
  }

  function syncSyntaxThemeModeButtons() {
    if (!state.syntaxThemeDraft) return;
    for (const mode of ['light', 'dark']) {
      const button = $(`#syntax-theme-mode-${mode}`);
      if (!button) continue;
      const active = state.syntaxThemeDraft.mode === mode;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    }
  }

  function openSyntaxThemeModal(themeId = '', options = {}) {
    if (!THEMES) {
      showToast('Theme engine unavailable');
      return;
    }
    const existing = themeId ? customSyntaxThemeSpecs().find((spec) => spec.id === themeId) : null;
    if (themeId && !existing) return;
    const current = currentSyntaxTheme();
    state.syntaxThemeEditingId = existing ? existing.id : '';
    const baseColors = existing
      ? THEMES.buildSyntaxTheme(existing).colors
      : { ...(current?.colors || THEMES.buildSyntaxTheme({ mode: current?.mode || 'dark' }).colors) };
    state.syntaxThemeDraft = {
      id: existing?.id || '',
      name: existing?.name || 'Custom syntax theme',
      mode: existing?.mode || current?.mode || 'dark',
      colors: { ...baseColors },
    };

    const modal = $('#syntax-theme-modal');
    if (!modal) return;
    $('#syntax-theme-modal-title').textContent = existing ? 'Edit syntax theme' : 'New syntax theme';
    $('#syntax-theme-modal-subtitle').textContent = existing
      ? 'Recolour editor canvas, syntax tokens and Markdown scopes, then save.'
      : 'Tune every editor token. Markdown gets its own group below — headings, bold, code, links, tasks and more.';
    $('#syntax-theme-save-label').textContent = existing ? 'Save changes' : 'Save syntax theme';
    $('#syntax-theme-name').value = state.syntaxThemeDraft.name;
    const details = $('#syntax-theme-import-details');
    if (details) details.open = Boolean(options.importMode);
    const json = $('#syntax-theme-json');
    if (json) json.value = '';
    syncSyntaxThemeModeButtons();
    renderSyntaxThemeFields();
    renderSyntaxThemePreview();
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    setTimeout(() => {
      const focusTarget = options.importMode ? $('#syntax-theme-json') : $('#syntax-theme-name');
      focusTarget?.focus();
    }, 40);
  }

  function closeSyntaxThemeModal() {
    const modal = $('#syntax-theme-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    state.syntaxThemeDraft = null;
    state.syntaxThemeEditingId = '';
  }

  function saveSyntaxThemeDraft() {
    if (!THEMES || !state.syntaxThemeDraft) return;
    const name = ($('#syntax-theme-name')?.value || '').trim().slice(0, 80);
    if (!name) {
      showToast('Give the syntax theme a name');
      $('#syntax-theme-name')?.focus();
      return;
    }
    const settings = state.workspace.settings;
    const existing = state.syntaxThemeEditingId
      ? (settings.customSyntaxThemes || []).find((spec) => spec.id === state.syntaxThemeEditingId)
      : null;
    const wasSelected = Boolean(existing && settings.syntaxThemeId === existing.id);
    const built = THEMES.buildSyntaxTheme({
      id: existing?.id || D.uid('syntax-theme'),
      name,
      mode: state.syntaxThemeDraft.mode,
      colors: state.syntaxThemeDraft.colors,
    });
    const spec = {
      id: built.id,
      name: built.name,
      mode: built.mode,
      colors: built.colors,
    };
    if (existing) {
      settings.customSyntaxThemes = (settings.customSyntaxThemes || []).map((entry) =>
        entry.id === existing.id ? spec : entry
      );
    } else {
      settings.customSyntaxThemes = [...(settings.customSyntaxThemes || []), spec];
    }
    if (!existing || wasSelected) settings.syntaxThemeId = spec.id;
    applyCurrentSyntaxTheme();
    persistThemeCache();
    saveNow(false);
    closeSyntaxThemeModal();
    render();
    showToast(existing ? 'Syntax theme updated' : 'Syntax theme created');
  }

  function deleteCustomSyntaxTheme(themeId) {
    const settings = state.workspace.settings;
    const spec = (settings.customSyntaxThemes || []).find((entry) => entry.id === themeId);
    if (!spec) return;
    withConfirm(
      `Delete “${spec.name}”?`,
      'The syntax theme will be removed from this workspace. Your notes and app theme are unchanged.',
      () => {
        settings.customSyntaxThemes = (settings.customSyntaxThemes || []).filter((entry) => entry.id !== themeId);
        if (settings.syntaxThemeId === themeId) settings.syntaxThemeId = 'auto';
        applyCurrentSyntaxTheme();
        persistThemeCache();
        saveNow(false);
        render();
        showToast('Syntax theme deleted');
      },
      'Delete syntax theme'
    );
  }

  function copySyntaxThemeDraftJson() {
    if (!THEMES || !state.syntaxThemeDraft) return;
    const name = ($('#syntax-theme-name')?.value || state.syntaxThemeDraft.name || 'Custom syntax theme').trim();
    copyText(
      THEMES.serializeSyntaxTheme({ ...state.syntaxThemeDraft, name, colors: state.syntaxThemeDraft.colors }),
      'syntax theme JSON'
    );
  }

  function importSyntaxThemeJson() {
    if (!THEMES || !state.syntaxThemeDraft) return;
    const spec = THEMES.parseSyntaxThemeJson($('#syntax-theme-json')?.value || '');
    if (!spec) {
      showToast('Invalid syntax theme JSON');
      return;
    }
    const built = THEMES.buildSyntaxTheme(spec);
    state.syntaxThemeDraft = {
      id: state.syntaxThemeDraft.id || '',
      name: spec.name,
      mode: spec.mode,
      colors: built.colors,
    };
    $('#syntax-theme-name').value = spec.name;
    syncSyntaxThemeModeButtons();
    renderSyntaxThemeFields();
    renderSyntaxThemePreview();
    showToast('Syntax JSON loaded — review and save');
  }

  function syncThemeModeButtons() {
    if (!state.themeDraft) return;
    for (const mode of ['light', 'dark']) {
      const button = $(`#theme-mode-${mode}`);
      if (!button) continue;
      const active = state.themeDraft.mode === mode;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    }
  }

  function normalizedThemeColorKey(key) {
    return String(key || '').replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
  }

  function themeOverrideKey(colors, key) {
    if (!colors || typeof colors !== 'object') return '';
    return Object.keys(colors).find((entry) => normalizedThemeColorKey(entry) === key) || '';
  }

  function themeHasOverride(key) {
    return Boolean(themeOverrideKey(state.themeDraft?.colors, key));
  }

  // Palette/mode changes drop derived colour overrides but keep component-level
  // colour overrides the user picked explicitly.
  function retainThemeUiOverrides(colors) {
    const kept = {};
    for (const [key, value] of Object.entries(colors || {})) {
      if (THEMES.isUiTokenKey(key)) kept[normalizedThemeColorKey(key)] = value;
    }
    return Object.keys(kept).length ? kept : undefined;
  }

  function renderThemeUiFields() {
    const host = $('#theme-ui-fields');
    if (!host || !THEMES || !state.themeDraft) return;
    const theme = THEMES.buildTheme({
      ...state.themeDraft,
      name: ($('#theme-name')?.value || state.themeDraft.name || 'Theme preview').trim(),
    });
    host.innerHTML = THEMES.UI_TOKEN_GROUPS.map(
      (group) => `<section class="flex flex-col gap-gutter-xs">
        <span class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">${esc(group.label)}</span>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-xs">
          ${group.tokens
            .map((token) => {
              const value = theme.colors[token.key] || '#000000';
              const overridden = themeHasOverride(token.key);
              return `<label class="flex items-center gap-gutter-xs border border-divider bg-surface-container-lowest px-2 py-1 cursor-pointer min-w-0" data-token-field="${token.key}" title="${esc(
                `${token.label} — ${value}`
              )}">
                <input type="color" data-theme-token="${esc(token.key)}" value="${esc(value)}" aria-label="${esc(
                  token.label
                )}" class="theme-color-input w-6 h-6 p-0 border border-divider bg-transparent cursor-pointer shrink-0" />
                <span class="flex flex-col min-w-0 flex-1">
                  <span class="font-body text-label-sm text-on-surface truncate" title="${esc(
                    token.label
                  )}">${esc(token.label)}</span>
                  <span class="font-mono text-mono-sm text-on-surface-variant truncate" data-theme-token-label="${esc(
                    token.key
                  )}">${esc(value)}</span>
                </span>
                <button type="button" data-action="theme-token-reset" data-token="${esc(token.key)}" title="Reset ${esc(
                  token.label
                )} to the derived colour" aria-label="Reset ${esc(token.label)}"
                  class="inline-flex items-center justify-center w-5 h-5 rounded-sm text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface shrink-0 ${
                    overridden ? '' : 'hidden'
                  }">
                  ${ICON('restart_alt', 12)}
                </button>
              </label>`;
            })
            .join('')}
        </div>
      </section>`
    ).join('');
  }

  function syncThemeTokenInputs(theme) {
    const host = $('#theme-ui-fields');
    if (!host || !theme) return;
    host.querySelectorAll('[data-token-field]').forEach((field) => {
      const key = field.dataset.tokenField;
      const value = theme.colors[key];
      if (!value) return;
      const input = field.querySelector('[data-theme-token]');
      if (input && document.activeElement !== input) input.value = value;
      const label = field.querySelector('[data-theme-token-label]');
      if (label) label.textContent = value;
      const reset = field.querySelector('[data-action="theme-token-reset"]');
      if (reset) reset.classList.toggle('hidden', !themeHasOverride(key));
    });
  }

  function renderThemePreview() {
    const preview = $('#theme-preview');
    if (!preview || !THEMES || !state.themeDraft) return;
    const nameInput = $('#theme-name');
    const theme = THEMES.buildTheme({
      ...state.themeDraft,
      name: (nameInput?.value || state.themeDraft.name || 'Theme preview').trim(),
    });
    const colors = theme.colors;
    preview.innerHTML = `<div style="background:${colors.background};color:${colors.onBackground};border:1px solid ${colors.divider}" class="flex flex-col overflow-hidden">
      <div style="background:${colors.headerBg};color:${colors.headerText};border-bottom:1px solid ${colors.headerBorder}" class="px-gutter-sm py-1.5 flex items-center justify-between gap-gutter-sm">
        <span class="font-title text-title-sm truncate">${esc(theme.name || 'Theme preview')}</span>
        <span style="background:${colors.headerHover};color:${colors.headerMuted}" class="px-gutter-sm py-0.5 rounded-full font-label text-label-sm shrink-0">${
          theme.mode === 'light' ? 'Light' : 'Dark'
        }</span>
      </div>
      <div style="background:${colors.tabBarBg};border-bottom:1px solid ${colors.tabBarBorder}" class="px-gutter-xs pt-gutter-xs flex items-end gap-gutter-xs overflow-hidden">
        <span style="background:${colors.tabActiveBg};color:${colors.tabActiveText};border-top:2px solid ${colors.tabActiveBorder};border-left:1px solid ${colors.tabBarBorder};border-right:1px solid ${colors.tabBarBorder}" class="px-gutter-sm py-1 font-label text-label-sm">example.md</span>
        <span style="background:${colors.tabBg};color:${colors.tabText}" class="px-gutter-sm py-1 font-label text-label-sm">config.env</span>
      </div>
      <div class="grid grid-cols-[96px_1fr]">
        <div style="background:${colors.sidebarBg};color:${colors.sidebarText};border-right:1px solid ${colors.sidebarBorder}" class="p-gutter-xs flex flex-col gap-0.5">
          <span style="color:${colors.sidebarMuted}" class="font-label text-label-sm uppercase tracking-wider">Notes</span>
          <span style="background:${colors.menuActiveBg};color:${colors.menuActiveText}" class="px-gutter-xs py-0.5 font-body text-label-sm truncate">Active item</span>
          <span style="color:${colors.menuText}" class="px-gutter-xs py-0.5 font-body text-label-sm truncate">Menu item</span>
        </div>
        <div style="background:${colors.sectionBg};color:${colors.editorText}" class="flex flex-col min-w-0">
          <div style="background:${colors.sectionHeaderBg};color:${colors.sectionHeaderText};border-bottom:1px solid ${colors.sectionBorder}" class="px-gutter-sm py-1 font-title text-title-sm truncate">Section title</div>
          <div class="p-gutter-sm flex flex-col gap-gutter-xs">
            <div style="background:${colors.surface};border:1px solid ${colors.divider};color:${colors.onSurface}" class="p-gutter-xs flex items-center justify-between gap-gutter-sm">
              <span class="font-body text-label-sm truncate">Surface card</span>
              <button type="button" style="background:${colors.primary};color:${colors.onPrimary}" class="px-gutter-sm py-0.5 font-label text-label-sm shrink-0">Action</button>
            </div>
            <div class="flex flex-wrap items-center gap-gutter-xs">
              <span style="background:${colors.copyBg};color:${colors.copyText};border:1px solid ${colors.copyBorder}" class="px-gutter-sm py-0.5 font-label text-label-sm inline-flex items-center gap-1">${ICON(
                'content_copy',
                12
              )}<span>Copy</span></span>
              <span style="background:${colors.copyActiveBg};color:${colors.copyActiveText};border:1px solid ${colors.copyBorder}" class="px-gutter-sm py-0.5 font-label text-label-sm inline-flex items-center gap-1">${ICON(
                'check',
                12
              )}<span>Copied</span></span>
              <span style="color:${colors.icon}" class="material-symbols-outlined text-[14px]" aria-hidden="true">settings</span>
              <span style="color:${colors.iconActive}" class="material-symbols-outlined text-[14px]" aria-hidden="true">rocket_launch</span>
            </div>
            <div class="flex flex-wrap items-center gap-gutter-xs">
              <span style="background:${colors.successContainer};color:${colors.onSuccessContainer}" class="px-gutter-sm py-0.5 rounded-full font-label text-label-sm">Success</span>
              <span style="background:${colors.warningContainer};color:${colors.onWarningContainer}" class="px-gutter-sm py-0.5 rounded-full font-label text-label-sm">Warning</span>
              <span style="background:${colors.errorContainer};color:${colors.onErrorContainer}" class="px-gutter-sm py-0.5 rounded-full font-label text-label-sm">Danger</span>
            </div>
          </div>
        </div>
      </div>
    </div>`;
    for (let index = 0; index < 4; index += 1) {
      const label = $(`#theme-color-label-${index}`);
      if (label) label.textContent = state.themeDraft.palette[index] || '—';
      const input = $(`#theme-color-${index}`);
      if (input && document.activeElement !== input) input.value = state.themeDraft.palette[index] || '#000000';
    }
    syncThemeTokenInputs(theme);
  }

  function openThemeModal(themeId = '', options = {}) {
    if (!THEMES) {
      showToast('Theme engine unavailable');
      return;
    }
    const existing = themeId ? customThemeSpecs().find((spec) => spec.id === themeId) : null;
    if (themeId && !existing) return;
    const current = currentTheme();
    const fallback = THEMES.THEMES[0];
    state.themeEditingId = existing ? existing.id : '';
    state.themeDraft = existing
      ? {
          ...existing,
          palette: [...existing.palette],
          ...(existing.roles ? { roles: { ...existing.roles } } : {}),
          ...(existing.colors ? { colors: { ...existing.colors } } : {}),
        }
      : {
          name: 'Custom theme',
          mode: current?.mode || fallback.mode,
          palette: [...(current?.palette || fallback.palette)],
        };

    const modal = $('#theme-modal');
    if (!modal) return;
    $('#theme-modal-title').textContent = existing ? 'Edit theme' : 'New theme';
    $('#theme-modal-subtitle').textContent = existing
      ? 'Update the palette, component colours or mode, then save the theme.'
      : 'Pick four palette colours and fine-tune any component colour. Unset values are derived automatically.';
    $('#theme-save-label').textContent = existing ? 'Save changes' : 'Save theme';
    $('#theme-name').value = state.themeDraft.name;
    for (let index = 0; index < 4; index += 1) {
      const input = $(`#theme-color-${index}`);
      if (input) input.value = state.themeDraft.palette[index] || '#000000';
    }
    syncThemeModeButtons();
    const details = $('#theme-import-details');
    if (details) details.open = Boolean(options.importMode);
    const json = $('#theme-json');
    if (json) json.value = '';
    renderThemeUiFields();
    renderThemePreview();
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    setTimeout(() => {
      const focusTarget = options.importMode ? $('#theme-json') : $('#theme-name');
      focusTarget?.focus();
    }, 40);
  }

  function closeThemeModal() {
    const modal = $('#theme-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    state.themeDraft = null;
    state.themeEditingId = '';
  }

  function saveThemeDraft() {
    if (!THEMES || !state.themeDraft) return;
    const name = ($('#theme-name')?.value || '').trim().slice(0, 80);
    if (!name) {
      showToast('Give the theme a name');
      $('#theme-name')?.focus();
      return;
    }
    const palette = state.themeDraft.palette.map((color) => THEMES.normalizeHex(color));
    if (palette.some((color) => !color)) {
      showToast('Pick four valid colours');
      return;
    }
    const settings = state.workspace.settings;
    const existing = state.themeEditingId
      ? (settings.customThemes || []).find((spec) => spec.id === state.themeEditingId)
      : null;
    const wasSelected = Boolean(existing && settings.themeId === existing.id);
    const spec = {
      id: existing?.id || D.uid('theme'),
      name,
      mode: state.themeDraft.mode,
      palette,
      ...(state.themeDraft.roles ? { roles: state.themeDraft.roles } : {}),
      ...(state.themeDraft.colors ? { colors: state.themeDraft.colors } : {}),
    };
    if (existing) {
      settings.customThemes = settings.customThemes.map((entry) => (entry.id === existing.id ? spec : entry));
    } else {
      settings.customThemes = [...(settings.customThemes || []), spec];
    }
    if (!existing || wasSelected) settings.themeId = spec.id;
    applyCurrentTheme();
    saveNow(false);
    closeThemeModal();
    render();
    showToast(existing ? 'Theme updated' : 'Theme created');
  }

  function deleteCustomTheme(themeId) {
    const settings = state.workspace.settings;
    const spec = (settings.customThemes || []).find((entry) => entry.id === themeId);
    if (!spec) return;
    withConfirm(
      `Delete “${spec.name}”?`,
      'The theme will be removed from this workspace. Your notes and other settings are unchanged.',
      () => {
        settings.customThemes = (settings.customThemes || []).filter((entry) => entry.id !== themeId);
        if (settings.themeId === themeId) settings.themeId = THEMES.DEFAULT_THEME_ID;
        applyCurrentTheme();
        saveNow(false);
        render();
        showToast('Theme deleted');
      },
      'Delete theme'
    );
  }

  function copyThemeDraftJson() {
    if (!THEMES || !state.themeDraft) return;
    const name = ($('#theme-name')?.value || state.themeDraft.name || 'Custom theme').trim();
    copyText(THEMES.serializeTheme({ ...state.themeDraft, name }), 'theme JSON');
  }

  function importThemeJson() {
    if (!THEMES || !state.themeDraft) return;
    const spec = THEMES.parseThemeJson($('#theme-json')?.value || '');
    if (!spec) {
      showToast('Invalid theme JSON');
      return;
    }
    const mergedColors = { ...(spec.ui || {}), ...(spec.colors || {}) };
    state.themeDraft = {
      name: spec.name,
      mode: spec.mode,
      palette: [...spec.palette],
      ...(spec.roles ? { roles: { ...spec.roles } } : {}),
      ...(Object.keys(mergedColors).length ? { colors: mergedColors } : {}),
    };
    $('#theme-name').value = spec.name;
    syncThemeModeButtons();
    renderThemeUiFields();
    renderThemePreview();
    showToast('Theme JSON loaded — review and save');
  }

  function renderSettingsView() {
    const settings = state.workspace.settings;
    const info = state.appInfo || {};
    const dir = settings.defaultSaveDir;
    const update = state.update;
    const updateMessage =
      update.message ||
      (update.portable
        ? 'The portable build does not auto-update. Install the latest installer to update.'
        : update.packaged
          ? 'Updates are checked against the feed configured for this build.'
          : 'Update checks are available in the installed desktop app.');

    const optionCard = (title, description, control) => `
      <div class="flex items-center justify-between gap-gutter-md p-gutter-lg">
        <div class="flex flex-col gap-0.5 min-w-0">
          <span class="font-title text-title-sm text-on-surface">${title}</span>
          <span class="font-body text-body-sm text-on-surface-variant">${description}</span>
        </div>
        ${control}
      </div>`;

    return `<div class="p-gutter-xl">
      <div class="max-w-5xl flex flex-col gap-gutter-xl">
        ${renderAppearanceSettings()}

        <div id="settings-storage" class="flex flex-col gap-gutter-md">
          <div>
            <h3 class="font-headline text-headline-md text-on-surface">Storage</h3>
            <p class="font-body text-body-sm text-on-surface-variant">Choose where exported files and app data live.</p>
          </div>
          <div class="rounded-md border border-divider bg-surface-container-low flex flex-col divide-y divide-outline-variant">
            <div class="p-gutter-lg flex flex-wrap items-center justify-between gap-gutter-md">
              <div class="flex flex-col gap-0.5">
                <span class="font-title text-title-sm text-on-surface">Default save folder</span>
                <span class="font-body text-body-sm text-on-surface-variant">Used for exported notes and .env files. Leave empty to choose a folder each time.</span>
              </div>
              <div class="flex items-center gap-gutter-xs">
                <button type="button" data-action="settings-choose-folder"
                  class="inline-flex items-center gap-gutter-xs bg-surface-container text-on-surface border border-divider px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-surface-container-high">
                  ${ICON('folder', 14)}<span>Choose folder…</span>
                </button>
                ${
                  dir
                    ? `<button type="button" data-action="settings-clear-folder" aria-label="Clear default save folder" title="Clear folder"
                        class="inline-flex items-center justify-center w-7 h-7 rounded text-on-surface-variant hover:bg-surface-container-high">${ICON(
                          'close',
                          14
                        )}</button>`
                    : ''
                }
              </div>
            </div>
            <div class="mx-gutter-lg mb-gutter-lg px-gutter-md py-2 rounded bg-input-bg border border-input-border font-mono text-mono-sm text-on-surface-variant flex items-center gap-gutter-sm">
              ${ICON('folder', 14, 'shrink-0')}
              <span class="break-all" title="${esc(dir)}">${esc(
                dir ? displayPath(dir) : 'No folder selected — you will be asked on every export'
              )}</span>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-gutter-md p-gutter-lg">
              <div class="flex flex-col gap-0.5 min-w-0">
                <span class="font-title text-title-sm text-on-surface">App data folder</span>
                <span class="font-body text-body-sm text-on-surface-variant">Workspace and settings are stored here.</span>
                <span class="font-mono text-mono-sm text-on-surface-variant break-all" title="${esc(
                  info.userData || ''
                )}">${esc(displayPath(info.userData) || 'Unavailable')}</span>
              </div>
              <button type="button" data-action="settings-open-data"
                class="inline-flex items-center gap-gutter-xs bg-surface-container text-on-surface border border-divider px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-surface-container-high">
                ${ICON('folder_open', 14)}<span>Open folder</span>
              </button>
            </div>
          </div>
        </div>

        <div id="settings-behavior" class="flex flex-col gap-gutter-md">
          <h3 class="font-headline text-headline-md text-on-surface">Behavior</h3>
          <div class="rounded-md border border-divider bg-surface-container-low flex flex-col divide-y divide-outline-variant">
            <label class="flex items-center justify-between gap-gutter-md p-gutter-lg cursor-pointer select-none">
              <span class="flex flex-col gap-0.5">
                <span class="font-title text-title-sm text-on-surface">Confirm before deleting</span>
                <span class="font-body text-body-sm text-on-surface-variant">Ask before removing rows, sections or resetting data.</span>
              </span>
              <input type="checkbox" data-setting="confirmDelete" ${settings.confirmDelete ? 'checked' : ''}
                class="w-4 h-4 rounded-sm border-divider text-primary focus:ring-primary" />
            </label>
            <label class="flex items-center justify-between gap-gutter-md p-gutter-lg cursor-pointer select-none">
              <span class="flex flex-col gap-0.5">
                <span class="font-title text-title-sm text-on-surface">Reopen the last note on launch</span>
                <span class="font-body text-body-sm text-on-surface-variant">Otherwise DevPad++ always starts on example.md.</span>
              </span>
              <input type="checkbox" data-setting="reopenLastNote" ${settings.reopenLastNote ? 'checked' : ''}
                class="w-4 h-4 rounded-sm border-divider text-primary focus:ring-primary" />
            </label>
          </div>
        </div>

        <div id="settings-ollama" class="flex flex-col gap-gutter-md">
          <div>
            <h3 class="font-headline text-headline-md text-on-surface">Local AI formatting</h3>
            <p class="font-body text-body-sm text-on-surface-variant">Optional Ollama integration for smarter note formatting. Everything stays on your machine.</p>
          </div>
          <div class="rounded-md border border-divider bg-surface-container-low flex flex-col divide-y divide-outline-variant">
            <label class="flex items-center justify-between gap-gutter-md p-gutter-lg cursor-pointer select-none">
              <span class="flex flex-col gap-0.5">
                <span class="font-title text-title-sm text-on-surface">Use Ollama for Auto-format</span>
                <span class="font-body text-body-sm text-on-surface-variant">When enabled, Raw notepad → Auto-format asks your local Ollama model; the built-in formatter is used as fallback.</span>
              </span>
              <input type="checkbox" data-setting="ollamaEnabled" ${settings.ollamaEnabled ? 'checked' : ''}
                class="w-4 h-4 rounded-sm border-divider text-primary focus:ring-primary" />
            </label>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md p-gutter-lg">
              <label class="flex flex-col gap-1">
                <span class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">Ollama URL</span>
                <input id="ollama-url" data-setting-text="ollamaUrl" type="url" value="${esc(
                  settings.ollamaUrl
                )}" placeholder="http://127.0.0.1:11434" autocomplete="off" spellcheck="false"
                  class="bg-input-bg border border-input-border px-2 py-1.5 font-mono text-mono-md text-on-surface focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary" />
              </label>
              <label class="flex flex-col gap-1">
                <span class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">Model</span>
                <input id="ollama-model" data-setting-text="ollamaModel" type="text" value="${esc(
                  settings.ollamaModel
                )}" placeholder="llama3.2" autocomplete="off" spellcheck="false"
                  class="bg-input-bg border border-input-border px-2 py-1.5 font-mono text-mono-md text-on-surface focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary" />
              </label>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-gutter-md p-gutter-lg">
              <span id="ollama-status" class="font-body text-body-sm ${state.ollama.state === 'error' ? 'text-error' : 'text-on-surface-variant'}">${esc(
                state.ollama.message || 'Not checked'
              )}</span>
              <button type="button" data-action="settings-test-ollama"
                class="inline-flex items-center gap-gutter-xs border border-divider bg-surface-container-lowest px-gutter-sm py-1.5 font-label text-label-sm text-on-surface hover:bg-surface-container-high">
                ${ICON('refresh', 14)}<span>Test connection</span>
              </button>
            </div>
            <p class="p-gutter-lg pt-0 font-body text-body-sm text-on-surface-variant">
              Only the note text and formatting instructions are sent to this URL. No external AI service is used.
            </p>
          </div>
        </div>

        <div id="settings-updates" class="flex flex-col gap-gutter-md">
          <h3 class="font-headline text-headline-md text-on-surface">Updates</h3>
          <div class="rounded-md border border-divider bg-surface-container-low p-gutter-lg flex flex-col gap-gutter-md">
            <div class="flex flex-wrap items-center justify-between gap-gutter-md">
              <div class="flex flex-col gap-0.5">
                <span class="font-title text-title-sm text-on-surface">Current version</span>
                <span class="font-mono text-mono-sm text-on-surface-variant">
                  v${esc(info.version || '1.0.0')} · ${
                    update.portable
                      ? 'Portable build'
                      : update.packaged
                        ? 'Installed build'
                        : 'Development / browser preview'
                  }
                </span>
              </div>
              <div class="flex flex-wrap items-center gap-gutter-xs">
                <button type="button" data-action="settings-check-updates" ${update.state === 'checking' || update.portable ? 'disabled' : ''}
                  class="inline-flex items-center gap-gutter-xs bg-surface-container text-on-surface border border-divider px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-surface-container-high disabled:opacity-50 disabled:cursor-not-allowed">
                  ${ICON('refresh', 14)}<span data-update-check-label>${updateCheckLabel()}</span>
                </button>
                <button type="button" data-action="settings-download-update"
                  class="inline-flex items-center gap-gutter-xs bg-primary text-on-primary px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-on-primary-container ${
                    update.state === 'available' ? '' : 'hidden'
                  }">
                  ${ICON('download', 14)}<span>Download update</span>
                </button>
                <button type="button" data-action="settings-install-update"
                  class="inline-flex items-center gap-gutter-xs bg-primary text-on-primary px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-on-primary-container ${
                    update.state === 'downloaded' ? '' : 'hidden'
                  }">
                  ${ICON('restart_alt', 14)}<span>Restart &amp; install</span>
                </button>
              </div>
            </div>
            <div class="flex flex-col gap-gutter-xs">
              <span id="update-status-text" class="font-body text-body-sm ${
                update.state === 'error' ? 'text-error' : 'text-on-surface-variant'
              }">${esc(updateMessage)}</span>
              <div id="update-progress-wrap" class="${
                update.state === 'downloading' ? '' : 'hidden'
              } h-1.5 rounded-none bg-surface-container-high overflow-hidden">
                <div id="update-progress-bar" class="h-full bg-primary transition-all duration-300" style="width:${Number(
                  update.percent || 0
                )}%"></div>
              </div>
            </div>
            <p class="font-body text-body-sm text-on-surface-variant border-t border-divider pt-gutter-md">
              Auto-update uses the feed configured for this build (<span class="font-mono text-mono-sm">build.publish</span>
              in package.json, or <span class="font-mono text-mono-sm">DEV_PAD_UPDATE_URL</span>). Installer builds update in
              place; portable builds do not auto-update.
            </p>
          </div>
        </div>

        <div id="settings-about" class="flex flex-col gap-gutter-md">
          <h3 class="font-headline text-headline-md text-on-surface">About</h3>
          <div class="rounded-md border border-divider bg-surface-container-low p-gutter-lg flex flex-col gap-gutter-md">
            <div class="flex items-center gap-gutter-md">
              <div class="w-10 h-10 rounded-lg bg-primary text-on-primary flex items-center justify-center">
                ${ICON('terminal', 22)}
              </div>
              <div class="flex flex-col">
                <span class="font-headline text-title-md text-on-surface">DevPad++</span>
                <span class="font-mono text-mono-sm text-on-surface-variant">Version ${esc(info.version || '1.0.0')} · Electron ${esc(
                  info.electron || '—'
                )} · Chromium ${esc(info.chrome || '—')}</span>
              </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm font-body text-body-sm text-on-surface-variant">
              <span>Ctrl+K — search notes</span>
              <span>Ctrl+N — new smart note</span>
              <span>Ctrl+E — raw notepad</span>
              <span>Ctrl+, — settings</span>
              <span>Ctrl+Shift+E — export .env</span>
              <span>Ctrl+W — close window</span>
            </div>
            <div class="border border-warning/30 bg-warning-container/20 p-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
              <div class="flex items-start gap-gutter-sm min-w-0">
                <span class="inline-flex items-center justify-center w-9 h-9 bg-warning text-on-warning shrink-0" aria-hidden="true">
                  ${ICON('local_cafe', 19)}
                </span>
                <div class="flex flex-col gap-0.5 min-w-0">
                  <span class="font-title text-title-sm text-on-surface">Support DevPad++</span>
                  <span class="font-body text-body-sm text-on-surface-variant">If this saves you time, you can buy me a coffee.</span>
                  <span class="font-mono text-mono-sm text-on-surface-variant">buymeacoffee.com/omrajdev</span>
                </div>
              </div>
              <a href="https://buymeacoffee.com/omrajdev" data-action="open-link" data-url="https://buymeacoffee.com/omrajdev"
                target="_blank" rel="noopener"
                class="inline-flex items-center gap-gutter-xs bg-warning text-on-warning px-gutter-md py-gutter-sm font-label text-label-sm hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-warning">
                ${ICON('local_cafe', 15)}<span>Buy me a coffee</span>${ICON('open_in_new', 14)}
              </a>
            </div>
            <div class="pt-gutter-md border-t border-divider flex flex-wrap items-center justify-between gap-gutter-md">
              <span class="font-body text-body-sm text-on-surface-variant">Restore the built-in example note and snippets.</span>
              <button type="button" data-action="settings-reset-example"
                class="inline-flex items-center gap-gutter-xs bg-surface-container text-error border border-divider px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-error-container hover:text-on-error-container">
                ${ICON('refresh', 14)}<span>Reset example data</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>`;
  }

  function envForProject(project) {
    if (!project) return null;
    let env = state.envByProject.get(project.id);
    if (!env) {
      env = {
        projectId: project.id,
        path: project.envPath || '',
        lines: [],
        eol: '\n',
        trailingNewline: false,
        loaded: false,
        loading: false,
        error: '',
        dirty: false,
        selected: new Set(),
        loadedAt: 0,
      };
      state.envByProject.set(project.id, env);
    }
    if (!(env.selected instanceof Set)) env.selected = new Set();
    if (project.envPath && !env.path) env.path = project.envPath;
    return env;
  }

  function envStats(env) {
    const lines = env?.lines || [];
    const entries = lines.filter((line) => line.kind === 'entry');
    return {
      entries,
      active: entries.filter((line) => !line.commented).length,
      commented: entries.filter((line) => line.commented).length,
      comments: lines.filter((line) => line.kind === 'comment').length,
      lines: lines.length,
    };
  }

  function envLineSearchText(line) {
    if (!line) return '';
    if (line.kind === 'entry') {
      return [line.key, line.value, line.trailingComment, line.commented ? 'commented' : 'active']
        .join(' ')
        .toLowerCase();
    }
    return [line.text || '', line.raw || '', line.kind].join(' ').toLowerCase();
  }

  function resetEnvForProject(projectId) {
    if (!projectId) return;
    state.envByProject.delete(projectId);
  }

  function applyParsedEnv(env, content, path) {
    const parsed = D.parseEnvText(content);
    env.lines = parsed.lines;
    env.eol = parsed.eol;
    env.trailingNewline = parsed.trailingNewline;
    env.loaded = true;
    env.loading = false;
    env.error = '';
    env.dirty = false;
    env.selected.clear();
    env.path = path || env.path;
    env.loadedAt = Date.now();
  }

  async function loadEnvForProject(project, force = false) {
    const env = envForProject(project);
    if (!env || !project?.envPath) return;
    if (!force && env.loaded && env.path === project.envPath) return;
    if (env.loading) return;
    env.loading = true;
    env.error = '';
    if (activeTab()?.type === 'env') render();
    if (!desktop?.readTextFile) {
      env.loading = false;
      env.loaded = false;
      env.error = 'Auto-loading needs the desktop app. Use “Choose .env” to open the file in this browser preview.';
      if (activeTab()?.type === 'env') render();
      return;
    }
    try {
      const result = await desktop.readTextFile(project.envPath);
      applyParsedEnv(env, result?.content || '', project.envPath);
    } catch (error) {
      env.loaded = false;
      env.loading = false;
      env.lines = [];
      env.error = error?.message || 'Could not read the environment file.';
    } finally {
      env.loading = false;
      if (activeTab()?.type === 'env') render();
    }
  }

  async function chooseEnvFile(project = activeProject(), options = {}) {
    if (!project) return;
    const currentEnv = envForProject(project);
    if (!options.skipConfirm && currentEnv?.dirty) {
      withConfirm(
        'Choose a different environment file?',
        'Unsaved changes in the env editor will be discarded when the new file is loaded.',
        () => chooseEnvFile(project, { skipConfirm: true }),
        'Choose file'
      );
      return;
    }
    if (desktop?.pickFile) {
      try {
        const result = await desktop.pickFile({
          title: 'Choose environment file',
          defaultPath: project.envPath || undefined,
          filters: [
            { name: 'Environment files', extensions: ['env', 'local', 'txt'] },
            { name: 'All files', extensions: ['*'] },
          ],
        });
        if (!result || result.canceled || !result.path) return;
        project.envPath = result.path;
        resetEnvForProject(project.id);
        const env = envForProject(project);
        env.path = result.path;
        markDirty();
        await loadEnvForProject(project, true);
        showToast(`Environment file: ${result.path}`);
      } catch {
        showToast('Could not open the environment file');
      }
      return;
    }
    state.envFileProjectId = project.id;
    $('#env-file-input')?.click();
  }

  async function loadEnvFromBrowserFile(file) {
    const found = state.envFileProjectId ? projectById(state.envFileProjectId) : null;
    const project = found?.project || activeProject();
    if (!project || !file) return;
    const env = envForProject(project);
    try {
      const content = await file.text();
      applyParsedEnv(env, content, file.name);
      markDirty();
      if (activeTab()?.type === 'env') render();
      showToast(`Loaded ${file.name}`);
    } catch {
      env.error = 'Could not read the selected file.';
      if (activeTab()?.type === 'env') render();
    } finally {
      state.envFileProjectId = null;
      const input = $('#env-file-input');
      if (input) input.value = '';
    }
  }

  function refreshEnvFile() {
    const project = activeProject();
    if (!project) return;
    const env = envForProject(project);
    const reload = () => {
      if (!project.envPath) chooseEnvFile(project, { skipConfirm: true });
      else loadEnvForProject(project, true);
    };
    if (env.dirty) {
      withConfirm(
        'Reload environment file?',
        'Unsaved changes in the env editor will be discarded and the file will be read again.',
        reload,
        'Reload'
      );
      return;
    }
    reload();
  }

  async function openEnvFileExternally() {
    const project = activeProject();
    if (!project?.envPath) {
      showToast('Choose an environment file first');
      return;
    }
    if (desktop?.openPath) {
      try {
        const error = await desktop.openPath(project.envPath);
        if (error) showToast(String(error));
      } catch {
        showToast('Could not open the environment file');
      }
      return;
    }
    showToast('Opening files needs the desktop app');
  }

  async function saveEnvFile() {
    const project = activeProject();
    const env = envForProject(project);
    if (!project || !env) return;
    if (!env.loaded) {
      showToast('Load an environment file first');
      return;
    }
    const invalid = env.lines.find(
      (line) => line.kind === 'entry' && !/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(line.key)
    );
    if (invalid) {
      showToast(`Invalid variable name: ${invalid.key || '(empty)'}`);
      const keyInput = $$('#editor-content [data-env-field="key"]').find(
        (input) => input.dataset.envLineId === invalid.id
      );
      if (keyInput) {
        keyInput.classList.add('text-error');
        keyInput.focus();
        keyInput.select();
      }
      return;
    }
    const content = D.serializeEnvText(env);
    if (desktop?.writeTextFile && project.envPath) {
      try {
        await desktop.writeTextFile(project.envPath, content);
        env.dirty = false;
        render();
        showToast(`Saved ${project.envPath}`);
      } catch {
        showToast('Could not write the environment file');
      }
      return;
    }
    downloadText(content, '.env');
    env.dirty = false;
    updateEnvDirtyUi(env);
    showToast('Downloaded .env');
  }

  function envLineById(env, lineId) {
    return (env?.lines || []).find((line) => line.id === lineId) || null;
  }

  function toggleEnvComment(lineId) {
    const env = envForProject(activeProject());
    const line = envLineById(env, lineId);
    if (!line || line.kind !== 'entry') return;
    line.commented = !line.commented;
    env.dirty = true;
    markDirty();
    render();
    showToast(line.commented ? `Commented out ${line.key}` : `Enabled ${line.key}`);
  }

  function deleteEnvLine(lineId) {
    const env = envForProject(activeProject());
    const index = (env?.lines || []).findIndex((line) => line.id === lineId);
    if (!env || index === -1) return;
    const [line] = env.lines.splice(index, 1);
    env.selected.delete(lineId);
    env.dirty = true;
    markDirty();
    render();
    showToast(line.kind === 'entry' ? `Removed ${line.key}` : 'Removed line');
  }

  function addEnvEntry() {
    const env = envForProject(activeProject());
    if (!env) return;
    const keyInput = $('#env-new-key');
    const valueInput = $('#env-new-value');
    const key = (keyInput?.value || '').trim();
    const value = valueInput?.value || '';
    if (!key) {
      showToast('Enter a variable name');
      keyInput?.focus();
      return;
    }
    if (!/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(key)) {
      showToast('Variable names must start with a letter or underscore');
      keyInput?.focus();
      return;
    }
    env.lines.push({
      id: D.uid('env'),
      kind: 'entry',
      indent: '',
      exportPrefix: '',
      key,
      value,
      quote: '',
      commented: false,
      commentPrefix: '',
      raw: `${key}=${value}`,
    });
    env.dirty = true;
    markDirty();
    state.pendingFocus = '#env-new-key';
    render();
    showToast(`Added ${key}`);
  }

  function copyEnvSelection() {
    const env = envForProject(activeProject());
    if (!env) return;
    const selected = env.lines.filter((line) => line.kind === 'entry' && env.selected.has(line.id));
    if (!selected.length) {
      showToast('Select at least one variable');
      return;
    }
    const content = D.serializeEnvText({ lines: selected, eol: env.eol, trailingNewline: true });
    copyText(content, `${selected.length} environment variable${selected.length === 1 ? '' : 's'}`);
  }

  function copyEnvEntry(lineId) {
    const env = envForProject(activeProject());
    const line = envLineById(env, lineId);
    if (!line || line.kind !== 'entry') return;
    const content = D.serializeEnvText({ lines: [line], eol: '\n', trailingNewline: false });
    copyText(content, line.key);
  }

  function updateEnvSelectionUi(env) {
    const count = env?.selected?.size || 0;
    const label = $('#env-selection-count');
    if (label) label.textContent = `${count} selected`;
    $$('#editor-content [data-env-select]').forEach((input) => {
      input.checked = Boolean(env?.selected?.has(input.dataset.envLineId));
    });
  }

  function envStatusLabel(env, project) {
    if (env.loading) return 'Loading…';
    if (env.error) return 'Not loaded';
    if (!env.loaded) return project?.envPath ? 'Not loaded' : 'No file';
    return env.dirty ? 'Unsaved changes' : 'In sync';
  }

  function updateEnvDirtyUi(env) {
    const badge = $('#env-dirty-indicator');
    if (!badge || !env?.loaded) return;
    badge.textContent = env.dirty ? 'Unsaved changes' : 'In sync';
    badge.classList.toggle('text-warning', Boolean(env?.dirty));
    badge.classList.toggle('text-on-surface-variant', !env?.dirty);
  }

  function applyEnvFilter() {
    const query = state.ui.envSearch.trim().toLowerCase();
    let visible = 0;
    $$('#editor-content .env-line').forEach((line) => {
      const haystack = line.dataset.envSearch || line.textContent.toLowerCase();
      const show = !query || haystack.includes(query);
      line.classList.toggle('row-hidden', !show);
      if (show) visible += 1;
    });
    const empty = $('#env-no-results');
    if (empty) {
      empty.textContent = query ? `No lines match “${state.ui.envSearch}”.` : '';
      empty.classList.toggle('hidden', !query || visible > 0);
    }
  }

  function renderEnvLine(line, index, env) {
    const lineNo = `<span class="w-10 shrink-0 pr-2 text-right font-mono text-mono-sm text-on-surface-variant/70 tabular-nums select-none">${
      index + 1
    }</span>`;
    const actions = (lineId, entry) => `
      <div class="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
        ${
          entry
            ? `<button type="button" data-action="env-toggle-comment" data-env-line-id="${esc(
                lineId
              )}" title="${line.commented ? 'Uncomment variable' : 'Comment out variable'}" aria-label="${
                line.commented ? 'Uncomment variable' : 'Comment out variable'
              }" class="inline-flex items-center justify-center w-6 h-6 text-on-surface-variant hover:bg-surface-container-highest hover:text-on-surface">${ICON(
                line.commented ? 'unfold_more' : 'format_quote',
                14
              )}</button>
             <button type="button" data-action="env-copy-entry" data-env-line-id="${esc(
               lineId
             )}" title="Copy KEY=VALUE" aria-label="Copy variable" class="inline-flex items-center justify-center w-6 h-6 text-on-surface-variant hover:bg-surface-container-highest hover:text-on-surface">${ICON(
               'content_copy',
               14
             )}</button>`
            : ''
        }
        <button type="button" data-action="env-delete-line" data-env-line-id="${esc(
          lineId
        )}" title="Remove line" aria-label="Remove line" class="inline-flex items-center justify-center w-6 h-6 text-on-surface-variant hover:bg-error-container hover:text-on-error-container">${ICON(
          'delete',
          14
        )}</button>
      </div>`;

    if (line.kind === 'entry') {
      return `<div class="env-line group flex items-center gap-gutter-xs border-b border-divider/60 px-gutter-sm ${
        line.commented ? 'bg-surface-container/60 is-commented' : 'hover:bg-surface-container/40'
      } transition-colors duration-state-change" data-env-line="${esc(line.id)}" data-env-search="${esc(
        envLineSearchText(line)
      )}">
        ${lineNo}
        <input type="checkbox" data-action="env-select" data-env-line-id="${esc(line.id)}" ${
          env.selected.has(line.id) ? 'checked' : ''
        } aria-label="Select ${esc(line.key)}" class="w-3.5 h-3.5 shrink-0 accent-primary" />
        <span class="w-3 shrink-0 font-mono text-mono-sm ${
          line.commented ? 'text-warning' : 'text-transparent'
        }">#</span>
        <input type="text" data-env-line-id="${esc(line.id)}" data-env-field="key" value="${esc(
          line.key
        )}" spellcheck="false" aria-label="Variable name" class="w-44 shrink-0 bg-transparent border border-transparent hover:border-divider focus:border-primary focus:bg-surface-container-lowest px-1.5 py-1 font-mono text-mono-md ${
          line.commented ? 'italic text-on-surface-variant' : 'text-on-surface'
        } focus:outline-none" />
        <span class="shrink-0 font-mono text-mono-md text-on-surface-variant">=</span>
        <input type="text" data-env-line-id="${esc(line.id)}" data-env-field="value" value="${esc(
          line.value
        )}" spellcheck="false" aria-label="Value for ${esc(line.key)}" class="min-w-0 flex-1 bg-transparent border border-transparent hover:border-divider focus:border-primary focus:bg-surface-container-lowest px-1.5 py-1 font-mono text-mono-md ${
          line.commented ? 'italic text-on-surface-variant' : 'text-on-surface'
        } focus:outline-none" />
        ${
          line.trailingComment
            ? `<span class="shrink-0 max-w-[160px] truncate font-mono text-mono-sm text-on-surface-variant italic" title="${esc(
                line.trailingComment.trim()
              )}">${esc(line.trailingComment.trim())}</span>`
            : ''
        }
        ${
          line.commented
            ? '<span class="shrink-0 rounded-full border border-warning/40 bg-warning-container px-1.5 py-0.5 font-label text-label-sm text-on-warning-container">Commented</span>'
            : ''
        }
        ${actions(line.id, true)}
      </div>`;
    }

    const content =
      line.kind === 'comment'
        ? `<span class="font-mono text-mono-md text-on-surface-variant italic">#</span>
           <span class="min-w-0 flex-1 truncate font-body text-body-sm text-on-surface-variant italic" title="${esc(
             line.raw
           )}">${esc(line.text)}</span>`
        : line.kind === 'blank'
          ? '<span class="min-w-0 flex-1 font-mono text-mono-sm text-on-surface-variant/50 italic">(blank line)</span>'
          : `<span class="min-w-0 flex-1 truncate font-mono text-mono-sm text-warning" title="${esc(
              line.raw
            )}">${esc(line.raw)}</span>`;
    return `<div class="env-line group flex items-center gap-gutter-xs border-b border-divider/40 px-gutter-sm py-1.5 ${
      line.kind === 'comment' ? 'bg-surface-container/40' : ''
    }" data-env-line="${esc(line.id)}" data-env-search="${esc(envLineSearchText(line))}">
      ${lineNo}
      <span class="w-3.5 shrink-0"></span>
      ${content}
      ${actions(line.id, false)}
    </div>`;
  }

  function renderEnvView() {
    const project = activeProject();
    if (!project) {
      return `<div class="p-gutter-xl font-body text-body-md text-on-surface-variant">No project selected.</div>`;
    }
    const env = envForProject(project);
    if (!env.loaded && !env.loading && !env.error && project.envPath) {
      setTimeout(() => loadEnvForProject(project), 0);
    }

    const stats = envStats(env);
    const projectWorkspace = activeWorkspace();
    const pathLabel = env.path || project.envPath || 'No .env file configured';
    const pathTitle = pathLabel;
    const envStatus = envStatusLabel(env, project);

    const header = `<section id="env-file" class="border-b border-divider bg-gradient-to-r from-primary-container/60 via-surface-container-low to-surface-container-lowest">
      <div class="flex flex-wrap items-start justify-between gap-gutter-md px-gutter-xl py-gutter-lg">
        <div class="flex items-start gap-gutter-md min-w-0">
          <span class="material-symbols-outlined inline-flex items-center justify-center w-11 h-11 shrink-0 bg-primary text-on-primary text-[22px]" aria-hidden="true">key</span>
          <div class="min-w-0 flex flex-col gap-0.5">
            <div class="flex flex-wrap items-center gap-gutter-sm">
              <h1 class="font-headline text-headline-md text-on-surface">Environment</h1>
              <span class="rounded-full border border-divider bg-surface-container px-2 py-0.5 font-mono text-mono-sm text-on-surface-variant">.env</span>
              <span id="env-dirty-indicator" class="font-label text-label-sm ${
                envStatus === 'Unsaved changes' || envStatus === 'Not loaded' ? 'text-warning' : 'text-on-surface-variant'
              }">${esc(envStatus)}</span>
            </div>
            <p class="font-body text-body-sm text-on-surface-variant">${esc(project.name)}${
              projectWorkspace ? ` · ${esc(projectWorkspace.name)}` : ''
            }</p>
            <p class="font-mono text-mono-sm text-on-surface-variant truncate max-w-[560px]" title="${esc(
              pathTitle
            )}">${esc(pathLabel)}</p>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-gutter-sm">
          <button type="button" data-action="env-choose-file" class="inline-flex items-center gap-gutter-xs border border-divider bg-surface-container-lowest px-gutter-sm py-1.5 font-label text-label-sm text-on-surface hover:bg-surface-container-high">${ICON(
            'folder_open',
            15
          )}<span>Choose .env</span></button>
          <button type="button" data-action="env-refresh" class="inline-flex items-center gap-gutter-xs border border-divider bg-surface-container-lowest px-gutter-sm py-1.5 font-label text-label-sm text-on-surface hover:bg-surface-container-high disabled:opacity-40 disabled:pointer-events-none" ${
            project.envPath || env.loaded ? '' : 'disabled'
          }>${ICON('refresh', 15)}<span>Reload</span></button>
          <button type="button" data-action="env-open-file" class="inline-flex items-center gap-gutter-xs border border-divider bg-surface-container-lowest px-gutter-sm py-1.5 font-label text-label-sm text-on-surface hover:bg-surface-container-high disabled:opacity-40 disabled:pointer-events-none" ${
            project.envPath ? '' : 'disabled'
          }>${ICON('open_in_new', 15)}<span>Open file</span></button>
          <button type="button" data-action="env-save-file" class="inline-flex items-center gap-gutter-xs bg-primary text-on-primary px-gutter-md py-1.5 font-label text-label-sm hover:bg-on-primary-container disabled:opacity-40 disabled:pointer-events-none" ${
            env.loaded ? '' : 'disabled'
          }>${ICON('save', 15)}<span>Save .env</span></button>
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-gutter-sm px-gutter-xl pb-gutter-md">
        <span class="inline-flex items-center gap-1 rounded-full border border-divider bg-surface-container-lowest px-2 py-0.5 font-mono text-mono-sm text-on-surface-variant">${ICON(
          'data_object',
          12
        )}${stats.active} active</span>
        <span class="inline-flex items-center gap-1 rounded-full border border-divider bg-surface-container-lowest px-2 py-0.5 font-mono text-mono-sm text-on-surface-variant">${ICON(
          'format_quote',
          12
        )}${stats.commented} commented</span>
        <span class="inline-flex items-center gap-1 rounded-full border border-divider bg-surface-container-lowest px-2 py-0.5 font-mono text-mono-sm text-on-surface-variant">${ICON(
          'notes',
          12
        )}${stats.comments} comment${stats.comments === 1 ? '' : 's'}</span>
        <span class="inline-flex items-center gap-1 rounded-full border border-divider bg-surface-container-lowest px-2 py-0.5 font-mono text-mono-sm text-on-surface-variant">${stats.lines} line${
          stats.lines === 1 ? '' : 's'
        }</span>
      </div>
    </section>`;

    const toolbar = `<div class="flex flex-wrap items-center gap-gutter-sm px-gutter-xl py-gutter-md border-b border-divider bg-surface-container-lowest">
      <div class="relative flex-1 min-w-[200px]">
        <label for="env-search" class="sr-only">Filter environment variables</label>
        <span class="material-symbols-outlined absolute left-2 top-1.5 text-[16px] text-on-surface-variant" aria-hidden="true">search</span>
        <input id="env-search" type="search" value="${esc(
          state.ui.envSearch
        )}" placeholder="Filter keys, values, or comments..." autocomplete="off" spellcheck="false" class="w-full pl-8 pr-2 py-1.5 bg-input-bg border border-input-border font-body text-body-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary" />
      </div>
      <div class="flex items-center gap-gutter-sm">
        <span id="env-selection-count" class="font-mono text-mono-sm text-on-surface-variant">${env.selected.size} selected</span>
        <button type="button" data-action="env-select-all" class="border border-divider bg-surface-container px-gutter-sm py-1.5 font-label text-label-sm text-on-surface hover:bg-surface-container-high">Select all</button>
        <button type="button" data-action="env-clear-selection" class="border border-divider bg-surface-container px-gutter-sm py-1.5 font-label text-label-sm text-on-surface hover:bg-surface-container-high">Clear</button>
        <button type="button" data-action="env-copy-selected" class="inline-flex items-center gap-1 border border-divider bg-surface-container px-gutter-sm py-1.5 font-label text-label-sm text-on-surface hover:bg-surface-container-high">${ICON(
          'content_copy',
          14
        )}<span>Copy selected</span></button>
        <button type="button" data-action="env-copy-all" class="inline-flex items-center gap-1 border border-divider bg-surface-container px-gutter-sm py-1.5 font-label text-label-sm text-on-surface hover:bg-surface-container-high">${ICON(
          'file_copy',
          14
        )}<span>Copy all</span></button>
      </div>
    </div>`;

    let body = '';
    if (env.loading || (!env.loaded && !env.error && project.envPath)) {
      body = `<div class="flex items-center gap-gutter-md px-gutter-xl py-10 font-body text-body-sm text-on-surface-variant">${ICON(
        'progress_activity',
        18,
        'animate-spin'
      )}<span>Reading ${esc(pathLabel)}…</span></div>`;
    } else if (env.error) {
      body = `<div class="m-gutter-xl border border-error/50 bg-surface-container-lowest px-gutter-lg py-gutter-md flex flex-wrap items-start justify-between gap-gutter-md">
        <div class="flex items-start gap-gutter-sm min-w-0">
          ${ICON('error', 18, 'text-error shrink-0')}
          <div class="flex flex-col gap-0.5 min-w-0">
            <span class="font-title text-title-sm text-error">Could not load the environment file</span>
            <span class="font-body text-body-sm text-on-surface-variant break-all">${esc(env.error)}</span>
          </div>
        </div>
        <div class="flex items-center gap-gutter-sm">
          <button type="button" data-action="env-refresh" class="border border-divider bg-surface-container px-gutter-sm py-1 font-label text-label-sm text-on-surface hover:bg-surface-container-high">Retry</button>
          <button type="button" data-action="env-choose-file" class="bg-primary text-on-primary px-gutter-sm py-1 font-label text-label-sm hover:bg-on-primary-container">Choose file</button>
        </div>
      </div>`;
    } else if (!project.envPath && !env.loaded) {
      body = `<div class="m-gutter-xl border border-dashed border-divider bg-surface-container-lowest px-gutter-xl py-10 flex flex-col items-center text-center gap-gutter-md">
        <span class="material-symbols-outlined inline-flex items-center justify-center w-14 h-14 bg-surface-container-high text-on-surface-variant text-[28px]" aria-hidden="true">key_off</span>
        <div class="flex flex-col gap-1 max-w-md">
          <h2 class="font-headline text-title-md text-on-surface">Point this project at a .env file</h2>
          <p class="font-body text-body-sm text-on-surface-variant">Choose a file to read, edit, comment, and copy environment variables without leaving DevPad. The path is saved with the project.</p>
        </div>
        <div class="flex flex-wrap items-center justify-center gap-gutter-sm">
          <button type="button" data-action="env-choose-file" class="inline-flex items-center gap-gutter-xs bg-primary text-on-primary px-gutter-md py-1.5 font-label text-label-sm hover:bg-on-primary-container">${ICON(
            'folder_open',
            15
          )}<span>Choose .env</span></button>
          <button type="button" data-action="env-project-settings" class="inline-flex items-center gap-gutter-xs border border-divider bg-surface-container px-gutter-md py-1.5 font-label text-label-sm text-on-surface hover:bg-surface-container-high">${ICON(
            'tune',
            15
          )}<span>Project settings</span></button>
        </div>
      </div>`;
    } else {
      const rows = env.lines.map((line, index) => renderEnvLine(line, index, env)).join('');
      body = `<div id="env-add" class="flex flex-wrap items-center gap-gutter-sm px-gutter-xl py-gutter-md border-b border-divider bg-surface-container/40">
        <span class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">Add variable</span>
        <input id="env-new-key" type="text" placeholder="NEW_KEY" aria-label="New variable name" autocomplete="off" spellcheck="false" class="w-44 bg-input-bg border border-input-border px-2 py-1 font-mono text-mono-md text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary" />
        <span class="font-mono text-mono-md text-on-surface-variant">=</span>
        <input id="env-new-value" type="text" placeholder="value" aria-label="New variable value" autocomplete="off" spellcheck="false" class="min-w-[160px] flex-1 bg-input-bg border border-input-border px-2 py-1 font-mono text-mono-md text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary" />
        <button type="button" data-action="env-add-entry" class="inline-flex items-center gap-gutter-xs bg-primary text-on-primary px-gutter-md py-1.5 font-label text-label-sm hover:bg-on-primary-container">${ICON(
          'add',
          15
        )}<span>Add variable</span></button>
      </div>
      <div class="flex items-center gap-gutter-sm px-gutter-xl py-1.5 bg-surface-container border-b border-divider font-label text-label-sm text-on-surface-variant uppercase tracking-wider">
        <span class="w-10 text-right pr-2">Line</span>
        <span class="w-3.5"></span>
        <span class="w-3"></span>
        <span class="w-44">Key</span>
        <span class="w-3"></span>
        <span class="flex-1">Value</span>
        <span class="w-20 text-right">Actions</span>
      </div>
      <div id="env-rows">${rows || '<div class="px-gutter-xl py-10 text-center font-body text-body-sm text-on-surface-variant">This file is empty. Add a variable above.</div>'}</div>
      <div id="env-no-results" class="hidden px-gutter-xl py-10 text-center font-body text-body-sm text-on-surface-variant">No lines match “${esc(
        state.ui.envSearch
      )}”.</div>`;
    }

    return `<div class="min-h-full">${header}${project.envPath || env.loaded ? toolbar : ''}${body}</div>`;
  }

  function openEnvForProject(projectId) {
    const found = projectById(projectId);
    if (!found) return;
    if (
      found.project.id !== state.workspace.activeProjectId ||
      found.workspace.id !== state.workspace.activeWorkspaceId
    ) {
      setActiveProject(found.project, found.workspace);
    }
    let tab = state.workspace.tabs.find((entry) => entry.type === 'env');
    if (!tab) {
      tab = { id: `env-${found.project.id}`, title: '.env', icon: 'key', type: 'env', custom: true };
      state.workspace.tabs.push(tab);
    }
    state.workspace.activeTabId = tab.id;
    resetViewState();
    markDirty();
    render({ resetScroll: true });
  }

  function renderEditor(tab, options = {}) {
    const scroll = $('#editor-scroll');
    if (scroll) state.scrollTop = options.resetScroll ? 0 : scroll.scrollTop;

    let html = '';
    let lineCount = 1;
    let tokenCount = 0;

    if (tab.type === 'smart' && state.workspace.view === 'raw') {
      const view = renderRawView(tab);
      html = view.html;
      lineCount = view.lineCount;
    } else if (tab.type === 'smart') {
      const view = renderSmartView(tab);
      html = view.html;
      lineCount = view.lineCount;
      tokenCount = view.tokenCount;
    } else if (tab.type === 'doc') {
      html = renderDocView(tab);
      lineCount = Math.max(1, (tab.rows || []).length + 2);
    } else if (tab.type === 'env') {
      html = renderEnvView(tab);
      const env = envForProject(activeProject());
      lineCount = (env?.lines || []).length;
    } else if (tab.type === 'settings') {
      html = renderSettingsView(tab);
      lineCount = 1;
    } else {
      html = renderLibraryView(tab);
      lineCount = Math.max(1, (tab.cards || []).length);
    }

    $('#editor-content').innerHTML = html;
    if (scroll) scroll.scrollTop = state.scrollTop;

    renderStatus(tab, lineCount, tokenCount);
    bindDragAndDrop();
    bindRawResizers();
    applyVisibility();
    applyEnvFilter();

    if (state.pendingFocus) {
      const target = $(state.pendingFocus);
      state.pendingFocus = null;
      if (target) target.focus();
    }
  }

  function renderStatus(tab, lineCount, tokenCount) {
    const theme = currentTheme();
    const themeName = $('#status-theme-name');
    if (themeName) themeName.textContent = theme?.name || 'Theme';
    const themeButton = $('#status-theme');
    if (themeButton) themeButton.title = `Theme: ${theme?.name || 'Theme'} — click to change`;
    const syntaxTheme = currentSyntaxTheme();
    const syntaxThemeName = $('#status-syntax-theme-name');
    if (syntaxThemeName) syntaxThemeName.textContent = syntaxTheme?.name || 'Syntax';
    const syntaxButton = $('#status-syntax-theme');
    if (syntaxButton) {
      syntaxButton.title = `Editor theme: ${syntaxTheme?.name || 'Syntax'} — click to change`;
    }
    const mode = $('#status-mode');
    if (mode) {
      const modeText =
        tab.type === 'smart'
          ? state.workspace.view === 'raw'
            ? state.ui.rawMarkdownPreview
              ? 'Markdown preview'
              : 'Raw notepad'
            : 'Markdown + Secrets'
          : tab.type === 'library'
            ? 'Multi-language snippets'
            : tab.type === 'env'
              ? 'Environment file'
              : tab.type === 'settings'
                ? 'Local configuration'
                : '';
      mode.textContent = modeText;
      mode.classList.toggle('hidden', !modeText);
    }
    const left = $('#status-left');
    if (tab.type === 'smart' && state.workspace.view === 'raw') {
      const draft = state.formatDraft?.tabId === tab.id ? state.formatDraft : null;
      const raw = draft ? draft.text : tab.rawText || '';
      left.innerHTML = state.ui.rawMarkdownPreview
        ? `<span>${lineCount} line${lineCount === 1 ? '' : 's'}</span><span>${raw.length} characters</span><span>Markdown preview</span>`
        : `<span>Ln ${lineCount}, Col 1</span><span>${raw.length} characters</span>`;
      return;
    }
    if (tab.type === 'smart') {
      left.innerHTML = `<span>Ln ${lineCount}, Col 1</span><span>${tokenCount} smart tokens detected</span>`;
      return;
    }
    if (tab.type === 'doc') {
      left.innerHTML = `<span>Ln ${lineCount}, Col 1</span><span>Plain text</span>`;
      return;
    }
    if (tab.type === 'env') {
      const stats = envStats(envForProject(activeProject()));
      left.innerHTML = `<span>${lineCount} line${lineCount === 1 ? '' : 's'}</span><span>${
        stats.active
      } active</span><span>${stats.commented} commented</span>`;
      return;
    }
    if (tab.type === 'settings') {
      left.innerHTML = `<span>Settings</span><span>Stored locally</span>`;
      return;
    }
    left.innerHTML = `<span>${(tab.cards || []).length} snippets</span><span>${new Set(
      (tab.cards || []).map((card) => card.lang)
    ).size} languages</span>`;
  }

  function renderFloatingCopyRow(label, value, options = {}) {
    const text = String(value ?? '');
    if (!text) return '';
    const { mono = true, display = text, icon = 'content_copy' } = options;
    return `<div class="flex items-center justify-between gap-gutter-sm px-gutter-sm py-1.5 border-b border-divider/60 hover:bg-row-hover-bg min-w-0">
      <div class="flex flex-col min-w-0 flex-1">
        <span class="font-label text-label-sm text-on-surface-variant truncate">${esc(label)}</span>
        <span class="${mono ? 'font-mono text-mono-sm' : 'font-body text-body-sm'} text-on-surface truncate" title="${esc(
      display
    )}">${esc(display)}</span>
      </div>
      <button type="button" data-action="copy" data-copy="${esc(text)}" data-label="${esc(label)}"
        aria-label="Copy ${esc(label)}" title="Copy ${esc(label)}"
        class="copy-btn inline-flex items-center justify-center w-7 h-7 rounded bg-copy-bg text-copy-text border border-copy-border hover:bg-copy-hover-bg hover:text-copy-hover-text shrink-0">
        ${ICON(icon, 13)}
      </button>
    </div>`;
  }

  function floatingItems(tab, section) {
    const items = [];
    if (!section) return items;
    const add = (label, value, options) => {
      if (String(value ?? '').trim()) items.push({ label, value: String(value), ...(options || {}) });
    };
    if (section.kind === 'api') {
      const requests = section.requests || (section.api ? [section.api] : []);
      for (const req of requests) {
        const name = apiRequestLabel(req);
        add(`${req.method || 'GET'} · ${name}`, req.url);
        const curl = buildCurl(req);
        if (curl) add(`cURL · ${name}`, curl, { display: 'Copy cURL command', icon: 'code' });
      }
    } else if (section.kind === 'release') {
      for (const row of section.rows || []) {
        const title = `${row.service || 'Service'} · ${row.version || ''}`;
        add(`${title} · version`, row.version);
        add(`${title} · image`, row.image);
        add(`${title} · docker pull`, `docker pull ${row.image}`);
        add(`${title} · url`, row.url);
        add(`${title} · commit`, row.commit);
      }
    } else if (isMarkdownSection(section)) {
      add('Markdown', sectionMarkdownText(section), { mono: false, display: 'Copy full Markdown' });
    } else {
      for (const row of section.rows || []) {
        switch (row.type) {
          case 'credential':
            add(row.email || 'Email', row.email, { display: row.email || '', icon: 'person' });
            add(`${row.email || 'Account'} · password`, row.password, {
              display: '••••••••  (click to copy)',
              icon: 'key',
            });
            break;
          case 'link':
            add(row.label || 'Link', row.url, { display: row.url || '' });
            break;
          case 'command':
            add(commandLabel(row) || 'Command', row.command, {
              display: String(row.command || '').replace(/\n/g, ' ↵ '),
            });
            break;
          case 'env':
          case 'ssh':
            add(row.key || 'Variable', row.value || row.command, {
              display: row.key ? `${row.key}=${row.value || ''}` : row.command,
            });
            break;
          case 'snippet':
            add(row.title || 'Snippet', row.code, { display: String(row.code || '').replace(/\n/g, ' ↵ ') });
            break;
          case 'check':
            add('Task', row.text, { mono: false, icon: 'check_circle' });
            break;
          default:
            add('Note', row.text, { mono: false });
            break;
        }
      }
    }
    return items;
  }

  function renderFloatingWindow() {
    document.body.dataset.windowMode = 'floating';
    document.body.dataset.floatingMode = state.floatingMode;
    const section = (state.workspace?.tabs || [])
      .flatMap((tab) => (tab.sections || []).map((entry) => ({ tab, entry })))
      .find(({ entry }) => entry.id === state.floatingSectionId)?.entry;

    if (state.floatingMode === 'pinned') {
      return `<button type="button" data-action="floating-restore" title="Restore ${esc(
        section?.title || 'floating panel'
      )}" aria-label="Restore floating panel" class="floating-pin-btn">
        ${ICON('picture_in_picture', 22)}
      </button>`;
    }

    const query = String(state.ui.floatingSearch || '').trim().toLowerCase();
    const items = floatingItems(activeTab(), section).filter(
      (item) => !query || `${item.label} ${item.display || item.value}`.toLowerCase().includes(query)
    );
    const pinButtons = ['left', 'right', 'top', 'bottom']
      .map(
        (edge) => `<button type="button" data-action="floating-pin-edge" data-edge="${edge}"
          title="Stick to ${edge} edge" aria-label="Stick to ${edge} edge"
          class="inline-flex items-center justify-center w-6 h-6 rounded text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface">
          ${ICON(edge === 'bottom' ? 'arrow_downward' : 'arrow_upward', 12, edge === 'left' ? '-rotate-90' : edge === 'right' ? 'rotate-90' : '')}
        </button>`
      )
      .join('');

    return `<div class="flex flex-col h-full min-h-0 bg-section-bg text-on-surface">
      <div class="floating-bar px-gutter-sm py-1 flex items-center justify-between gap-gutter-xs shrink-0">
        <span class="inline-flex items-center gap-gutter-xs min-w-0 font-title text-title-sm truncate">
          ${ICON('bolt', 14, 'text-primary')}<span class="truncate" title="${esc(section?.title || '')}">${esc(
      section?.title || 'Floating section'
    )}</span>
        </span>
        <div class="flex items-center gap-gutter-xs shrink-0">
          ${pinButtons}
          <button type="button" data-action="floating-minimize" title="Minimize & stick to screen edge" aria-label="Minimize to screen edge"
            class="inline-flex items-center justify-center w-6 h-6 rounded text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface">
            ${ICON('minimize', 13)}
          </button>
          <button type="button" data-action="floating-close" title="Close floating window" aria-label="Close floating window"
            class="inline-flex items-center justify-center w-6 h-6 rounded text-on-surface-variant hover:bg-error-container hover:text-on-error-container">
            ${ICON('close', 13)}
          </button>
        </div>
      </div>
      <div class="px-gutter-sm py-gutter-xs border-b border-divider shrink-0">
        <input type="search" data-floating-search value="${esc(state.ui.floatingSearch || '')}" placeholder="Filter copy items…"
          class="w-full px-gutter-sm py-1 rounded bg-input-bg border border-input-border font-body text-body-sm text-input-text focus:outline-none focus:border-primary" />
      </div>
      <div class="flex-1 min-h-0 overflow-y-auto">
        ${
          items.length
            ? items.map((item) => renderFloatingCopyRow(item.label, item.value, item)).join('')
            : '<p class="p-gutter-md font-body text-body-sm text-on-surface-variant">No copyable items here yet.</p>'
        }
      </div>
      <div class="px-gutter-sm py-1 border-t border-divider font-label text-label-sm text-on-surface-variant flex items-center justify-between shrink-0">
        <span>Always on top · drag header to move</span>
        <span>${items.length} item${items.length === 1 ? '' : 's'}</span>
      </div>
    </div>`;
  }

  function render(options = {}) {
    if (state.windowMode === 'floating') {
      $('#editor-content').innerHTML = renderFloatingWindow();
      return;
    }
    document.body.dataset.windowMode = state.windowMode;
    syncActiveProjectAlias();
    const tab = activeTab();
    if (!tab) return;
    closeTabMenu();
    renderTabsStrip(tab);
    if (state.windowMode !== 'tab') renderSidebar(tab);
    renderSubtoolbar(tab);
    renderEditor(tab, options);
  }

  /* ------------------------------------------------------------------ */
  /* Filtering                                                          */
  /* ------------------------------------------------------------------ */

  function applyVisibility() {
    const query = state.ui.search.trim().toLowerCase();
    const kind = state.ui.filter;
    let anyVisible = false;

    $$('#editor-content .smart-block').forEach((sectionEl) => {
      const kindOk = kind === 'all' || sectionEl.dataset.kind === kind;
      let visibleRows = 0;

      $$('.searchable-row', sectionEl).forEach((row) => {
        let visible = kindOk;
        if (visible && query) visible = row.textContent.toLowerCase().includes(query);
        if (visible && row.dataset.envScope && state.ui.envFilter !== 'all') {
          visible = row.dataset.envScope === state.ui.envFilter;
        }
        if (visible && row.dataset.kind === 'release') {
          const sectionId = row.closest('.smart-block')?.dataset.sectionId;
          const filter = state.ui.releaseFilters[sectionId] || {};
          if (filter.service && filter.service !== 'all') visible = row.dataset.service === filter.service;
          if (visible && filter.status && filter.status !== 'all') visible = row.dataset.status === filter.status;
        }
        if (visible && row.classList.contains('snippet-card')) {
          const sectionId = row.closest('.smart-block')?.dataset.sectionId;
          const activeTag = state.ui.snippetTags[sectionId] || 'all';
          if (activeTag !== 'all') visible = (row.dataset.tags || '').split('|').includes(activeTag);
        }
        row.classList.toggle('row-hidden', !visible);
        if (visible) visibleRows += 1;
      });

      const heading = sectionEl.querySelector('h1, h2');
      const headingMatch = Boolean(query) && Boolean(heading) && heading.textContent.toLowerCase().includes(query);
      const hasRows = $$('.searchable-row', sectionEl).length > 0;
      const show = kindOk && (visibleRows > 0 || headingMatch || (!query && !hasRows));
      sectionEl.classList.toggle('row-hidden', !show);
      if (show) anyVisible = true;
    });

    $$('#editor-content .doc-row').forEach((row) => {
      const visible = !query || row.textContent.toLowerCase().includes(query);
      row.classList.toggle('row-hidden', !visible);
      if (visible) anyVisible = true;
    });

    $$('#editor-content .lib-card').forEach((card) => {
      const langOk = state.ui.libLang === 'all' || card.dataset.lang === state.ui.libLang;
      const visible = langOk && (!query || card.textContent.toLowerCase().includes(query));
      card.classList.toggle('row-hidden', !visible);
      if (visible) anyVisible = true;
    });

    const noResults = $('#no-results');
    if (noResults) {
      const filtered =
        Boolean(query) ||
        kind !== 'all' ||
        state.ui.envFilter !== 'all' ||
        Object.values(state.ui.snippetTags).some((tag) => tag && tag !== 'all') ||
        Object.values(state.ui.releaseFilters || {}).some(
          (filter) => filter && ((filter.service && filter.service !== 'all') || (filter.status && filter.status !== 'all'))
        ) ||
        state.ui.libLang !== 'all';
      noResults.classList.toggle('hidden', !filtered || anyVisible);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Drag & drop section reordering                                     */
  /* ------------------------------------------------------------------ */

  function renumberVisibleLineCells() {
    let n = 1;
    $$('#editor-content .smart-block').forEach((section) => {
      $$('.line-num', section).forEach((cell) => {
        cell.textContent = String(n);
        n += 1;
      });
    });
  }

  function clearRowDropIndicators() {
    $$('#editor-content .row-item').forEach((row) => row.classList.remove('drop-before', 'drop-after'));
    $$('#editor-content .smart-block').forEach((section) => section.classList.remove('drop-target'));
  }

  function clearTabDropIndicators() {
    $$('#tab-list [data-tab-id]').forEach((tabEl) => {
      tabEl.classList.remove('tab-drag-before', 'tab-drag-after');
    });
  }

  function moveRow(rowId, targetSectionId, targetRowId, after) {
    const tab = activeTab();
    if (tab.type !== 'smart') return null;
    const sourceSection = tab.sections.find((section) => (section.rows || []).some((row) => row.id === rowId));
    if (!sourceSection) return null;
    const sourceIndex = sourceSection.rows.findIndex((row) => row.id === rowId);
    if (sourceIndex === -1) return null;

    const targetSection = tab.sections.find((section) => section.id === targetSectionId) || sourceSection;
    const [row] = sourceSection.rows.splice(sourceIndex, 1);
    if (!Array.isArray(targetSection.rows)) targetSection.rows = [];
    let insertAt = targetSection.rows.length;
    if (targetRowId) {
      const targetIndex = targetSection.rows.findIndex((entry) => entry.id === targetRowId);
      if (targetIndex !== -1) insertAt = after ? targetIndex + 1 : targetIndex;
    }
    targetSection.rows.splice(insertAt, 0, row);
    refreshSectionMeta(sourceSection);
    if (targetSection !== sourceSection) refreshSectionMeta(targetSection);
    return { row, section: targetSection };
  }

  function bindRowDragAndDrop() {
    $$('#editor-content .row-item').forEach((rowEl) => {
      const handle = $('.row-drag-handle', rowEl);
      if (!handle) return;

      handle.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        startRowPointerDrag(rowEl, event);
      });
    });
  }

  function startRowPointerDrag(rowEl, startEvent) {
    const sourceId = rowEl.dataset.rowId;
    if (!sourceId) return;

    rowEl.classList.add('row-dragging');
    document.body.classList.add('row-drag-active');
    let lastTargetRow = null;
    let lastSection = null;

    const updateTarget = (clientX, clientY) => {
      const el = document.elementFromPoint(clientX, clientY);
      lastTargetRow = el?.closest('.row-item') || null;
      lastSection = el?.closest('.smart-block') || null;
      clearRowDropIndicators();

      if (lastTargetRow && lastTargetRow !== rowEl) {
        const rect = lastTargetRow.getBoundingClientRect();
        lastTargetRow.classList.add(clientY > rect.top + rect.height / 2 ? 'drop-after' : 'drop-before');
        lastSection = lastTargetRow.closest('.smart-block');
      } else if (lastSection) {
        lastSection.classList.add('drop-target');
      }
    };

    const autoScroll = (clientY) => {
      const scroll = $('#editor-scroll');
      if (!scroll) return;
      const rect = scroll.getBoundingClientRect();
      if (clientY < rect.top + 40) scroll.scrollTop -= 14;
      else if (clientY > rect.bottom - 40) scroll.scrollTop += 14;
    };

    const onMove = (event) => {
      if (event.clientX === startEvent.clientX && event.clientY === startEvent.clientY) return;
      updateTarget(event.clientX, event.clientY);
      autoScroll(event.clientY);
    };

    const finish = (event, cancelled) => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onCancel);
      rowEl.classList.remove('row-dragging');
      document.body.classList.remove('row-drag-active');

      const targetRow = cancelled ? null : lastTargetRow;
      const sectionEl = cancelled ? null : lastSection;
      const isSelf = targetRow === rowEl;
      const isAfter = Boolean(targetRow && !isSelf && targetRow.classList.contains('drop-after'));
      const targetRowId = targetRow && !isSelf ? targetRow.dataset.rowId : null;
      const targetSectionId = isSelf ? null : sectionEl?.dataset.sectionId || null;
      clearRowDropIndicators();

      if (cancelled || (!targetRowId && !targetSectionId)) return;
      const result = moveRow(sourceId, targetSectionId, targetRowId, isAfter);
      if (!result) return;
      markDirty();
      render();
      showToast(`Moved item to ${result.section.title}`);
    };

    const onUp = (event) => finish(event, false);
    const onCancel = (event) => finish(event, true);

    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onCancel);
  }

  function bindTabDragAndDrop() {
    const list = $('#tab-list');
    if (!list) return;

    $$('[data-action="select-tab"]', list).forEach((tabEl) => {
      tabEl.addEventListener('dragstart', (event) => {
        state.draggedTabId = tabEl.dataset.tabId;
        tabEl.classList.add('tab-dragging');
        if (event.dataTransfer) {
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', tabEl.dataset.tabId);
        }
      });

      tabEl.addEventListener('dragover', (event) => {
        if (!state.draggedTabId || state.draggedTabId === tabEl.dataset.tabId) return;
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
        const rect = tabEl.getBoundingClientRect();
        const isAfter = event.clientX > rect.left + rect.width / 2;
        clearTabDropIndicators();
        tabEl.classList.add(isAfter ? 'tab-drag-after' : 'tab-drag-before');
      });

      tabEl.addEventListener('dragleave', () => tabEl.classList.remove('tab-drag-before', 'tab-drag-after'));

      tabEl.addEventListener('drop', (event) => {
        event.preventDefault();
        const sourceId = state.draggedTabId;
        const targetId = tabEl.dataset.tabId;
        const rect = tabEl.getBoundingClientRect();
        const isAfter = event.clientX > rect.left + rect.width / 2;
        clearTabDropIndicators();
        state.draggedTabId = null;
        if (!sourceId || sourceId === targetId) return;

        const tabs = state.workspace.tabs;
        const fromIndex = tabs.findIndex((entry) => entry.id === sourceId);
        if (fromIndex === -1) return;
        const [moved] = tabs.splice(fromIndex, 1);
        let insertAt = tabs.findIndex((entry) => entry.id === targetId);
        if (insertAt === -1) insertAt = tabs.length;
        if (isAfter) insertAt += 1;
        tabs.splice(insertAt, 0, moved);

        markDirty();
        render();
        showToast(`Moved tab: ${moved.title}`);
      });

      tabEl.addEventListener('dragend', () => {
        tabEl.classList.remove('tab-dragging');
        state.draggedTabId = null;
        clearTabDropIndicators();
      });
    });
  }

  function bindDragAndDrop() {
    $$('#editor-content .smart-block').forEach((section) => {
      const handle = $('.drag-handle', section);
      if (!handle) return;

      handle.addEventListener('mousedown', () => section.setAttribute('draggable', 'true'));

      section.addEventListener('dragstart', (event) => {
        state.draggedSectionId = section.dataset.sectionId;
        section.classList.add('opacity-50', 'bg-surface-container-low');
        if (event.dataTransfer) {
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', section.dataset.sectionId);
        }
      });

      section.addEventListener('dragover', (event) => {
        if (!state.draggedSectionId || state.draggedSectionId === section.dataset.sectionId) return;
        event.preventDefault();
        const rect = section.getBoundingClientRect();
        const isAfter = event.clientY > rect.top + rect.height / 2;
        section.classList.remove('border-t-2', 'border-t-primary', 'border-b-2', 'border-b-primary');
        section.classList.add(isAfter ? 'border-b-2' : 'border-t-2', isAfter ? 'border-b-primary' : 'border-t-primary');
      });

      section.addEventListener('dragleave', () => {
        section.classList.remove('border-t-2', 'border-t-primary', 'border-b-2', 'border-b-primary');
      });

      section.addEventListener('drop', (event) => {
        event.preventDefault();
        section.classList.remove('border-t-2', 'border-t-primary', 'border-b-2', 'border-b-primary');

        const sourceId = state.draggedSectionId;
        const targetId = section.dataset.sectionId;
        if (!sourceId || sourceId === targetId) return;

        const tab = activeTab();
        if (tab.type !== 'smart') return;
        const fromIndex = tab.sections.findIndex((entry) => entry.id === sourceId);
        const targetIndex = tab.sections.findIndex((entry) => entry.id === targetId);
        if (fromIndex === -1 || targetIndex === -1) return;

        const rect = section.getBoundingClientRect();
        const isAfter = event.clientY > rect.top + rect.height / 2;
        const [moved] = tab.sections.splice(fromIndex, 1);
        let insertAt = tab.sections.findIndex((entry) => entry.id === targetId);
        if (insertAt === -1) insertAt = tab.sections.length;
        if (isAfter) insertAt += 1;
        tab.sections.splice(insertAt, 0, moved);

        markDirty();
        render();
        renumberVisibleLineCells();
        showToast(`Moved section: ${moved.title}`);
      });

      section.addEventListener('dragend', () => {
        section.removeAttribute('draggable');
        section.classList.remove('opacity-50', 'bg-surface-container-low');
        $$('#editor-content .smart-block').forEach((entry) => {
          entry.classList.remove('border-t-2', 'border-t-primary', 'border-b-2', 'border-b-primary');
        });
        state.draggedSectionId = null;
      });
    });

    bindRowDragAndDrop();
  }

  /* ------------------------------------------------------------------ */
  /* Resizable raw editors                                              */
  /* ------------------------------------------------------------------ */

  // A grip at the bottom edge of each raw editor lets the user drag its height.
  function bindRawResizers() {
    $$('#editor-content [data-raw-resize]').forEach((host) => {
      const input = host.querySelector('.raw-editor-input');
      const layer = host.querySelector('.raw-editor-highlight');
      if (input && layer && input.dataset.scrollBound !== 'true') {
        input.dataset.scrollBound = 'true';
        input.addEventListener('scroll', () => {
          layer.scrollTop = input.scrollTop;
          layer.scrollLeft = input.scrollLeft;
        });
      }
      if (host.dataset.resizeBound === 'true') return;
      host.dataset.resizeBound = 'true';
      const grip = document.createElement('div');
      grip.className = 'raw-resize-handle';
      grip.setAttribute('role', 'separator');
      grip.setAttribute('aria-orientation', 'horizontal');
      grip.setAttribute('aria-label', 'Resize raw editor');
      grip.innerHTML = '<span></span>';
      host.appendChild(grip);

      grip.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        const startY = event.clientY;
        const startHeight = host.getBoundingClientRect().height;
        // The pane is flex:1 by default; pin it to an explicit height so the
        // inline height is honoured while dragging.
        host.style.flex = '0 0 auto';
        host.style.height = `${Math.round(startHeight)}px`;
        grip.setPointerCapture?.(event.pointerId);
        document.body.classList.add('row-resize-active');

        const onMove = (moveEvent) => {
          const height = Math.max(112, startHeight + (moveEvent.clientY - startY));
          host.style.height = `${Math.round(height)}px`;
        };
        const onUp = () => {
          document.removeEventListener('pointermove', onMove);
          document.removeEventListener('pointerup', onUp);
          document.body.classList.remove('row-resize-active');
          if (host.dataset.sectionId) {
            state.sectionHeights[host.dataset.sectionId] = Math.round(host.getBoundingClientRect().height);
          }
        };
        document.addEventListener('pointermove', onMove);
        document.addEventListener('pointerup', onUp);
      });

      grip.addEventListener('dblclick', () => {
        host.style.height = '';
        host.style.flex = '';
        if (host.dataset.sectionId) delete state.sectionHeights[host.dataset.sectionId];
        state.scrollTop = $('#editor-scroll')?.scrollTop ?? state.scrollTop;
        render();
      });
    });
  }

  /* ------------------------------------------------------------------ */
  /* API tester                                                         */
  /* ------------------------------------------------------------------ */

  function findSection(sectionId) {
    const tab = activeTab();
    if (tab.type !== 'smart') return null;
    return tab.sections.find((section) => section.id === sectionId) || null;
  }

  function isValidJson(text) {
    try {
      JSON.parse(String(text || ''));
      return true;
    } catch {
      return false;
    }
  }

  function buildCurl(request) {
    const api = request || {};
    const parts = [`curl -X ${api.method || 'GET'} "${api.url || ''}"`];
    for (const header of api.headers || []) {
      const key = String(header.key || '').trim();
      if (key) parts.push(`-H "${key}: ${header.value || ''}"`);
    }
    if (api.body && !['GET', 'HEAD'].includes(String(api.method || 'GET').toUpperCase())) {
      parts.push(`--data-raw '${String(api.body).replace(/'/g, `'\\''`)}'`);
    }
    return parts.join(' \\\n  ');
  }

  /** Pulls the values from the visible request panel into its request object. */
  function readApiInputs(section) {
    const sectionEl = document.getElementById(`sec-${section.id}`);
    if (!sectionEl) return activeApiRequest(section);
    const panel = $('[data-api-request-panel]', sectionEl);
    if (!panel) return activeApiRequest(section);
    const request =
      apiRequests(section).find((entry) => entry.id === panel.dataset.apiRequestPanel) || activeApiRequest(section);
    const method = $('[data-api-method]', panel);
    const url = $('[data-api-url]', panel);
    const nameInput = $('[data-api-name]', panel);
    const collectionSelect = $('[data-api-collection]', panel);
    const bodyInput = $('[data-api-body-input]', panel);
    if (method) request.method = method.value;
    if (url) request.url = url.value;
    if (nameInput) request.name = nameInput.value;
    if (collectionSelect && collectionSelect.value !== '__new__') {
      const collections = apiCollections(section);
      const match = collections.find((name) => apiCollectionKey(name) === apiCollectionKey(collectionSelect.value));
      request.collection = match || collectionSelect.value;
    }
    if (bodyInput) request.body = bodyInput.value;
    if (!Array.isArray(request.headers)) request.headers = [];
    $$('[data-api-header-index]', panel).forEach((input) => {
      const index = Number(input.dataset.apiHeaderIndex);
      const field = input.dataset.apiHeaderField;
      if (request.headers[index] && (field === 'key' || field === 'value')) {
        request.headers[index][field] = input.value;
      }
    });
    return request;
  }

  function updateApiDom(section) {
    const request = activeApiRequest(section);
    const runtime = apiRuntimeFor(request);
    const sectionEl = document.getElementById(`sec-${section.id}`);
    if (!sectionEl) return;
    const panel = $('[data-api-request-panel]', sectionEl);
    if (!panel) return;
    const status = $('[data-api-status]', panel);
    const latency = $('[data-api-latency]', panel);
    const body = $('[data-api-body]', panel);
    const chipLabel = Array.from(sectionEl.querySelectorAll('[data-action="api-select"]')).find(
      (chip) => chip.dataset.requestId === request.id
    )?.querySelector('span:last-child');
    if (chipLabel) chipLabel.textContent = apiRequestLabel(request);
    if (status) {
      status.textContent = runtime.statusText;
      status.className = `inline-flex items-center px-gutter-sm py-0.5 rounded-full ${
        runtime.tone === 'error' ? 'bg-error-container text-on-error-container' : 'bg-secondary-container text-on-secondary-container'
      } font-mono text-mono-sm`;
    }
    if (latency) latency.textContent = runtime.latency;
    if (body) body.innerHTML = runtime.bodyHtml;
  }

  function runtimeFromResult(result) {
    if (!result || result.error) {
      return {
        tone: 'error',
        statusText: 'Request failed',
        latency: result?.timeMs ? `${result.timeMs} ms` : '—',
        bodyHtml: `<span class="text-error">${esc(result?.error || 'Request failed')}</span>`,
        rawBody: result?.error || 'Request failed',
      };
    }

    const text = String(result.body || '');
    let bodyHtml;
    let rawBody = text;
    try {
      const parsed = JSON.parse(text);
      const pretty = JSON.stringify(parsed, null, 2);
      bodyHtml = highlightCode(pretty, 'json');
      rawBody = pretty;
    } catch {
      bodyHtml = `<span class="text-on-surface">${esc(text || '(empty response)')}</span>`;
    }

    const statusText = `${result.status} ${result.statusText || ''}`.trim();
    return {
      tone: result.ok ? 'ok' : 'error',
      statusText: statusText || 'Unknown status',
      latency: `${result.timeMs ?? 0} ms · ${formatBytes(result.sizeBytes)}${result.truncated ? ' (truncated)' : ''}`,
      bodyHtml,
      rawBody,
    };
  }

  async function sendApiRequest(section) {
    const request = readApiInputs(section) || activeApiRequest(section);
    const sectionEl = document.getElementById(`sec-${section.id}`);
    const panel = sectionEl ? $('[data-api-request-panel]', sectionEl) : null;
    const status = panel ? $('[data-api-status]', panel) : null;
    if (status) {
      status.textContent = 'Sending…';
      status.className = 'inline-flex items-center px-gutter-sm py-0.5 rounded-full bg-surface-container-high text-on-surface-variant font-mono text-mono-sm';
    }

    const headers = {};
    for (const header of request.headers || []) {
      const key = String(header.key || '').trim();
      if (key) headers[key] = String(header.value || '');
    }

    const method = String(request.method || 'GET').toUpperCase();
    const hasBody = Boolean(request.body) && !['GET', 'HEAD'].includes(method);
    if (hasBody && !Object.keys(headers).some((key) => key.toLowerCase() === 'content-type')) {
      headers['Content-Type'] =
        request.bodyType === 'json'
          ? 'application/json'
          : request.bodyType === 'form'
            ? 'application/x-www-form-urlencoded'
            : 'text/plain';
    }

    let result;
    if (desktop?.request) {
      result = await desktop.request({
        method,
        url: request.url,
        headers,
        body: hasBody ? request.body : undefined,
      });
    } else {
      await new Promise((resolve) => setTimeout(resolve, 350));
      result = {
        ok: true,
        status: method === 'POST' ? 201 : 200,
        statusText: method === 'POST' ? 'Created' : 'OK',
        headers: {},
        body: JSON.stringify(
          { method, status: 'ok', version: '1.2.3', ...(hasBody ? { receivedBody: request.body } : {}) },
          null,
          2
        ),
        sizeBytes: 1229,
        timeMs: 90 + Math.floor(Math.random() * 120),
      };
    }

    const runtime = runtimeFromResult(result);
    state.apiRuntime.set(request.id, runtime);
    updateApiDom(section);
    markDirty();
    showToast(`${request.method} ${request.url} → ${runtime.statusText}`);
  }

  function addApiRequest(sectionId) {
    const section = findSection(sectionId);
    if (!section) return;
    readApiInputs(section);
    const requests = apiRequests(section);
    const collections = apiCollections(section);
    const stored = state.ui.apiCollection?.[section.id] || 'all';
    const filterMatch =
      stored !== 'all' ? collections.find((name) => apiCollectionKey(name) === apiCollectionKey(stored)) : '';
    const preferred = filterMatch || activeApiRequest(section)?.collection || collections[0] || 'General';
    const target = collections.find((name) => apiCollectionKey(name) === apiCollectionKey(preferred)) || collections[0];
    const request = {
      id: D.uid('api'),
      name: '',
      collection: target,
      method: 'GET',
      url: '',
      headers: [],
      body: '',
      bodyType: 'json',
    };
    requests.push(request);
    section.activeRequestId = request.id;
    state.ui.apiCollection = { ...(state.ui.apiCollection || {}), [section.id]: filterMatch || 'all' };
    state.ui.apiCollectionForm = null;
    state.pendingFocus = '[data-api-url]';
    markDirty();
    render();
    showToast(filterMatch ? `API request added to “${target}”` : 'API request added');
  }

  function selectApiCollection(sectionId, collection) {
    const section = findSection(sectionId);
    if (!section) return;
    readApiInputs(section);
    const collections = apiCollections(section);
    const match =
      collection === 'all'
        ? 'all'
        : collections.find((name) => apiCollectionKey(name) === apiCollectionKey(collection)) || 'all';
    state.ui.apiCollection = { ...(state.ui.apiCollection || {}), [section.id]: match };
    state.ui.apiCollectionForm = null;
    if (match !== 'all') {
      const inCollection = apiRequests(section).filter(
        (entry) => apiCollectionKey(entry.collection) === apiCollectionKey(match)
      );
      if (inCollection.length && !inCollection.some((entry) => entry.id === section.activeRequestId)) {
        section.activeRequestId = inCollection[0].id;
      }
    }
    markDirty();
    render();
  }

  function openApiCollectionForm(sectionId, mode = 'new', collection = '') {
    const section = findSection(sectionId);
    if (!section) return;
    readApiInputs(section);
    const collections = apiCollections(section);
    if (mode === 'rename') {
      const current = collections.find((name) => apiCollectionKey(name) === apiCollectionKey(collection));
      if (!current) return;
      state.ui.apiCollectionForm = { sectionId, mode: 'rename', original: current, value: current };
    } else {
      state.ui.apiCollectionForm = {
        sectionId,
        mode: 'new',
        value: '',
        assignRequestId: collection === '__new__' ? activeApiRequest(section)?.id || '' : '',
      };
    }
    state.pendingFocus = `#sec-${section.id} [data-api-collection-input]`;
    render();
  }

  function saveApiCollection(sectionId) {
    const section = findSection(sectionId);
    if (!section) return;
    const form = state.ui.apiCollectionForm?.sectionId === section.id ? state.ui.apiCollectionForm : null;
    if (!form) return;
    const input = document.querySelector(`#sec-${section.id} [data-api-collection-input]`);
    const nextName = apiCollectionName(input ? input.value : form.value);
    if (!nextName) {
      showToast('Enter a collection name');
      input?.focus();
      return;
    }
    if (nextName.toLowerCase() === '__new__') {
      showToast('Choose a different collection name');
      input?.focus();
      return;
    }
    readApiInputs(section);
    const collections = apiCollections(section);

    if (form.mode === 'rename') {
      const original = apiCollectionName(form.original);
      const index = collections.findIndex((name) => apiCollectionKey(name) === apiCollectionKey(original));
      if (index === -1) {
        state.ui.apiCollectionForm = null;
        render();
        return;
      }
      const clash = collections.some(
        (name, position) => position !== index && apiCollectionKey(name) === apiCollectionKey(nextName)
      );
      if (clash) {
        showToast(`Collection “${nextName}” already exists`);
        input?.focus();
        input?.select();
        return;
      }
      collections[index] = nextName;
      section.collections = collections;
      for (const request of Array.isArray(section.requests) ? section.requests : []) {
        if (apiCollectionKey(request.collection) === apiCollectionKey(original)) request.collection = nextName;
      }
      if (apiCollectionKey(state.ui.apiCollection?.[section.id] || '') === apiCollectionKey(original)) {
        state.ui.apiCollection = { ...(state.ui.apiCollection || {}), [section.id]: nextName };
      }
      state.ui.apiCollectionForm = null;
      markDirty();
      render();
      showToast(`Renamed collection to “${nextName}”`);
      return;
    }

    let targetName = collections.find((name) => apiCollectionKey(name) === apiCollectionKey(nextName)) || '';
    const created = !targetName;
    if (!targetName) {
      targetName = nextName;
      collections.push(targetName);
      section.collections = collections;
    }
    if (form.assignRequestId) {
      const assigned = (Array.isArray(section.requests) ? section.requests : []).find(
        (request) => request.id === form.assignRequestId
      );
      if (assigned) {
        assigned.collection = targetName;
        section.activeRequestId = assigned.id;
      }
    }
    state.ui.apiCollection = { ...(state.ui.apiCollection || {}), [section.id]: targetName };
    state.ui.apiCollectionForm = null;
    markDirty();
    render();
    showToast(created ? `Created collection “${targetName}”` : `Using collection “${targetName}”`);
  }

  function removeApiCollection(sectionId, collection) {
    const section = findSection(sectionId);
    if (!section) return;
    readApiInputs(section);
    const collections = apiCollections(section);
    if (collections.length <= 1) {
      showToast('Keep at least one collection');
      return;
    }
    const index = collections.findIndex((name) => apiCollectionKey(name) === apiCollectionKey(collection));
    if (index === -1) return;
    const [removed] = collections.splice(index, 1);
    const fallback = collections[0] || 'General';
    section.collections = collections;
    const affected = (Array.isArray(section.requests) ? section.requests : []).filter(
      (request) => apiCollectionKey(request.collection) === apiCollectionKey(removed)
    );
    for (const request of affected) request.collection = fallback;
    if (apiCollectionKey(state.ui.apiCollection?.[section.id] || '') === apiCollectionKey(removed)) {
      state.ui.apiCollection = { ...(state.ui.apiCollection || {}), [section.id]: 'all' };
    }
    state.ui.apiCollectionForm = null;
    markDirty();
    render();
    showToast(
      affected.length
        ? `Removed “${removed}” · moved ${affected.length} API${affected.length === 1 ? '' : 's'} to “${fallback}”`
        : `Removed collection “${removed}”`
    );
  }

  function selectApiRequest(sectionId, requestId) {
    const section = findSection(sectionId);
    if (!section) return;
    readApiInputs(section);
    if (!apiRequests(section).some((request) => request.id === requestId)) return;
    section.activeRequestId = requestId;
    markDirty();
    render();
  }

  function removeApiRequest(sectionId, requestId) {
    const section = findSection(sectionId);
    if (!section) return;
    const requests = apiRequests(section);
    if (requests.length <= 1) {
      showToast('Keep at least one API request');
      return;
    }
    readApiInputs(section);
    const index = requests.findIndex((request) => request.id === requestId);
    if (index === -1) return;
    requests.splice(index, 1);
    state.apiRuntime.delete(requestId);
    if (section.activeRequestId === requestId) {
      section.activeRequestId = requests[Math.max(0, index - 1)].id;
    }
    markDirty();
    render();
    showToast('API request removed');
  }

  /* ------------------------------------------------------------------ */
  /* Notifications & commands                                           */
  /* ------------------------------------------------------------------ */

  function openNewNoteModal() {
    const modal = $('#smart-paste-modal');
    if (!modal) {
      createUntitledNoteTab();
      return;
    }
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    const title = $('#new-tab-title');
    title.focus();
    title.select();
  }

  function closeNewNoteModal() {
    const modal = $('#smart-paste-modal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }

  function createUntitledNoteTab() {
    if (state.formatDraft) {
      showToast('Save or Undo the formatted preview first');
      return;
    }
    addNoteTab(createUntitledNote());
  }

  function createNoteFromModal() {
    const titleInput = $('#new-tab-title');
    const rawInput = $('#smart-paste-input');
    const title = (titleInput.value || '').trim() || 'new-note.md';
    const raw = rawInput.value || '';
    const tab = {
      id: D.uid('tab'),
      title,
      icon: 'description',
      type: 'smart',
      custom: true,
      rawText: raw,
      sections: D.parseRawNote(title, raw),
    };
    addNoteTab(tab);
  }

  function addNoteTab(tab) {
    state.workspace.tabs.push(tab);
    state.workspace.activeTabId = tab.id;
    state.workspace.view = 'raw';
    rememberRawNote(tab.id);
    state.ui.filter = 'all';
    state.ui.search = '';
    $('#global-search').value = '';
    closeNewNoteModal();
    markDirty();
    render({ resetScroll: true });
    const rawEditor = $('#raw-editor-textarea');
    if (rawEditor) rawEditor.focus();
    showToast(`New note: ${tab.title}`);
  }

  function createUntitledNote() {
    const used = new Set(state.workspace.tabs.map((tab) => String(tab.title || '').toLowerCase()));
    let index = 1;
    while (used.has(`untitled-${index}.md`)) index += 1;
    return {
      id: D.uid('tab'),
      title: `untitled-${index}.md`,
      icon: 'description',
      type: 'smart',
      custom: true,
      rawText: '',
      sections: [
        {
          id: D.uid('sec'),
          kind: 'note',
          title: `untitled-${index}`,
          outlineLabel: '',
          icon: 'description',
          headingSize: 'lg',
          meta: '',
          badge: null,
          tags: [],
          color: 'neutral',
          controls: null,
          rows: [],
          requests: [],
          activeRequestId: '',
        },
      ],
    };
  }

  function createBlankNote() {
    return {
      id: D.uid('tab'),
      title: 'untitled.md',
      icon: 'description',
      type: 'smart',
      custom: true,
      rawText: '',
      sections: [
        {
          id: D.uid('sec'),
          kind: 'note',
          title: 'untitled',
          outlineLabel: 'Untitled',
          icon: 'description',
          headingSize: 'lg',
          meta: '',
          badge: null,
          tags: [],
          color: 'neutral',
          controls: null,
          rows: [],
          requests: [],
          activeRequestId: '',
        },
      ],
    };
  }

  function removeTab(tabId) {
    if (state.formatDraft?.tabId === tabId) {
      showToast('Save or Undo the formatted preview first');
      return;
    }
    const index = state.workspace.tabs.findIndex((tab) => tab.id === tabId);
    if (index === -1) return;
    const wasActive = state.workspace.activeTabId === tabId;
    state.workspace.tabs.splice(index, 1);
    if (!state.workspace.tabs.length) {
      state.workspace.tabs.push(createBlankNote());
      state.workspace.activeTabId = state.workspace.tabs[0].id;
    } else if (wasActive) {
      const next = state.workspace.tabs[Math.max(0, index - 1)];
      state.workspace.activeTabId = next.id;
    }
    state.scrollTop = 0;
    markDirty();
    render({ resetScroll: true });
  }

  function closeTab(tabId) {
    const tab = state.workspace.tabs.find((entry) => entry.id === tabId);
    if (!tab) return;
    removeTab(tabId);
    showToast(`Closed ${tab.title}`);
  }

  function closeOtherTabs(tabId) {
    const tab = state.workspace.tabs.find((entry) => entry.id === tabId);
    if (!tab) return;
    if (state.formatDraft && state.formatDraft.tabId !== tabId) {
      showToast('Save or Undo the formatted preview first');
      return;
    }
    state.workspace.tabs = [tab];
    state.workspace.activeTabId = tab.id;
    state.scrollTop = 0;
    markDirty();
    render({ resetScroll: true });
    showToast('Closed other tabs');
  }

  function closeTabsToRight(tabId) {
    const index = state.workspace.tabs.findIndex((entry) => entry.id === tabId);
    if (index === -1) return;
    const draftIndex = state.formatDraft
      ? state.workspace.tabs.findIndex((entry) => entry.id === state.formatDraft.tabId)
      : -1;
    if (draftIndex > index) {
      showToast('Save or Undo the formatted preview first');
      return;
    }
    state.workspace.tabs.splice(index + 1);
    if (!state.workspace.tabs.some((entry) => entry.id === state.workspace.activeTabId)) {
      state.workspace.activeTabId = tabId;
    }
    state.scrollTop = 0;
    markDirty();
    render({ resetScroll: true });
    showToast('Closed tabs to the right');
  }

  function duplicateTabById(tabId) {
    if (state.formatDraft) {
      showToast('Save or Undo the formatted preview first');
      return;
    }
    const index = state.workspace.tabs.findIndex((entry) => entry.id === tabId);
    if (index === -1) return;
    const source = state.workspace.tabs[index];
    if (source.type === 'settings' || source.type === 'env') return;
    const copy = D.duplicateTab(source);
    state.workspace.tabs.splice(index + 1, 0, copy);
    state.workspace.activeTabId = copy.id;
    state.scrollTop = 0;
    markDirty();
    render({ resetScroll: true });
    showToast(`Duplicated ${source.title}`);
  }

  function deleteNoteById(tabId) {
    const tab = state.workspace.tabs.find((entry) => entry.id === tabId);
    if (!tab) return;
    if (tab.type === 'env' || tab.type === 'settings') {
      removeTab(tabId);
      showToast(`Closed ${tab.title}`);
      return;
    }
    withConfirm('Delete note?', `Permanently remove “${tab.title}” from the workspace? This cannot be undone.`, () => {
      removeTab(tabId);
      showToast(`Deleted ${tab.title}`);
    });
  }

  function openWorkspaceDialog(mode = 'workspace', editingId = '') {
    const workspace = activeWorkspace();
    if (!workspace) return;
    const isProject = mode === 'project';
    let editingWorkspace = null;
    let editingProject = null;
    if (editingId) {
      if (isProject) {
        const found = projectById(editingId);
        editingProject = found?.project || null;
        editingWorkspace = found?.workspace || workspace;
      } else {
        editingWorkspace = (state.workspace.workspaces || []).find((entry) => entry.id === editingId) || null;
      }
    }
    state.workspaceDialog = {
      mode: isProject ? 'project' : 'workspace',
      editingId: editingId || '',
      workspaceId: editingWorkspace?.id || workspace.id,
    };

    const modal = $('#workspace-modal');
    const title = $('#workspace-modal-title');
    const subtitle = $('#workspace-modal-subtitle');
    const icon = $('#workspace-modal-icon');
    const saveLabel = $('#workspace-save-label');
    const envField = $('#workspace-env-field');
    const note = $('#workspace-dialog-note-text');
    const nameInput = $('#workspace-name');
    const envInput = $('#workspace-env-path');
    nameInput.placeholder = isProject ? 'Client portal' : 'My workspace';

    if (isProject) {
      icon.textContent = editingProject ? 'tune' : 'create_new_folder';
      title.textContent = editingProject ? 'Project settings' : 'New project';
      subtitle.textContent = editingProject
        ? 'Rename this project or change the environment file it reads.'
        : 'Add a project to the active workspace and point it at a .env file.';
      saveLabel.textContent = editingProject ? 'Save changes' : 'Create project';
      note.textContent = editingProject
        ? 'Environment variables are read directly from the configured file; changes are written back when you save.'
        : 'A starter note will be created for the new project.';
      envField.classList.remove('hidden');
      envField.classList.add('flex');
      nameInput.value = editingProject?.name || '';
      envInput.value = editingProject?.envPath || '';
    } else {
      icon.textContent = editingWorkspace ? 'edit' : 'workspaces';
      title.textContent = editingWorkspace ? 'Rename workspace' : 'New workspace';
      subtitle.textContent = editingWorkspace
        ? 'Change the display name of this workspace.'
        : 'Group related projects and their notes.';
      saveLabel.textContent = editingWorkspace ? 'Save changes' : 'Create workspace';
      note.textContent = editingWorkspace
        ? 'Renaming a workspace does not change its projects or notes.'
        : 'A starter project and note will be created so you can begin right away.';
      envField.classList.add('hidden');
      envField.classList.remove('flex');
      nameInput.value = editingWorkspace?.name || '';
      envInput.value = '';
    }

    modal.classList.remove('hidden');
    modal.classList.add('flex');
    setTimeout(() => {
      nameInput.focus();
      nameInput.select();
    }, 40);
  }

  function closeWorkspaceDialog() {
    const modal = $('#workspace-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    state.workspaceDialog = null;
  }

  function saveWorkspaceDialog() {
    const dialog = state.workspaceDialog;
    if (!dialog) return;
    const name = ($('#workspace-name')?.value || '').trim().slice(0, 80);
    if (!name) {
      showToast(dialog.mode === 'project' ? 'Name the project' : 'Name the workspace');
      $('#workspace-name')?.focus();
      return;
    }
    const envPath = ($('#workspace-env-path')?.value || '').trim();

    if (dialog.mode === 'workspace') {
      if (dialog.editingId) {
        const workspace = (state.workspace.workspaces || []).find((entry) => entry.id === dialog.editingId);
        if (!workspace) return;
        workspace.name = name;
        showToast('Workspace renamed');
      } else {
        const workspace = D.createStarterWorkspace(name);
        state.workspace.workspaces.push(workspace);
        setActiveProject(workspace.projects[0], workspace);
        showToast(`Workspace created: ${name}`);
      }
      closeWorkspaceDialog();
      markDirty();
      render({ resetScroll: true });
      return;
    }

    const workspace =
      (state.workspace.workspaces || []).find((entry) => entry.id === dialog.workspaceId) || activeWorkspace();
    if (!workspace) return;

    if (dialog.editingId) {
      const found = projectById(dialog.editingId);
      const project = found?.project;
      if (!project) return;
      project.name = name;
      if (envPath !== project.envPath) {
        project.envPath = envPath;
        resetEnvForProject(project.id);
      }
      closeWorkspaceDialog();
      markDirty();
      render({ resetScroll: true });
      showToast('Project settings saved');
      return;
    }

    const project = D.createStarterProject(name, envPath);
    workspace.projects.push(project);
    setActiveProject(project, workspace);
    closeWorkspaceDialog();
    markDirty();
    render({ resetScroll: true });
    showToast(`Project created: ${name}`);
  }

  async function pickWorkspaceEnvFile() {
    if (!desktop?.pickFile) {
      showToast('Use Choose .env in the environment tab to load a file here');
      return;
    }
    try {
      const result = await desktop.pickFile({
        title: 'Choose environment file',
        defaultPath: $('#workspace-env-path')?.value || undefined,
        filters: [
          { name: 'Environment files', extensions: ['env', 'local', 'txt'] },
          { name: 'All files', extensions: ['*'] },
        ],
      });
      if (result && !result.canceled && result.path) {
        $('#workspace-env-path').value = result.path;
      }
    } catch {
      showToast('Could not open the file picker');
    }
  }

  function deleteWorkspaceById(workspaceId) {
    const workspaces = state.workspace.workspaces || [];
    const workspace = workspaces.find((entry) => entry.id === workspaceId);
    if (!workspace) return;
    if (workspaces.length <= 1) {
      showToast('Keep at least one workspace');
      return;
    }
    syncActiveProjectAlias();
    withConfirm(
      `Delete “${workspace.name}”?`,
      `This removes ${workspace.projects.length} project${workspace.projects.length === 1 ? '' : 's'} and ${
        workspace.projects.length === 1 ? 'its notes' : 'their notes'
      } from DevPad. Environment files on disk are not touched.`,
      () => {
        const index = workspaces.findIndex((entry) => entry.id === workspaceId);
        if (index === -1) return;
        const wasActive = state.workspace.activeWorkspaceId === workspaceId;
        workspaces.splice(index, 1);
        workspace.projects.forEach((project) => resetEnvForProject(project.id));
        if (wasActive) {
          const next = workspaces[Math.min(index, workspaces.length - 1)];
          const project = next.projects.find((entry) => entry.id === next.activeProjectId) || next.projects[0];
          setActiveProject(project, next, { skipSync: true });
        }
        markDirty();
        render({ resetScroll: true });
        showToast(`Deleted workspace: ${workspace.name}`);
      },
      'Delete workspace'
    );
  }

  function deleteProjectById(projectId) {
    const found = projectById(projectId);
    if (!found) return;
    const { workspace, project } = found;
    if (workspace.projects.length <= 1) {
      showToast('Keep at least one project in this workspace');
      return;
    }
    syncActiveProjectAlias();
    withConfirm(
      `Delete “${project.name}”?`,
      `This removes the project and its ${projectNoteCount(project)} note${projectNoteCount(project) === 1 ? '' : 's'} from DevPad. The environment file on disk is not touched.`,
      () => {
        const index = workspace.projects.findIndex((entry) => entry.id === projectId);
        if (index === -1) return;
        const wasActive =
          state.workspace.activeProjectId === projectId && state.workspace.activeWorkspaceId === workspace.id;
        workspace.projects.splice(index, 1);
        resetEnvForProject(project.id);
        if (wasActive) {
          const next = workspace.projects[Math.min(index, workspace.projects.length - 1)];
          setActiveProject(next, workspace, { skipSync: true });
        } else if (!workspace.projects.some((entry) => entry.id === workspace.activeProjectId)) {
          workspace.activeProjectId = workspace.projects[0].id;
        }
        markDirty();
        render({ resetScroll: true });
        showToast(`Deleted project: ${project.name}`);
      },
      'Delete project'
    );
  }

  function openSettings() {
    let tab = state.workspace.tabs.find((entry) => entry.id === 'settings' || entry.type === 'settings');
    if (!tab) {
      tab = { id: 'settings', title: 'Settings', icon: 'settings', type: 'settings', custom: true };
      state.workspace.tabs.push(tab);
    }
    state.workspace.activeTabId = tab.id;
    state.scrollTop = 0;
    state.pendingFocus = null;
    markDirty();
    render({ resetScroll: true });
    if (desktop?.updateStatus) {
      desktop
        .updateStatus()
        .then((status) => {
          if (!status) return;
          state.update = { ...state.update, ...status };
          applyUpdateDom();
        })
        .catch(() => {});
    }
  }

  function openRenameModal(tabId) {
    const tab = state.workspace.tabs.find((entry) => entry.id === tabId);
    if (!tab || tab.type === 'settings' || tab.type === 'env') return;
    state.renameTabId = tabId;
    const modal = $('#rename-modal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    const input = $('#rename-input');
    input.value = tab.title;
    input.focus();
    input.select();
  }

  function closeRenameModal() {
    const modal = $('#rename-modal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    state.renameTabId = null;
  }

  function saveRename() {
    const tab = state.workspace.tabs.find((entry) => entry.id === state.renameTabId);
    const value = ($('#rename-input').value || '').trim();
    if (!tab || !value) return;
    tab.title = value;
    closeRenameModal();
    markDirty();
    render();
    showToast('Note renamed');
  }

  function downloadText(content, fileName) {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  async function exportTab(tabId) {
    const tab = state.workspace.tabs.find((entry) => entry.id === tabId) || activeTab();
    if (!tab || tab.type === 'settings' || tab.type === 'env') return;
    const content = D.serializeTab(tab);
    const fileName = D.exportFileName(tab);
    const defaultDir = state.workspace.settings.defaultSaveDir;

    if (desktop?.saveFile) {
      try {
        const result = await desktop.saveFile({
          title: 'Export note',
          fileName,
          defaultDir,
          content,
          filters: [
            { name: 'Markdown', extensions: ['md', 'txt'] },
            { name: 'All files', extensions: ['*'] },
          ],
        });
        if (result && !result.canceled) showToast(`Saved ${result.filePath}`);
      } catch {
        showToast('Could not export the note');
      }
      return;
    }
    downloadText(content, fileName);
    showToast(`Downloaded ${fileName}`);
  }

  async function chooseSaveFolder() {
    if (!desktop?.pickFolder) {
      showToast('Folder selection is available in the desktop app');
      return;
    }
    try {
      const result = await desktop.pickFolder();
      if (result && !result.canceled && result.path) {
        state.workspace.settings.defaultSaveDir = result.path;
        markDirty();
        render();
        showToast('Default save folder updated');
      }
    } catch {
      showToast('Could not open the folder picker');
    }
  }

  function clearSaveFolder() {
    state.workspace.settings.defaultSaveDir = '';
    markDirty();
    render();
    showToast('Default save folder cleared');
  }

  async function openDataFolder() {
    if (!desktop?.openPath || !state.appInfo?.userData) {
      showToast('Available in the desktop app only');
      return;
    }
    try {
      const error = await desktop.openPath(state.appInfo.userData);
      if (error) showToast(error);
    } catch {
      showToast('Could not open the data folder');
    }
  }

  function applyOllamaStatus() {
    const status = document.getElementById('ollama-status');
    if (!status) return;
    status.textContent = state.ollama.message || 'Not checked';
    status.classList.toggle('text-error', state.ollama.state === 'error');
    status.classList.toggle('text-primary', state.ollama.state === 'ok');
    status.classList.toggle('text-on-surface-variant', state.ollama.state === 'idle' || state.ollama.state === 'checking');
  }

  async function testOllamaConnection() {
    const settings = state.workspace.settings;
    if (!desktop?.ollamaStatus) {
      state.ollama = { state: 'error', message: 'Ollama connection is available in the desktop app only.' };
      applyOllamaStatus();
      return;
    }
    state.ollama = { state: 'checking', message: 'Checking Ollama…' };
    applyOllamaStatus();
    try {
      const result = await desktop.ollamaStatus({
        url: settings.ollamaUrl,
        model: settings.ollamaModel,
      });
      if (result?.ok) {
        const models = result.models || [];
        const selected = String(settings.ollamaModel || '').trim();
        const hasSelected = models.includes(selected);
        state.ollama = {
          state: 'ok',
          message: `Connected · ${models.length} model${models.length === 1 ? '' : 's'}${
            selected && !hasSelected ? ` · "${selected}" not found` : ''
          }`,
        };
      } else {
        state.ollama = { state: 'error', message: result?.error || 'Could not reach Ollama' };
      }
    } catch (error) {
      state.ollama = { state: 'error', message: error?.message || 'Could not reach Ollama' };
    }
    applyOllamaStatus();
  }

  function applyUpdateDom() {
    const status = document.getElementById('update-status-text');
    if (!status || !document.getElementById('settings-updates')) return;
    const update = state.update;
    const defaultMessage = update.portable
      ? 'The portable build does not auto-update. Install the latest installer to update.'
      : update.packaged
        ? 'Updates are checked against the feed configured for this build.'
        : 'Update checks are available in the installed desktop app.';
    status.textContent = update.message || defaultMessage;
    status.classList.toggle('text-error', update.state === 'error');
    status.classList.toggle('text-on-surface-variant', update.state !== 'error');

    const progressWrap = document.getElementById('update-progress-wrap');
    const progressBar = document.getElementById('update-progress-bar');
    if (progressWrap) progressWrap.classList.toggle('hidden', update.state !== 'downloading');
    if (progressBar) progressBar.style.width = `${Number(update.percent || 0)}%`;

    const downloadBtn = $('[data-action="settings-download-update"]');
    if (downloadBtn) downloadBtn.classList.toggle('hidden', update.state !== 'available');
    const installBtn = $('[data-action="settings-install-update"]');
    if (installBtn) installBtn.classList.toggle('hidden', update.state !== 'downloaded');
    const checkBtn = $('[data-action="settings-check-updates"]');
    if (checkBtn) {
      checkBtn.disabled = update.state === 'checking' || update.portable;
      const label = $('[data-update-check-label]', checkBtn);
      if (label) label.textContent = updateCheckLabel();
    }
  }

  async function checkForUpdates() {
    if (!desktop?.checkForUpdates) {
      state.update = {
        ...state.update,
        state: 'dev',
        message: 'Update checks are available in the installed desktop app.',
      };
      applyUpdateDom();
      return;
    }
    state.update = { ...state.update, state: 'checking', message: 'Checking for updates…', percent: 0 };
    applyUpdateDom();
    try {
      const result = await desktop.checkForUpdates();
      if (result && result.state && result.state !== 'checking') {
        state.update = { ...state.update, ...result };
      }
    } catch {
      state.update = { ...state.update, state: 'error', message: 'Could not check for updates.' };
    }
    applyUpdateDom();
  }

  async function downloadUpdate() {
    if (!desktop?.downloadUpdate) return;
    state.update = { ...state.update, state: 'downloading', percent: 0, message: 'Starting download…' };
    applyUpdateDom();
    try {
      await desktop.downloadUpdate();
    } catch {
      state.update = { ...state.update, state: 'error', message: 'Could not download the update.' };
      applyUpdateDom();
    }
  }

  function installUpdate() {
    desktop?.installUpdate();
  }

  function resetExampleData() {
    withConfirm(
      'Reset example data?',
      'This replaces all notes, snippets and environment variables with the built-in example. Your settings are kept.',
      () => {
        const settings = state.workspace.settings;
        state.workspace = D.createDefaultWorkspace();
        state.workspace.settings = settings;
        state.workspace.view = 'smart';
        state.rawNotes.clear();
        state.envByProject.clear();
        markDirty();
        render({ resetScroll: true });
        showToast('Example data restored');
      }
    );
  }

  function askConfirm({ title, message, confirmLabel = 'Delete' }, action) {
    $('#confirm-title').textContent = title;
    $('#confirm-message').textContent = message;
    $('#confirm-accept-label').textContent = confirmLabel;
    state.confirmAction = action;
    const modal = $('#confirm-modal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }

  function withConfirm(title, message, action, confirmLabel = 'Delete') {
    if (!state.workspace.settings.confirmDelete) {
      action();
      return;
    }
    askConfirm({ title, message, confirmLabel }, action);
  }

  function closeConfirm() {
    const modal = $('#confirm-modal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    state.confirmAction = null;
  }

  function rowLabel(row) {
    switch (row.type) {
      case 'credential':
        return row.email;
      case 'link':
        return row.label;
      case 'env':
        return row.key;
      case 'snippet':
        return row.title;
      case 'command':
        return row.command;
      case 'ssh':
        return 'SSH connection';
      default:
        return row.text || 'item';
    }
  }

  /* ------------------------------------------------------------------ */
  /* Inline editing (items & section titles) with colour-coded tags     */
  /* ------------------------------------------------------------------ */

  const SNIPPET_LANGS = ['bash', 'sql', 'typescript', 'javascript', 'python', 'json', 'yaml', 'html', 'css', 'text'];

  // Labels offered when tagging a command with its shell or tool.
  const COMMAND_LABELS = [
    'bash',
    'powershell',
    'cmd',
    'sh',
    'zsh',
    'npm',
    'npx',
    'pnpm',
    'yarn',
    'node',
    'python',
    'pip',
    'git',
    'docker',
    'docker compose',
    'kubectl',
    'curl',
    'psql',
    'mysql',
    'redis-cli',
    'make',
    'go',
    'cargo',
    'dotnet',
    'terraform',
    'aws',
    'gcloud',
    'az',
    'ssh',
  ];

  const RELEASE_SERVICES = ['FE', 'BE', 'MAIL', 'WORKER', 'ADMIN', 'MOBILE', 'DB', 'INFRA', 'OTHER'];

  const RELEASE_BUILD_TYPES = [
    { value: 'docker', label: 'Docker', icon: 'deployed_code' },
    { value: 'ec2', label: 'Manual · EC2', icon: 'dns' },
    { value: 'ssh', label: 'Manual · SSH', icon: 'terminal' },
    { value: 'k8s', label: 'Kubernetes', icon: 'deployed_code' },
    { value: 'serverless', label: 'Serverless', icon: 'cloud_upload' },
    { value: 'other', label: 'Other', icon: 'settings' },
  ];

  const RELEASE_STATUSES = [
    { value: 'active', label: 'Active', icon: 'check_circle' },
    { value: 'staged', label: 'Staged', icon: 'schedule' },
    { value: 'inactive', label: 'Inactive', icon: 'remove' },
    { value: 'rolled_back', label: 'Rolled back', icon: 'undo' },
  ];

  const RELEASE_ENVS = ['PROD', 'STAGING'];

  function releaseBuildMeta(build) {
    const value = String(build || '').trim();
    const match = RELEASE_BUILD_TYPES.find((entry) => entry.value === value.toLowerCase());
    if (match) return match;
    return value ? { value, label: value, icon: 'settings' } : RELEASE_BUILD_TYPES[0];
  }

  function releaseStatusMeta(status) {
    const value = String(status || '').trim();
    const match = RELEASE_STATUSES.find((entry) => entry.value === value.toLowerCase());
    if (match) return match;
    return value ? { value, label: value, icon: 'schedule' } : RELEASE_STATUSES[0];
  }

  function releaseStatusClasses(status) {
    switch (String(status || '').toLowerCase()) {
      case 'active':
        return 'bg-secondary-container text-on-secondary-container';
      case 'staged':
        return 'bg-primary-container text-on-primary-container';
      case 'rolled_back':
        return 'bg-error-container text-on-error-container';
      default:
        return 'bg-surface-container-high text-on-surface-variant';
    }
  }

  function releaseStatusValue(row) {
    return releaseStatusMeta(row?.status).value || 'active';
  }

  function todayIsoDate() {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${now.getFullYear()}-${month}-${day}`;
  }

  function parseIsoDateParts(value) {
    const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function formatReleaseDate(value) {
    const rawValue = String(value || '').trim();
    const date = parseIsoDateParts(rawValue);
    if (!date) return rawValue;
    try {
      return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    } catch {
      return rawValue;
    }
  }

  function releaseAgeLabel(value) {
    const date = parseIsoDateParts(value);
    if (!date) return '';
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diff = Math.round((today.getTime() - date.getTime()) / 86400000);
    if (diff < 0) return '';
    if (diff === 0) return 'today';
    if (diff === 1) return 'yesterday';
    if (diff < 30) return `${diff} days ago`;
    const months = Math.round(diff / 30);
    if (months < 12) return `${months} mo ago`;
    return `${Math.round(diff / 365)} yr ago`;
  }

  function optionsWithCurrent(values, current) {
    const options = values.map((value) => ({ value, label: value }));
    const selected = String(current || '');
    if (selected && !values.includes(selected)) options.push({ value: selected, label: selected });
    return options;
  }

  function refreshSectionMeta(section) {
    if (!section) return;
    if (section.controls === 'env' || section.kind === 'env') {
      section.meta = D.metaForKind('env', D.sectionTokenCount(section));
      return;
    }
    if (['credential', 'link', 'snippet', 'command', 'note', 'release'].includes(section.kind)) {
      section.meta = D.metaForKind(section.kind, D.sectionTokenCount(section));
    }
  }

  function textField(key, label, value, options = {}) {
    return { key, label, type: 'text', value: value ?? '', ...options };
  }

  function selectField(key, label, value, options) {
    return { key, label, type: 'select', value: value ?? '', options };
  }

  const SCOPE_OPTIONS = [
    { value: 'STAGING', label: 'STAGING' },
    { value: 'PROD', label: 'PROD' },
  ];

  function rowEditFields(row) {
    switch (row.type) {
      case 'command':
        return [
          textField('label', 'Label (optional)', row.label || '', { hint: 'Short name shown before the command.' }),
          {
            key: 'lang',
            label: 'Tag',
            type: 'text',
            value: row.lang || '',
            datalist: COMMAND_LABELS,
            hint: 'Shell or tool, e.g. bash, powershell, npm.',
          },
          {
            key: 'command',
            label: 'Command',
            type: 'textarea',
            value: row.command || '',
            mono: true,
            hint: 'Multi-line commands are supported.',
          },
        ];
      case 'check':
        return [
          textField('text', 'Checklist text', row.text, { wide: true }),
          { key: 'done', label: 'Completed', type: 'checkbox', value: Boolean(row.done) },
        ];
      case 'link':
        return [textField('label', 'Label', row.label), textField('url', 'URL', row.url, { mono: true })];
      case 'credential':
        return [
          textField('email', 'Email', row.email, { mono: true }),
          textField('password', 'Password', row.password, { mono: true }),
        ];
      case 'env':
        return [
          textField('key', 'Key', row.key, { mono: true }),
          textField('value', 'Value', row.value, { mono: true }),
          selectField('scope', 'Environment', row.scope || 'STAGING', SCOPE_OPTIONS),
        ];
      case 'ssh':
        return [
          textField('command', 'SSH command', row.command, { mono: true, wide: true }),
          selectField('scope', 'Environment', row.scope || 'STAGING', SCOPE_OPTIONS),
        ];
      case 'snippet':
        return [
          textField('title', 'Title', row.title),
          selectField(
            'lang',
            'Language',
            row.lang || 'text',
            SNIPPET_LANGS.includes(row.lang)
              ? SNIPPET_LANGS.map((lang) => ({ value: lang, label: lang }))
              : [
                  ...SNIPPET_LANGS.map((lang) => ({ value: lang, label: lang })),
                  { value: row.lang || 'text', label: row.lang || 'text' },
                ]
          ),
          { key: 'code', label: 'Code', type: 'textarea', value: row.code, mono: true },
        ];
      case 'release': {
        const buildOptions = RELEASE_BUILD_TYPES.map((entry) => ({ value: entry.value, label: entry.label }));
        if (row.build && !buildOptions.some((option) => option.value === row.build)) {
          buildOptions.push({ value: row.build, label: row.build });
        }
        const statusOptions = RELEASE_STATUSES.map((entry) => ({ value: entry.value, label: entry.label }));
        if (row.status && !statusOptions.some((option) => option.value === row.status)) {
          statusOptions.push({ value: row.status, label: row.status });
        }
        return [
          {
            ...selectField('service', 'Service', row.service || 'FE', optionsWithCurrent(RELEASE_SERVICES, row.service || 'FE')),
            group: 'Release',
          },
          {
            ...selectField('env', 'Environment', row.env || 'PROD', optionsWithCurrent(RELEASE_ENVS, row.env || 'PROD')),
            group: 'Release',
          },
          { ...textField('version', 'Version / tag', row.version || '', { mono: true }), group: 'Release' },
          {
            ...selectField('status', 'Status', row.status || 'active', statusOptions),
            hint: 'Only one release per service and environment stays active.',
            group: 'Release',
          },
          { ...selectField('build', 'Build type', row.build || 'docker', buildOptions), group: 'Release' },
          {
            ...textField('image', 'Docker image / tag', row.image || '', { mono: true }),
            hint: 'Used by the Copy image and Copy docker pull buttons.',
            group: 'Artifact',
          },
          { ...textField('commit', 'Commit SHA', row.commit || '', { mono: true }), group: 'Artifact' },
          { ...textField('date', 'Release date', row.date || '', { wide: true }), type: 'date', group: 'Deployment' },
          {
            ...textField('server', 'Server / instance / host', row.server || '', { mono: true }),
            hint: 'EC2 instance id, VM hostname or server address.',
            group: 'Deployment',
          },
          { ...textField('region', 'Region / zone', row.region || '', { mono: true }), group: 'Deployment' },
          { ...textField('url', 'Live URL', row.url || '', { mono: true }), group: 'Deployment' },
          { ...textField('by', 'Deployed by', row.by || ''), group: 'Deployment' },
          {
            key: 'notes',
            label: 'Release / rollback notes',
            type: 'textarea',
            value: row.notes || '',
            group: 'Tracking',
          },
        ];
      }
      default:
        return [{ key: 'text', label: 'Text', type: 'textarea', value: row.text || '', wide: true }];
    }
  }

  function sectionEditFields(section) {
    return [
      { ...textField('title', 'Section title', section.title, { wide: true }), group: 'Identity' },
      {
        key: 'kind',
        label: 'Section behaviour',
        type: 'choice',
        value: section.kind || 'note',
        options: SECTION_BEHAVIOURS.map((behaviour) => ({
          value: behaviour.kind,
          label: behaviour.label,
          icon: behaviour.icon,
        })),
        hint: 'The behaviour decides which controls and actions appear in this section.',
        group: 'Identity',
      },
      {
        key: 'icon',
        label: 'Section icon',
        type: 'icon',
        value: section.icon || 'description',
        group: 'Appearance',
      },
      {
        ...selectField('headingSize', 'Heading size', section.headingSize || 'sm', [
          { value: 'lg', label: 'Large' },
          { value: 'md', label: 'Medium' },
          { value: 'sm', label: 'Small' },
        ]),
        group: 'Appearance',
      },
      {
        key: 'color',
        label: 'Section colour',
        type: 'choice',
        value: TAG_COLOR_KEYS.has(section.color) ? section.color : 'neutral',
        options: TAG_COLOR_OPTIONS.map((option) => ({
          value: option.key,
          label: option.label,
          swatch: TAG_SWATCH_CLASSES[option.key] || TAG_SWATCH_CLASSES.neutral,
        })),
        hint: 'Tints this section, its tags and its outline entry.',
        group: 'Appearance',
      },
      { ...textField('outlineLabel', 'Outline label (optional)', section.outlineLabel || ''), group: 'Appearance' },
    ];
  }

  function defaultIconForKind(kind) {
    return D.SECTION_ICON[kind] || 'description';
  }

  function controlsForKind(kind) {
    if (kind === 'env') return 'env';
    if (kind === 'snippet') return 'snippets';
    if (kind === 'api') return 'api';
    if (kind === 'release') return 'release';
    return null;
  }

  function applySectionBehaviour(section, kind) {
    const previousKind = section.kind;
    const previousDefaultIcon = defaultIconForKind(previousKind);
    section.kind = kind;
    section.controls = controlsForKind(kind);
    if (!section.icon || section.icon === previousDefaultIcon) section.icon = defaultIconForKind(kind);
    if (kind === 'api') apiRequests(section);
    section.meta = D.metaForKind(kind, D.sectionTokenCount(section));
  }

  function newRowTemplate(type) {
    switch (type) {
      case 'link':
        return { type: 'link', label: '', url: '' };
      case 'credential':
        return { type: 'credential', email: '', password: '', badges: [] };
      case 'env':
        return { type: 'env', key: '', value: '', scope: 'STAGING' };
      case 'snippet':
        return { type: 'snippet', title: '', lang: 'bash', tags: [], code: '' };
      case 'command':
        return { type: 'command', command: '', label: '', lang: 'bash' };
      case 'release':
        return {
          type: 'release',
          service: 'FE',
          build: 'docker',
          env: 'PROD',
          version: '',
          image: '',
          date: todayIsoDate(),
          status: 'active',
          server: '',
          region: '',
          url: '',
          commit: '',
          by: '',
          notes: '',
        };
      default:
        return { type: 'note', text: '' };
    }
  }

  const REQUIRED_ROW_FIELD = {
    command: 'command',
    check: 'text',
    link: 'url',
    credential: 'email',
    env: 'key',
    ssh: 'command',
    snippet: 'title',
    release: 'version',
    note: 'text',
  };

  const EDIT_FIELD_GROUPS = {
    Identity: { icon: 'person', label: 'Identity' },
    Appearance: { icon: 'settings', label: 'Appearance' },
    Release: { icon: 'rocket_launch', label: 'Release' },
    Artifact: { icon: 'deployed_code', label: 'Artifact' },
    Deployment: { icon: 'dns', label: 'Deployment' },
    Tracking: { icon: 'notes', label: 'Rollback & notes' },
    Details: { icon: 'description', label: 'Details' },
  };

  /* ------------------------------------------------------------------ */
  /* Icon picker (renders real Material icons inside the dropdown)      */
  /* ------------------------------------------------------------------ */

  function iconPickerAttrs(attributes) {
    return Object.entries(attributes || {})
      .map(([key, value]) => `${key}="${esc(value)}"`)
      .join(' ');
  }

  function renderIconPicker(picker, { inputAttributes, options, value }) {
    picker.__iconOptions = options;
    picker.__iconInputAttributes = inputAttributes;
    picker.dataset.iconValue = value || '';
    const selected = options.find((option) => option.value === value) || options[0];

    picker.innerHTML = `
      <input type="hidden" ${iconPickerAttrs(inputAttributes)} value="${esc(value ?? '')}" />
      <button type="button" data-action="icon-picker-toggle" data-icon-picker-toggle aria-haspopup="listbox" aria-expanded="false"
        class="icon-picker-trigger">
        ${ICON(selected?.icon || 'remove', 16, selected?.icon ? '' : 'text-on-surface-variant')}
        <span data-icon-picker-label class="truncate">${esc(selected?.label || 'No icon')}</span>
        ${ICON('expand_more', 16, 'ml-auto text-on-surface-variant')}
      </button>
      <div data-icon-picker-menu role="listbox" aria-label="Choose an icon" class="hidden icon-picker-menu">
        ${options
          .map((option) => {
            const active = option.value === value;
            return `<button type="button" role="option" data-action="icon-picker-choose" data-value="${esc(
              option.value
            )}" aria-selected="${active}" title="${esc(option.label)}"
              class="icon-picker-option ${active ? 'is-selected' : ''}">
              ${ICON(option.icon || 'remove', 16, option.icon ? '' : 'text-on-surface-variant')}
              <span class="truncate">${esc(option.label)}</span>
              ${active ? ICON('check', 14, 'ml-auto') : ''}
            </button>`;
          })
          .join('')}
      </div>`;
  }

  function refreshIconPicker(picker, value) {
    if (!picker || !picker.__iconOptions) return;
    renderIconPicker(picker, {
      inputAttributes: picker.__iconInputAttributes,
      options: picker.__iconOptions,
      value,
    });
  }

  function initializeSectionIconPicker() {
    const picker = $('#edit-fields [data-picker="section-icon"]');
    if (!picker) return;
    renderIconPicker(picker, {
      inputAttributes: { 'data-edit-field': 'icon' },
      options: SECTION_ICON_OPTIONS.map((icon) => ({
        value: icon,
        label: icon.replace(/_/g, ' '),
        icon,
      })),
      value: picker.dataset.iconValue || 'description',
    });
  }

  function closeIconPickerMenus() {
    let closed = false;
    $$('.icon-picker').forEach((picker) => {
      const menu = picker.querySelector('[data-icon-picker-menu]');
      const trigger = picker.querySelector('[data-icon-picker-toggle]');
      if (menu && !menu.classList.contains('hidden')) {
        menu.classList.add('hidden');
        closed = true;
      }
      if (trigger) trigger.setAttribute('aria-expanded', 'false');
    });
    return closed;
  }

  function openIconPickerMenu(picker) {
    closeIconPickerMenus();
    const trigger = picker.querySelector('[data-icon-picker-toggle]');
    const menu = picker.querySelector('[data-icon-picker-menu]');
    if (!trigger || !menu) return;

    menu.classList.remove('hidden');
    trigger.setAttribute('aria-expanded', 'true');
    positionIconPickerMenu(picker);
    const selected = menu.querySelector('.icon-picker-option.is-selected');
    if (selected) {
      menu.scrollTop = Math.max(0, selected.offsetTop - menu.clientHeight / 2 + selected.offsetHeight / 2);
    }
  }

  function positionIconPickerMenu(picker) {
    const trigger = picker.querySelector('[data-icon-picker-toggle]');
    const menu = picker.querySelector('[data-icon-picker-menu]');
    if (!trigger || !menu || menu.classList.contains('hidden')) return;

    const rect = trigger.getBoundingClientRect();
    const width = Math.max(picker.dataset.picker === 'section-icon' ? 320 : 280, rect.width);
    menu.style.width = `${width}px`;
    menu.style.maxHeight = '260px';
    const height = Math.min(menu.scrollHeight, 260);
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow >= height + 8 ? rect.bottom + 4 : Math.max(8, rect.top - height - 4);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
  }

  function editFieldClasses(field) {
    return `w-full px-gutter-md py-2 rounded-md bg-input-bg border border-input-border text-on-surface shadow-sm focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary ${
      field.mono ? 'font-mono text-mono-sm' : 'font-body text-body-sm'
    }`;
  }

  function renderEditField(field) {
    const spansTwo =
      field.wide || field.type === 'textarea' || field.type === 'choice' || field.type === 'checkbox'
        ? 'md:col-span-2'
        : '';

    if (field.type === 'checkbox') {
      return `<label class="${spansTwo} flex items-center gap-gutter-sm rounded-md border border-divider bg-surface-container-lowest px-gutter-md py-2 cursor-pointer select-none">
        <input type="checkbox" data-edit-field="${esc(field.key)}" ${field.value ? 'checked' : ''}
          class="rounded-sm border-divider text-primary focus:ring-primary" />
        <span class="font-label text-label-lg text-on-surface">${esc(field.label)}</span>
      </label>`;
    }

    if (field.type === 'choice') {
      return `<div class="${spansTwo} flex flex-col gap-gutter-xs">
        <span class="font-label text-label-sm text-on-surface-variant">${esc(field.label)}</span>
        <input type="hidden" data-edit-field="${esc(field.key)}" value="${esc(field.value)}" />
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-xs" role="group" aria-label="${esc(field.label)}">
          ${field.options
            .map((option) => {
              const active = String(option.value) === String(field.value);
              return `<button type="button" data-action="edit-choice" data-choice-field="${esc(
                field.key
              )}" data-choice-value="${esc(option.value)}" aria-pressed="${active}"
                class="edit-choice ${active ? 'is-active' : ''}">
                ${
                  option.swatch
                    ? `<span class="inline-block w-3.5 h-3.5 border ${option.swatch}" aria-hidden="true"></span>`
                    : ICON(option.icon || 'label', 18)
                }<span class="truncate">${esc(option.label)}</span>
              </button>`;
            })
            .join('')}
        </div>
        ${
          field.hint
            ? `<span class="font-body text-label-sm text-on-surface-variant">${esc(field.hint)}</span>`
            : ''
        }
      </div>`;
    }

    if (field.type === 'icon') {
      return `<div class="${spansTwo} flex flex-col gap-gutter-xs">
        <span class="font-label text-label-sm text-on-surface-variant">${esc(field.label)}</span>
        <div class="icon-picker" data-picker="section-icon" data-icon-value="${esc(field.value)}"></div>
      </div>`;
    }

    const inputClasses = editFieldClasses(field);

    if (field.type === 'select') {
      return `<label class="${spansTwo} flex flex-col gap-gutter-xs">
        <span class="font-label text-label-sm text-on-surface-variant">${esc(field.label)}</span>
        <span class="flex items-center gap-gutter-sm">
          <select data-edit-field="${esc(field.key)}" class="${inputClasses}">
            ${field.options
              .map(
                (option) =>
                  `<option value="${esc(option.value)}" ${
                    String(option.value) === String(field.value) ? 'selected' : ''
                  }>${esc(option.label)}</option>`
              )
              .join('')}
          </select>
        </span>
        ${
          field.hint
            ? `<span class="font-body text-label-sm text-on-surface-variant">${esc(field.hint)}</span>`
            : ''
        }
      </label>`;
    }

    if (field.type === 'textarea') {
      return `<label class="${spansTwo} flex flex-col gap-gutter-xs">
        <span class="font-label text-label-sm text-on-surface-variant">${esc(field.label)}</span>
        <textarea data-edit-field="${esc(field.key)}" rows="5" spellcheck="false"
          class="${inputClasses} resize-y">${esc(field.value)}</textarea>
        ${
          field.hint
            ? `<span class="font-body text-label-sm text-on-surface-variant">${esc(field.hint)}</span>`
            : ''
        }
      </label>`;
    }

    if (field.type === 'date') {
      return `<label class="${spansTwo} flex flex-col gap-gutter-xs">
        <span class="font-label text-label-sm text-on-surface-variant">${esc(field.label)}</span>
        <input type="date" data-edit-field="${esc(field.key)}" value="${esc(field.value)}"
          class="${inputClasses}" />
        ${
          field.hint
            ? `<span class="font-body text-label-sm text-on-surface-variant">${esc(field.hint)}</span>`
            : ''
        }
      </label>`;
    }

    if (field.datalist) {
      const listId = `edit-datalist-${field.key}`;
      return `<label class="${spansTwo} flex flex-col gap-gutter-xs">
        <span class="font-label text-label-sm text-on-surface-variant">${esc(field.label)}</span>
        <input type="text" data-edit-field="${esc(field.key)}" value="${esc(field.value)}" spellcheck="false"
          list="${listId}" class="${inputClasses}" />
        <datalist id="${listId}">
          ${field.datalist.map((option) => `<option value="${esc(option)}"></option>`).join('')}
        </datalist>
        ${
          field.hint
            ? `<span class="font-body text-label-sm text-on-surface-variant">${esc(field.hint)}</span>`
            : ''
        }
      </label>`;
    }

    return `<label class="${spansTwo} flex flex-col gap-gutter-xs">
      <span class="font-label text-label-sm text-on-surface-variant">${esc(field.label)}</span>
      <input type="text" data-edit-field="${esc(field.key)}" value="${esc(field.value)}" spellcheck="false"
        class="${inputClasses}" />
    </label>`;
  }

  function renderEditFields(fields) {
    const groups = [];
    for (const field of fields) {
      const name = field.group || 'Details';
      let group = groups.find((entry) => entry.name === name);
      if (!group) {
        group = { name, fields: [] };
        groups.push(group);
      }
      group.fields.push(field);
    }

    $('#edit-fields').innerHTML = groups
      .map((group) => {
        const meta = EDIT_FIELD_GROUPS[group.name] || { icon: 'tune', label: group.name };
        return `<section class="rounded-lg border border-divider bg-surface-container-low p-gutter-md flex flex-col gap-gutter-md">
          <div class="flex items-center gap-gutter-sm">
            ${ICON(meta.icon, 16, 'text-primary')}
            <span class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">${esc(
              meta.label
            )}</span>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
            ${group.fields.map(renderEditField).join('')}
          </div>
        </section>`;
      })
      .join('');

    initializeSectionIconPicker();
  }

  function ensureTagPickers() {
    const colorInput = $('#edit-tag-color');
    const swatches = $('#edit-tag-colors');
    const tagPicker = $('#edit-tag-icon-picker');
    if (!colorInput || !swatches || !tagPicker) return;

    if (colorInput.dataset.ready !== 'true') {
      swatches.innerHTML = TAG_COLOR_OPTIONS.map((option) => {
        const classes = TAG_SWATCH_CLASSES[option.key] || TAG_SWATCH_CLASSES.neutral;
        return `<button type="button" data-action="edit-tag-color" data-color="${option.key}"
          aria-label="${esc(option.label)} colour" aria-pressed="false" title="${esc(option.label)}"
          class="tag-swatch border ${classes}"></button>`;
      }).join('');
      colorInput.dataset.ready = 'true';
    }

    if (tagPicker.dataset.ready !== 'true') {
      renderIconPicker(tagPicker, {
        inputAttributes: { id: 'edit-tag-icon' },
        options: TAG_ICON_OPTIONS.map((option) => ({
          value: option.key,
          label: option.label,
          icon: option.key,
        })),
        value: '',
      });
      tagPicker.dataset.ready = 'true';
    }

    updateTagColorSwatches();
    updateTagIconPreview();
  }

  function updateTagColorSwatches() {
    const value = $('#edit-tag-color')?.value || 'neutral';
    $$('#edit-tag-colors [data-action="edit-tag-color"]').forEach((button) => {
      const active = button.dataset.color === value;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    updateTagComposerPreview();
  }

  function updateTagIconPreview() {
    const picker = $('#edit-tag-icon-picker');
    if (picker) refreshIconPicker(picker, $('#edit-tag-icon')?.value || '');
    updateTagComposerPreview();
  }

  function updateTagComposerPreview() {
    const host = $('#edit-tag-preview');
    if (!host) return;
    const text = ($('#edit-tag-text')?.value || '').trim() || 'tag-name';
    const color = $('#edit-tag-color')?.value || 'neutral';
    const icon = $('#edit-tag-icon')?.value || '';
    host.innerHTML = `<span class="inline-flex items-center gap-gutter-xs px-gutter-sm py-0.5 rounded-full border ${tagColorClasses(
      color
    )} font-label text-label-sm">${icon ? ICON(icon, 12) : ''}<span>${esc(text)}</span></span>`;
  }

  function updateEditIconPreview() {
    const picker = $('#edit-fields [data-picker="section-icon"]');
    if (!picker) return;
    const input = picker.querySelector('input[type="hidden"]');
    refreshIconPicker(picker, input?.value || picker.dataset.iconValue || 'description');
  }

  function renderEditTags() {
    const tags = state.edit?.tags || [];
    const host = $('#edit-tags');
    host.innerHTML = tags.length
      ? tags
          .map(
            (tag, index) => `<span class="inline-flex items-center gap-gutter-xs px-gutter-sm py-0.5 rounded-full border ${tagColorClasses(
              tag.color
            )} font-label text-label-sm">
              ${tag.icon ? ICON(tag.icon, 12) : ''}<span>${esc(tag.text)}</span>
              <button type="button" data-action="edit-tag-remove" data-index="${index}" aria-label="Remove ${esc(
                tag.text
              )} tag"
                class="inline-flex items-center justify-center w-4 h-4 rounded-full hover:bg-on-surface/10">${ICON(
                  'close',
                  11
                )}</button>
            </span>`
          )
          .join('')
      : '<span class="font-body text-body-sm text-on-surface-variant">No tags yet — add one below.</span>';
  }

  function setEditHeader(icon, title, subtitle, saveLabel) {
    $('#edit-modal-icon').textContent = icon;
    $('#edit-modal-title').textContent = title;
    $('#edit-modal-subtitle').textContent = subtitle;
    setEditSaveLabel(saveLabel);
  }

  function setEditSaveLabel(label) {
    const button = $('#edit-modal [data-action="save-edit"] span:last-child');
    if (button) button.textContent = label;
  }

  function showEditModal() {
    ensureTagPickers();
    const tagText = $('#edit-tag-text');
    if (tagText) tagText.value = '';
    const tagColor = $('#edit-tag-color');
    if (tagColor) tagColor.value = 'neutral';
    const tagIcon = $('#edit-tag-icon');
    if (tagIcon) tagIcon.value = '';
    updateTagColorSwatches();
    updateTagIconPreview();
    updateTagComposerPreview();
    const modal = $('#edit-modal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    const firstInput = $('#edit-fields [data-edit-field]');
    if (firstInput) {
      firstInput.focus({ preventScroll: true });
      if (firstInput.select) firstInput.select();
    }
  }

  function openEditRow(rowId) {
    const tab = activeTab();
    if (tab.type !== 'smart') return;
    const section = tab.sections.find((entry) => (entry.rows || []).some((row) => row.id === rowId));
    if (!section) return;
    const row = section.rows.find((entry) => entry.id === rowId);
    if (!row) return;

    state.edit = { type: 'row', sectionId: section.id, rowId, tags: normalizeTags(row.tags) };
    setEditHeader('edit', 'Edit item', `${section.title} · ${row.type}`, 'Save changes');
    renderEditFields(rowEditFields(row));
    renderEditTags();
    $('#edit-tag-text').value = '';
    showEditModal();
  }

  function openEditSection(sectionId, mode = 'edit') {
    const tab = activeTab();
    if (tab.type !== 'smart') return;
    const section = tab.sections.find((entry) => entry.id === sectionId);
    if (!section) return;

    state.edit = { type: 'section', sectionId, tags: normalizeTags(section.tags) };
    setEditHeader(
      mode === 'settings' ? 'settings' : 'edit',
      mode === 'settings' ? 'Section settings' : 'Edit section',
      mode === 'settings'
        ? 'Behaviour, icon, layout and tags'
        : 'Title, behaviour, icon, layout and tags',
      'Save changes'
    );
    renderEditFields(sectionEditFields(section));
    updateEditIconPreview();
    renderEditTags();
    $('#edit-tag-text').value = '';
    showEditModal();
  }

  function openNewSection() {
    const tab = activeTab();
    if (tab.type !== 'smart') return;

    state.edit = { type: 'section-new', tags: [] };
    setEditHeader('add', 'New section', 'Choose a title, behaviour and tags', 'Create section');
    renderEditFields(
      sectionEditFields({ title: 'New section', kind: 'note', icon: 'description', headingSize: 'sm', outlineLabel: '' })
    );
    updateEditIconPreview();
    renderEditTags();
    $('#edit-tag-text').value = '';
    showEditModal();
  }

  function openNewRow(sectionId) {
    const tab = activeTab();
    if (tab.type !== 'smart') return;
    const section = tab.sections.find((entry) => entry.id === sectionId);
    if (!section) return;
    const rowType = ROW_TYPE_BY_SECTION[section.kind] || 'note';
    const template = newRowTemplate(rowType);

    state.edit = { type: 'row-new', sectionId, rowType, tags: [] };
    if (rowType === 'release') {
      setEditHeader('add', 'New release', `${section.title} · release record`, 'Add release');
    } else {
      setEditHeader('add', 'New item', `${section.title} · ${rowType}`, 'Add item');
    }
    renderEditFields(rowEditFields(template));
    renderEditTags();
    $('#edit-tag-text').value = '';
    showEditModal();
  }

  function closeEditModal() {
    closeIconPickerMenus();
    const modal = $('#edit-modal');
    if (modal) {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }
    state.edit = null;
  }

  function addEditTag() {
    if (!state.edit) return;
    const input = $('#edit-tag-text');
    const text = (input.value || '').trim();
    if (!text) {
      showToast('Enter a tag name first');
      input.focus();
      return;
    }
    if (state.edit.tags.some((tag) => tag.text.toLowerCase() === text.toLowerCase())) {
      showToast('That tag is already on this item');
      input.select();
      return;
    }
    state.edit.tags.push({
      text,
      color: $('#edit-tag-color')?.value || 'neutral',
      icon: $('#edit-tag-icon')?.value || '',
    });
    input.value = '';
    input.focus();
    renderEditTags();
    updateTagComposerPreview();
  }

  function removeEditTag(index) {
    if (!state.edit) return;
    state.edit.tags.splice(Number(index), 1);
    renderEditTags();
  }

  function saveEdit() {
    const edit = state.edit;
    if (!edit) return;
    const tab = activeTab();
    if (tab.type !== 'smart') return;

    // If the tag name field still has text, treat it as an intent to add the tag.
    if (($('#edit-tag-text')?.value || '').trim()) addEditTag();

    const values = {};
    $$('#edit-fields [data-edit-field]').forEach((input) => {
      values[input.dataset.editField] =
        input.type === 'checkbox' ? input.checked : String(input.value || '').trim();
    });
    const requestedKind = SECTION_BEHAVIOURS.some((behaviour) => behaviour.kind === values.kind)
      ? values.kind
      : null;

    if (edit.type === 'section-new') {
      if (!values.title) {
        showToast('Section title cannot be empty');
        return;
      }
      const kind = requestedKind || 'note';
      const section = {
        id: D.uid('sec'),
        kind,
        title: values.title,
        outlineLabel: values.outlineLabel || '',
        icon: values.icon || defaultIconForKind(kind),
        headingSize: values.headingSize || 'sm',
        meta: D.metaForKind(kind, 0),
        badge: null,
        tags: normalizeTags(edit.tags),
        color: TAG_COLOR_KEYS.has(values.color) ? values.color : 'neutral',
        view: 'gui',
        controls: controlsForKind(kind),
        rows: [],
        requests: [],
        activeRequestId: '',
        api: null,
      };
      if (kind === 'api') {
        section.api = { method: 'GET', url: '', headers: [] };
        apiRequests(section);
      }
      tab.sections.push(section);
      state.workspace.view = 'smart';
      forgetRawNote(tab.id);
      closeEditModal();
      markDirty();
      render();
      const sectionEl = document.getElementById(`sec-${section.id}`);
      if (sectionEl) sectionEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      showToast(`Added section: ${section.title}`);
      return;
    }

    if (edit.type === 'row-new') {
      const requiredKey = REQUIRED_ROW_FIELD[edit.rowType];
      if (requiredKey && !values[requiredKey]) {
        showToast('Fill in the main field before saving');
        return;
      }
      const section = tab.sections.find((entry) => entry.id === edit.sectionId);
      if (!section) return;
      if (!Array.isArray(section.rows)) section.rows = [];
      const row = { id: D.uid('row'), type: edit.rowType, tags: normalizeTags(edit.tags), ...values };
      section.rows.push(row);
      if (edit.rowType === 'release' && releaseStatusValue(row) === 'active') deactivateOtherReleases(section, row);
      refreshSectionMeta(section);
      closeEditModal();
      markDirty();
      render();
      showToast(edit.rowType === 'release' ? 'Release added' : 'Item added');
      return;
    }

    const section = tab.sections.find((entry) => entry.id === edit.sectionId);
    if (!section) return;

    if (edit.type === 'section') {
      if (!values.title) {
        showToast('Section title cannot be empty');
        return;
      }
      const previousTitle = section.title;
      const previousIcon = section.icon || '';
      const previousKind = section.kind;
      const nextKind = requestedKind || section.kind;
      const iconChangedInDialog = Boolean(values.icon) && values.icon !== previousIcon;

      if (nextKind !== previousKind) applySectionBehaviour(section, nextKind);

      section.title = values.title;
      section.headingSize = values.headingSize || section.headingSize || 'sm';
      if (iconChangedInDialog) section.icon = values.icon;
      else if (!section.icon) section.icon = defaultIconForKind(section.kind);

      const outlineLabel = values.outlineLabel || '';
      section.outlineLabel =
        outlineLabel && outlineLabel.toLowerCase() === previousTitle.toLowerCase() ? values.title : outlineLabel;
      section.tags = normalizeTags(edit.tags);
      if (TAG_COLOR_KEYS.has(values.color)) section.color = values.color;
    } else {
      const row = (section.rows || []).find((entry) => entry.id === edit.rowId);
      if (!row) {
        closeEditModal();
        return;
      }
      Object.assign(row, values);
      row.tags = normalizeTags(edit.tags);
      if (row.type === 'release' && releaseStatusValue(row) === 'active') deactivateOtherReleases(section, row);
    }

    refreshSectionMeta(section);
    closeEditModal();
    markDirty();
    render();
    showToast(edit.type === 'section' ? 'Section updated' : 'Item updated');
  }

  function releaseScopeMatches(a, b) {
    return (
      String(a?.service || '').trim().toLowerCase() === String(b?.service || '').trim().toLowerCase() &&
      String(a?.env || 'PROD').trim().toLowerCase() === String(b?.env || 'PROD').trim().toLowerCase()
    );
  }

  function deactivateOtherReleases(section, row) {
    for (const entry of section?.rows || []) {
      if (entry === row || entry.type !== 'release') continue;
      if (releaseStatusValue(entry) === 'active' && releaseScopeMatches(entry, row)) entry.status = 'inactive';
    }
  }

  function activateRelease(section, row) {
    if (!section || !row || row.type !== 'release') return;
    row.status = 'active';
    deactivateOtherReleases(section, row);
    state.scrollTop = $('#editor-scroll')?.scrollTop ?? state.scrollTop;
    markDirty();
    render();
    showToast(`${[row.service, row.version].filter(Boolean).join(' ') || 'Release'} is now active`);
  }

  function rollbackRelease(section, row) {
    if (!section || !row || row.type !== 'release') return;
    const rows = section.rows || [];
    const targetTime = parseIsoDateParts(row.date)?.getTime() || 0;
    const candidates = rows
      .filter((entry) => entry !== row && entry.type === 'release' && releaseScopeMatches(entry, row))
      .filter((entry) => releaseStatusValue(entry) !== 'rolled_back')
      .map((entry, index) => ({ entry, index, time: parseIsoDateParts(entry.date)?.getTime() || 0 }))
      .filter(({ time }) => !targetTime || !time || time <= targetTime)
      .sort((a, b) => (a.time !== b.time ? b.time - a.time : b.index - a.index));
    const previous = candidates[0]?.entry || null;
    row.status = 'rolled_back';
    if (previous) {
      previous.status = 'active';
      deactivateOtherReleases(section, previous);
    }
    state.scrollTop = $('#editor-scroll')?.scrollTop ?? state.scrollTop;
    markDirty();
    render();
    const label = [row.service, row.version].filter(Boolean).join(' ') || 'Release';
    if (previous) {
      showToast(`Rolled back ${label} → ${previous.version || previous.date || 'previous release'}`);
    } else {
      showToast(`Marked ${label} as rolled back · no previous release found`);
    }
  }

  function copyActiveReleases(section) {
    if (!section) return;
    const active = (section.rows || []).filter(
      (row) => row.type === 'release' && releaseStatusValue(row) === 'active'
    );
    if (!active.length) {
      showToast('No active releases to copy');
      return;
    }
    const text = active
      .map((row) => {
        const build = releaseBuildMeta(row.build);
        const label = [row.service, row.version].filter(Boolean).join(' ') || 'Release';
        const parts = [`${label} (${[build.label, row.env].filter(Boolean).join(' · ')})`];
        if (row.image) parts.push(`image ${row.image}`);
        if (row.server) parts.push(`server ${row.server}${row.region ? ` (${row.region})` : ''}`);
        if (row.url) parts.push(row.url);
        if (row.date) parts.push(row.date);
        if (row.commit) parts.push(`commit ${row.commit}`);
        if (row.by) parts.push(`by ${row.by}`);
        return `- ${parts.join(' · ')}`;
      })
      .join('\n');
    copyText(text, `${active.length} active release${active.length === 1 ? '' : 's'}`);
  }

  function duplicateRow(rowId) {
    const tab = activeTab();
    if (tab.type !== 'smart') return;
    const section = tab.sections.find((entry) => (entry.rows || []).some((row) => row.id === rowId));
    if (!section) return;
    const index = section.rows.findIndex((row) => row.id === rowId);
    if (index === -1) return;
    const copy = D.clone(section.rows[index]);
    copy.id = D.uid('row');
    copy.tags = normalizeTags(copy.tags);
    section.rows.splice(index + 1, 0, copy);
    refreshSectionMeta(section);
    markDirty();
    render();
    showToast('Item duplicated');
  }

  function duplicateSectionById(sectionId) {
    const tab = activeTab();
    if (tab.type !== 'smart') return;
    const index = tab.sections.findIndex((entry) => entry.id === sectionId);
    if (index === -1) return;
    const source = tab.sections[index];
    const copy = D.clone(source);
    copy.id = D.uid('sec');
    copy.title = `${source.title} copy`;
    copy.tags = normalizeTags(copy.tags);
    copy.rows = (copy.rows || []).map((row) => ({
      ...row,
      id: D.uid('row'),
      tags: normalizeTags(row.tags),
    }));
    if (copy.api) {
      copy.api = { ...copy.api, headers: (copy.api.headers || []).map((header) => ({ ...header })) };
    }
    if (Array.isArray(copy.requests)) {
      copy.requests = copy.requests.map((request) => ({
        ...request,
        id: D.uid('api'),
        headers: (request.headers || []).map((header) => ({ ...header })),
      }));
      copy.activeRequestId = copy.requests[0]?.id || '';
    }
    tab.sections.splice(index + 1, 0, copy);
    markDirty();
    render();
    showToast(`Duplicated section: ${source.title}`);
  }

  function deleteRow(rowId) {
    const tab = activeTab();
    if (tab.type !== 'smart') return;
    const section = tab.sections.find((entry) => (entry.rows || []).some((row) => row.id === rowId));
    if (!section) return;
    const row = section.rows.find((entry) => entry.id === rowId);
    if (!row) return;

    withConfirm('Delete item?', `Remove “${rowLabel(row)}” from ${section.title}?`, () => {
      section.rows = section.rows.filter((entry) => entry.id !== rowId);
      refreshSectionMeta(section);
      markDirty();
      render();
      showToast('Item deleted');
    });
  }

  function deleteSectionById(sectionId) {
    const tab = activeTab();
    if (tab.type !== 'smart') return;
    const index = tab.sections.findIndex((section) => section.id === sectionId);
    if (index === -1) return;
    const section = tab.sections[index];

    withConfirm('Delete section?', `Remove “${section.title}” and everything inside it?`, () => {
      tab.sections.splice(index, 1);
      if (!tab.sections.length) {
        tab.sections.push({
          id: D.uid('sec'),
          kind: 'note',
          title: 'Untitled',
          icon: 'description',
          headingSize: 'lg',
          meta: '',
          badge: null,
          controls: null,
          rows: [],
        });
      }
      markDirty();
      render();
      showToast(`Deleted section: ${section.title}`);
    });
  }

  function openTabMenu(tabId, x, y) {
    const tab = state.workspace.tabs.find((entry) => entry.id === tabId);
    if (!tab) return;
    const index = state.workspace.tabs.findIndex((entry) => entry.id === tabId);
    const isSettings = tab.type === 'settings';
    const isFixed = isSettings || tab.type === 'env';
    const items = [
      { action: 'menu-close', icon: 'close', label: 'Close' },
      {
        action: 'menu-close-others',
        icon: 'close',
        label: 'Close others',
        disabled: state.workspace.tabs.length < 2,
      },
      {
        action: 'menu-close-right',
        icon: 'close',
        label: 'Close to the right',
        disabled: index >= state.workspace.tabs.length - 1,
      },
      { separator: true },
      ...(desktop?.detachTab && state.windowMode === 'main'
        ? [
            {
              action: 'menu-detach-tab',
              icon: 'open_in_new',
              label: state.detachedTabs.has(tabId) ? 'Show in new window' : 'Move tab to new window',
            },
          ]
        : []),
      { action: 'menu-duplicate', icon: 'content_copy', label: 'Duplicate', disabled: isFixed },
      { action: 'menu-rename', icon: 'edit', label: 'Rename…', disabled: isFixed },
      { action: 'menu-export', icon: 'save', label: 'Export note…', disabled: isFixed },
      { separator: true },
      { action: 'menu-delete', icon: 'delete', label: isFixed ? 'Close file…' : 'Delete note…', danger: true },
    ];

    const menu = $('#tab-menu');
    menu.innerHTML = items
      .map((item) => {
        if (item.separator) return '<div class="my-1 border-t border-menu-border"></div>';
        return `<button type="button" role="menuitem" data-action="${item.action}" data-tab-id="${esc(tabId)}" ${
          item.disabled ? 'disabled' : ''
        } class="w-full flex items-center gap-gutter-sm px-gutter-md py-1.5 font-label text-label-lg text-left ${
          item.danger
            ? 'text-error hover:bg-error-container hover:text-on-error-container'
            : 'text-menu-text hover:bg-menu-hover-bg hover:text-menu-hover-text'
        } disabled:opacity-40 disabled:cursor-not-allowed">
          ${ICON(item.icon, 16, item.danger ? '' : 'text-icon')}<span>${esc(item.label)}</span>
        </button>`;
      })
      .join('');

    menu.classList.remove('hidden');
    const rect = menu.getBoundingClientRect();
    const left = Math.max(8, Math.min(x, window.innerWidth - rect.width - 8));
    const top = Math.max(8, Math.min(y, window.innerHeight - rect.height - 8));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    state.tabMenuTabId = tabId;
  }

  function closeTabMenu() {
    const menu = $('#tab-menu');
    if (menu) menu.classList.add('hidden');
    state.tabMenuTabId = null;
  }

  function switchTab(tabId) {
    if (state.workspace.activeTabId === tabId) return;
    if (state.formatDraft?.tabId === state.workspace.activeTabId) {
      showToast('Save or Undo the formatted preview first');
      return;
    }
    if (state.workspace.view === 'raw') rememberRawNote(state.workspace.activeTabId);
    state.workspace.activeTabId = tabId;
    state.workspace.view = state.rawNotes.has(tabId) ? 'raw' : 'smart';
    state.ui.filter = 'all';
    state.ui.envFilter = 'all';
    state.ui.snippetTags = {};
    state.ui.releaseFilters = {};
    state.ui.apiCollection = {};
    state.ui.apiCollectionForm = null;
    state.ui.libLang = 'all';
    state.ui.envFormSectionId = null;
    state.ui.envSearch = '';
    state.ui.rawMarkdownPreview = false;
    state.scrollTop = 0;
    markDirty();
    render({ resetScroll: true });
  }

  function toggleRawView() {
    const tab = activeTab();
    if (tab.type !== 'smart') return;
    const enteringRaw = state.workspace.view !== 'raw';
    if (!enteringRaw && state.formatDraft?.tabId === tab.id) {
      showToast('Save or Undo the formatted preview first');
      return;
    }
    if (enteringRaw) D.syncTabRawText(tab);
    state.workspace.view = enteringRaw ? 'raw' : 'smart';
    state.ui.rawMarkdownPreview = false;
    if (enteringRaw) rememberRawNote(tab.id);
    else forgetRawNote(tab.id);
    state.scrollTop = 0;
    state.pendingFocus = enteringRaw ? '#raw-editor-textarea' : null;
    markDirty({ syncRaw: false });
    render({ resetScroll: true });
    if (enteringRaw) $('#raw-editor-textarea')?.focus();
  }

  function toggleSectionView(sectionId) {
    const section = findSection(sectionId);
    if (!section) return;
    section.view = sectionView(section) === 'raw' ? 'gui' : 'raw';
    state.scrollTop = $('#editor-scroll')?.scrollTop ?? state.scrollTop;
    markDirty();
    render();
  }

  function toggleSectionMarkdown(sectionId) {
    const section = findSection(sectionId);
    if (!section || section.kind !== 'note') return;
    if (section.viewMode === 'markdown') {
      section.viewMode = 'gui';
    } else {
      section.viewMode = 'markdown';
      if (typeof D.normalizeMarkdownSection === 'function') D.normalizeMarkdownSection(section);
    }
    if (section.view === 'raw') section.view = 'gui';
    state.ui.rawMarkdownPreview = false;
    state.scrollTop = $('#editor-scroll')?.scrollTop ?? state.scrollTop;
    markDirty();
    render();
    showToast(
      section.viewMode === 'markdown'
        ? 'Markdown view on — this section is one document'
        : 'Markdown view off — back to note rows'
    );
  }

  function applySectionRaw(sectionId) {
    const tab = activeTab();
    if (tab.type !== 'smart') return;
    const section = tab.sections.find((entry) => entry.id === sectionId);
    const textarea = document.querySelector(`[data-section-raw="${sectionId}"]`);
    if (!section || !textarea) return;
    const parsed = D.parseRawNote(tab.title, textarea.value);
    const next = parsed[0];
    if (!next) {
      showToast('Could not parse that text');
      return;
    }
    section.title = next.title || section.title;
    section.kind = next.kind || section.kind;
    section.icon = next.icon || section.icon;
    section.headingSize = next.headingSize || section.headingSize;
    section.tags = normalizeTags(next.tags);
    section.controls = controlsForKind(section.kind);
    if (section.kind === 'note' && next.viewMode === 'markdown') section.viewMode = 'markdown';
    else if (section.viewMode === 'markdown' && section.kind !== 'note') section.viewMode = 'gui';
    section.rows = next.rows || [];
    section.requests = next.requests || [];
    section.collections = next.collections || [];
    section.activeRequestId = next.activeRequestId || '';
    section.api = next.api || null;
    if (typeof D.normalizeMarkdownSection === 'function') D.normalizeMarkdownSection(section);
    refreshSectionMeta(section);
    section.view = 'gui';
    markDirty();
    render();
    showToast(isMarkdownSection(section) ? 'Markdown section saved as one document' : 'Section rebuilt from raw text');
  }

  function envRowsForExport(tab) {
    if (!tab || tab.type !== 'smart') return [];
    const rows = [];
    for (const section of tab.sections) {
      if (section.controls !== 'env' && section.kind !== 'env') continue;
      for (const row of section.rows || []) {
        if (row.type !== 'env') continue;
        if (state.ui.envFilter !== 'all' && row.scope !== state.ui.envFilter) continue;
        rows.push(row);
      }
    }
    return rows;
  }

  function openEnvExportModal() {
    const rows = envRowsForExport(activeTab());
    if (!rows.length) {
      showToast('No environment variables to export');
      return;
    }
    const content = ['# Example environment variables', ...rows.map((row) => `${row.key}=${row.value}`)].join('\n');
    const modal = $('#env-export-modal');
    $('#env-export-preview').value = content;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }

  function closeEnvExportModal() {
    const modal = $('#env-export-modal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }

  function addEnvVariable(sectionId) {
    const tab = activeTab();
    if (tab.type !== 'smart') return;
    const target =
      tab.sections.find((section) => section.id === sectionId && section.controls === 'env') ||
      tab.sections.find((section) => section.controls === 'env' || section.kind === 'env');
    if (!target) return;

    const sectionEl = document.getElementById(`sec-${target.id}`);
    const keyInput = sectionEl ? sectionEl.querySelector('[data-env-new-key]') : null;
    const valueInput = sectionEl ? sectionEl.querySelector('[data-env-new-val]') : null;
    const scopeInput = sectionEl ? sectionEl.querySelector('[data-env-new-scope]') : null;
    if (!keyInput || !valueInput) return;

    const key = (keyInput.value || '').trim().toUpperCase();
    const value = (valueInput.value || '').trim();
    const scope = scopeInput?.value === 'PROD' ? 'PROD' : 'STAGING';
    if (!key || !value) {
      showToast('Enter both a key and a value');
      return;
    }

    target.rows.push({ id: D.uid('row'), type: 'env', key, value, scope });
    target.meta = D.metaForKind('env', target.rows.length);
    state.ui.envFormSectionId = null;
    markDirty();
    render();
    showToast(`Added variable ${key} to ${target.title}`);
  }

  function cleanFormattedMarkdown(text) {
    let value = String(text || '').trim();
    const wrapped = value.match(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n```$/i);
    if (wrapped) value = wrapped[1].trim();
    return value;
  }

  function commitFormatDraft() {
    const tab = activeTab();
    if (!tab || tab.type !== 'smart') return false;
    if (state.formatDraft?.tabId !== tab.id) return false;
    tab.rawText = state.formatDraft.text;
    state.formatDraft = null;
    markDirty();
    return true;
  }

  function undoFormatDraft() {
    const tab = activeTab();
    if (!tab || state.formatDraft?.tabId !== tab.id) return;
    state.formatDraft = null;
    render({ resetScroll: false });
    showToast('Formatting undone');
  }

  async function formatRawNote() {
    const tab = activeTab();
    if (!tab || tab.type !== 'smart' || state.formatting) return;
    const draft = state.formatDraft?.tabId === tab.id ? state.formatDraft : null;
    const source = draft ? draft.text : tab.rawText || '';
    if (!source.trim()) {
      showToast('Nothing to format');
      return;
    }

    const before = draft ? draft.before : tab.rawText || '';
    state.formatting = true;
    render({ resetScroll: false });
    try {
      let formatted = '';
      let method = 'built-in';
      if (state.workspace.settings?.ollamaEnabled) {
        if (desktop?.ollamaFormat) {
          const result = await desktop.ollamaFormat({
            url: state.workspace.settings.ollamaUrl,
            model: state.workspace.settings.ollamaModel,
            prompt: D.buildOllamaPrompt(tab.title, source),
          });
          if (result?.ok && result.text) {
            formatted = cleanFormattedMarkdown(result.text);
            method = 'ollama';
          } else {
            showToast(`Ollama failed: ${result?.error || 'unknown error'} — using built-in formatter`);
          }
        } else {
          showToast('Ollama is available in the desktop app — using built-in formatter');
        }
      }
      if (!formatted) {
        formatted = D.formatPlainNote(tab.title, source).text;
      } else {
        formatted = D.formatPlainNote(tab.title, formatted).text;
      }
      if (!formatted.trim()) {
        showToast('Could not format this note');
        return;
      }
      if (state.workspace.activeTabId !== tab.id) return;
      state.formatDraft = { tabId: tab.id, before, text: formatted };
      showToast(
        method === 'ollama'
          ? 'Ollama formatted a preview — Save or Undo'
          : 'Formatted preview — Save or Undo'
      );
    } catch (error) {
      showToast(error?.message || 'Could not format this note');
    } finally {
      state.formatting = false;
      render({ resetScroll: false });
    }
  }

  function rebuildRawView() {
    const tab = activeTab();
    if (tab.type !== 'smart') return;
    const draft = state.formatDraft?.tabId === tab.id ? state.formatDraft : null;
    const source = draft ? draft.text : tab.rawText || '';
    withConfirm(
      'Rebuild smart view?',
      'This replaces the current sections of this note with the content parsed from the raw text.',
      () => {
        tab.rawText = source;
        state.formatDraft = null;
        tab.sections = D.parseRawNote(tab.title, source);
        state.workspace.view = 'smart';
        state.ui.rawMarkdownPreview = false;
        forgetRawNote(tab.id);
        state.ui.filter = 'all';
        markDirty({ syncRaw: false });
        render({ resetScroll: true });
        showToast(`Rebuilt ${tab.sections.length} sections`);
      },
      'Rebuild'
    );
  }

  function handleMenuCommand(command) {
    switch (command) {
      case 'new-note':
        createUntitledNoteTab();
        break;
      case 'save-workspace':
        saveNow(true);
        break;
      case 'export-env':
        openEnvExportModal();
        break;
      case 'toggle-raw':
        toggleRawView();
        break;
      case 'focus-search': {
        const input = $('#global-search');
        input.focus();
        input.select();
        break;
      }
      case 'open-settings':
        openSettings();
        break;
      case 'export-note':
        exportTab(state.workspace.activeTabId);
        break;
      case 'check-updates':
        openSettings();
        setTimeout(() => checkForUpdates(), 80);
        break;
      default:
        break;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Events                                                             */
  /* ------------------------------------------------------------------ */

  function onClick(event) {
    const target = event.target.closest('[data-action]');
    if (!target) return;

    if (target.tagName === 'INPUT' && target.type === 'checkbox') return;

    const action = target.dataset.action;

    switch (action) {
      case 'select-tab': {
        event.preventDefault();
        switchTab(target.dataset.tabId);
        break;
      }
      case 'close-tab': {
        event.preventDefault();
        event.stopPropagation();
        closeTab(target.dataset.tabId);
        break;
      }
      case 'delete-row':
        deleteRow(target.dataset.rowId);
        break;
      case 'delete-section':
        deleteSectionById(target.dataset.sectionId);
        break;
      case 'edit-row':
        openEditRow(target.dataset.rowId);
        break;
      case 'edit-section':
        openEditSection(target.dataset.sectionId);
        break;
      case 'section-settings':
        openEditSection(target.dataset.sectionId, 'settings');
        break;
      case 'new-section':
        openNewSection();
        break;
      case 'add-row':
        openNewRow(target.dataset.sectionId);
        break;
      case 'release-add':
        openNewRow(target.dataset.sectionId);
        break;
      case 'release-activate': {
        const section = findSection(target.closest('.smart-block')?.dataset.sectionId);
        const row = section?.rows?.find((entry) => entry.id === target.dataset.rowId);
        if (section && row) activateRelease(section, row);
        break;
      }
      case 'release-rollback': {
        const section = findSection(target.closest('.smart-block')?.dataset.sectionId);
        const row = section?.rows?.find((entry) => entry.id === target.dataset.rowId);
        if (section && row) rollbackRelease(section, row);
        break;
      }
      case 'release-copy-active':
        copyActiveReleases(findSection(target.dataset.sectionId));
        break;
      case 'duplicate-row':
        duplicateRow(target.dataset.rowId);
        break;
      case 'duplicate-section':
        duplicateSectionById(target.dataset.sectionId);
        break;
      case 'toggle-section-view':
        toggleSectionView(target.dataset.sectionId);
        break;
      case 'toggle-section-markdown':
        toggleSectionMarkdown(target.dataset.sectionId);
        break;
      case 'toggle-section-collapse': {
        const section = findSection(target.dataset.sectionId);
        if (!section) break;
        section.collapsed = !section.collapsed;
        state.scrollTop = $('#editor-scroll')?.scrollTop ?? state.scrollTop;
        markDirty();
        render();
        break;
      }
      case 'open-floating-section': {
        const sectionId = target.dataset.sectionId;
        if (!desktop?.openFloatingSection) {
          showToast('Floating windows are available in the desktop app');
          break;
        }
        desktop.openFloatingSection(sectionId, activeTab()?.id || '');
        showToast('Opened floating section window');
        break;
      }
      case 'floating-minimize':
        desktop?.floatingMinimize?.();
        break;
      case 'floating-restore':
        desktop?.floatingRestore?.();
        break;
      case 'floating-pin-edge':
        desktop?.floatingPinEdge?.(target.dataset.edge || 'left');
        break;
      case 'floating-close':
        desktop?.floatingClose?.();
        break;
      case 'collapse-all-sections': {
        const tab = activeTab();
        if (tab.type !== 'smart') break;
        const allCollapsed = (tab.sections || []).every((section) => section.collapsed);
        for (const section of tab.sections || []) section.collapsed = !allCollapsed;
        state.scrollTop = $('#editor-scroll')?.scrollTop ?? state.scrollTop;
        markDirty();
        render();
        showToast(allCollapsed ? 'All sections expanded' : 'All sections collapsed');
        break;
      }
      case 'scroll-editor-top': {
        const scroller = $('#editor-scroll');
        if (scroller) scroller.scrollTo({ top: 0, behavior: 'smooth' });
        break;
      }
      case 'scroll-editor-bottom': {
        const scroller = $('#editor-scroll');
        if (scroller) scroller.scrollTo({ top: scroller.scrollHeight, behavior: 'smooth' });
        break;
      }
      case 'apply-section-raw':
        applySectionRaw(target.dataset.sectionId);
        break;
      case 'toggle-raw-meta':
        state.ui.hideRawMeta = !state.ui.hideRawMeta;
        state.workspace.settings.hideRawMeta = state.ui.hideRawMeta;
        state.scrollTop = $('#editor-scroll')?.scrollTop ?? state.scrollTop;
        markDirty();
        render();
        showToast(state.ui.hideRawMeta ? 'GUI metadata hidden' : 'GUI metadata shown');
        break;
      case 'toggle-raw-highlight':
        state.ui.rawHighlighting = !rawHighlightingEnabled();
        state.workspace.settings.rawHighlighting = state.ui.rawHighlighting;
        state.scrollTop = $('#editor-scroll')?.scrollTop ?? state.scrollTop;
        markDirty();
        render();
        showToast(state.ui.rawHighlighting ? 'Syntax highlighting on' : 'Syntax highlighting off');
        break;
      case 'toggle-shortcuts':
        state.ui.shortcutsOpen = !state.ui.shortcutsOpen;
        state.scrollTop = $('#editor-scroll')?.scrollTop ?? state.scrollTop;
        render();
        break;
      case 'close-edit':
        closeEditModal();
        break;
      case 'save-edit':
        saveEdit();
        break;
      case 'edit-tag-add':
        addEditTag();
        break;
      case 'edit-tag-remove':
        removeEditTag(target.dataset.index);
        break;
      case 'edit-tag-color':
        $('#edit-tag-color').value = target.dataset.color || 'neutral';
        updateTagColorSwatches();
        break;
      case 'icon-picker-toggle': {
        const picker = target.closest('.icon-picker');
        if (!picker) break;
        const menu = picker.querySelector('[data-icon-picker-menu]');
        if (menu && !menu.classList.contains('hidden')) {
          closeIconPickerMenus();
          break;
        }
        openIconPickerMenu(picker);
        break;
      }
      case 'icon-picker-choose': {
        const picker = target.closest('.icon-picker');
        if (!picker) break;
        const input = picker.querySelector('input[type="hidden"]');
        const value = target.dataset.value || '';
        if (input) input.value = value;
        refreshIconPicker(picker, value);
        closeIconPickerMenus();
        if (picker.dataset.picker === 'tag-icon') updateTagComposerPreview();
        break;
      }
      case 'edit-choice': {
        const key = target.dataset.choiceField;
        const input = $(`#edit-fields input[data-edit-field="${key}"]`);
        if (!input) break;
        const previousChoice = input.value;
        const nextChoice = target.dataset.choiceValue;
        input.value = nextChoice;
        $$(`#edit-fields [data-choice-field="${key}"]`).forEach((button) => {
          const active = button.dataset.choiceValue === nextChoice;
          button.classList.toggle('is-active', active);
          button.setAttribute('aria-pressed', String(active));
        });
        if (key === 'kind') {
          const iconSelect = $('#edit-fields [data-edit-field="icon"]');
          const storedKind =
            state.edit?.type === 'section' ? findSection(state.edit.sectionId)?.kind || 'note' : 'note';
          if (
            iconSelect &&
            (!iconSelect.value ||
              iconSelect.value === defaultIconForKind(previousChoice) ||
              iconSelect.value === defaultIconForKind(storedKind))
          ) {
            iconSelect.value = defaultIconForKind(nextChoice);
            updateEditIconPreview();
          }
        }
        break;
      }
      case 'open-theme-picker':
        openThemePicker();
        break;
      case 'open-syntax-theme-picker':
        openThemePicker();
        break;
      case 'close-theme-picker':
        closeThemePicker();
        break;
      case 'syntax-theme-select': {
        const syntaxThemeId = target.dataset.themeId;
        if (!syntaxThemeId || !THEMES) break;
        state.workspace.settings.syntaxThemeId = syntaxThemeId.toLowerCase() === 'auto' ? 'auto' : syntaxThemeId;
        applyCurrentSyntaxTheme();
        persistThemeCache();
        saveNow(false);
        if (isThemePickerOpen()) closeThemePicker();
        render();
        showToast('Editor theme applied');
        break;
      }
      case 'syntax-theme-new':
        closeThemePicker();
        openSyntaxThemeModal();
        break;
      case 'syntax-theme-import-open':
        closeThemePicker();
        openSyntaxThemeModal('', { importMode: true });
        break;
      case 'syntax-theme-edit':
        closeThemePicker();
        openSyntaxThemeModal(target.dataset.themeId);
        break;
      case 'syntax-theme-delete':
        closeThemePicker();
        deleteCustomSyntaxTheme(target.dataset.themeId);
        break;
      case 'syntax-theme-mode': {
        if (!state.syntaxThemeDraft) break;
        const nextMode = target.dataset.mode === 'light' ? 'light' : 'dark';
        if (state.syntaxThemeDraft.mode !== nextMode) {
          const base = THEMES.buildSyntaxTheme({ mode: nextMode }).colors;
          state.syntaxThemeDraft.colors = { ...base };
        }
        state.syntaxThemeDraft.mode = nextMode;
        syncSyntaxThemeModeButtons();
        renderSyntaxThemeFields();
        renderSyntaxThemePreview();
        break;
      }
      case 'syntax-theme-import-apply':
        importSyntaxThemeJson();
        break;
      case 'syntax-theme-copy-json':
        copySyntaxThemeDraftJson();
        break;
      case 'save-syntax-theme':
        saveSyntaxThemeDraft();
        break;
      case 'close-syntax-theme':
        closeSyntaxThemeModal();
        break;
      case 'theme-select': {
        const themeId = target.dataset.themeId;
        if (!themeId || !THEMES) break;
        state.workspace.settings.themeId = themeId;
        applyCurrentTheme();
        saveNow(false);
        if (isThemePickerOpen()) closeThemePicker();
        render();
        showToast('Theme applied');
        break;
      }
      case 'theme-new':
        closeThemePicker();
        openThemeModal();
        break;
      case 'theme-import-open':
        closeThemePicker();
        openThemeModal('', { importMode: true });
        break;
      case 'theme-edit':
        closeThemePicker();
        openThemeModal(target.dataset.themeId);
        break;
      case 'theme-delete':
        closeThemePicker();
        deleteCustomTheme(target.dataset.themeId);
        break;
      case 'theme-mode':
        if (!state.themeDraft) break;
        if (state.themeDraft.mode !== (target.dataset.mode === 'light' ? 'light' : 'dark')) {
          delete state.themeDraft.roles;
          const keptUi = retainThemeUiOverrides(state.themeDraft.colors);
          if (keptUi) state.themeDraft.colors = keptUi;
          else delete state.themeDraft.colors;
        }
        state.themeDraft.mode = target.dataset.mode === 'light' ? 'light' : 'dark';
        syncThemeModeButtons();
        renderThemePreview();
        break;
      case 'theme-token-reset': {
        if (!state.themeDraft) break;
        const key = target.dataset.token;
        const colors = state.themeDraft.colors;
        const existingKey = themeOverrideKey(colors, key);
        if (existingKey) {
          delete colors[existingKey];
          if (!Object.keys(colors).length) delete state.themeDraft.colors;
        }
        renderThemePreview();
        break;
      }
      case 'theme-reset-colors':
        if (!state.themeDraft) break;
        delete state.themeDraft.colors;
        renderThemePreview();
        showToast('Colour overrides reset to the derived palette');
        break;
      case 'theme-import-apply':
        importThemeJson();
        break;
      case 'theme-copy-json':
        copyThemeDraftJson();
        break;
      case 'save-theme':
        saveThemeDraft();
        break;
      case 'close-theme':
        closeThemeModal();
        break;
      case 'open-settings':
        openSettings();
        break;
      case 'settings-choose-folder':
        chooseSaveFolder();
        break;
      case 'settings-clear-folder':
        clearSaveFolder();
        break;
      case 'settings-open-data':
        openDataFolder();
        break;
      case 'settings-reset-example':
        resetExampleData();
        break;
      case 'settings-test-ollama':
        testOllamaConnection();
        break;
      case 'settings-check-updates':
        checkForUpdates();
        break;
      case 'settings-download-update':
        downloadUpdate();
        break;
      case 'settings-install-update':
        installUpdate();
        break;
      case 'close-rename':
        closeRenameModal();
        break;
      case 'save-rename':
        saveRename();
        break;
      case 'confirm-cancel':
        closeConfirm();
        break;
      case 'confirm-accept': {
        const action = state.confirmAction;
        closeConfirm();
        if (action) action();
        break;
      }
      case 'menu-close':
      case 'menu-close-others':
      case 'menu-close-right':
      case 'menu-detach-tab':
      case 'menu-duplicate':
      case 'menu-rename':
      case 'menu-export':
      case 'menu-delete': {
        const tabId = target.dataset.tabId;
        closeTabMenu();
        if (action === 'menu-close') closeTab(tabId);
        else if (action === 'menu-close-others') closeOtherTabs(tabId);
        else if (action === 'menu-close-right') closeTabsToRight(tabId);
        else if (action === 'menu-duplicate') duplicateTabById(tabId);
        else if (action === 'menu-detach-tab') {
          state.detachedTabs.add(tabId);
          desktop?.detachTab?.(tabId);
          showToast('Opened tab in a new window');
        }
        else if (action === 'menu-rename') openRenameModal(tabId);
        else if (action === 'menu-export') exportTab(tabId);
        else if (action === 'menu-delete') deleteNoteById(tabId);
        break;
      }
      case 'filter-kind': {
        state.ui.filter = target.dataset.filter || 'all';
        // The note-level raw mode is a user choice now; only the filter changes.
        render();
        break;
      }
      case 'toggle-raw': {
        toggleRawView();
        break;
      }
      case 'toggle-raw-markdown': {
        state.ui.rawMarkdownPreview = !state.ui.rawMarkdownPreview;
        state.scrollTop = $('#editor-scroll')?.scrollTop ?? state.scrollTop;
        state.pendingFocus = state.ui.rawMarkdownPreview ? null : '#raw-editor-textarea';
        render({ resetScroll: false });
        break;
      }
      case 'toggle-raw-section': {
        toggleSectionView(target.dataset.sectionId);
        break;
      }
      case 'jump': {
        event.preventDefault();
        const id = target.dataset.target;
        if (!id) break;
        const targetEl = document.getElementById(id);
        let scrollTarget = targetEl;
        if (!targetEl && id.startsWith('lib-card-')) {
          scrollTarget = document.querySelector(`.lib-card[id="${id}"]`);
        }
        if (scrollTarget) {
          scrollTarget.scrollIntoView({ behavior: 'smooth', block: 'start' });
          const nav = target.closest('.outline-nav');
          if (nav) {
            $$('a', nav).forEach((link) => {
              link.classList.toggle('text-menu-active-text', link === target);
              link.classList.toggle('bg-menu-active-bg', link === target);
              link.classList.toggle('font-medium', link === target);
              link.classList.toggle('text-sidebar-muted', link !== target);
            });
          }
        }
        break;
      }
      case 'copy': {
        const label = target.dataset.label || 'value';
        copyText(target.dataset.copy || '', label).then((ok) => {
          if (!ok) return;
          const textSpan = target.querySelector('span:last-child');
          const iconOnly = !textSpan || textSpan.classList.contains('material-symbols-outlined');
          if (iconOnly) {
            const iconEl = target.querySelector('.material-symbols-outlined');
            const originalIcon = iconEl ? iconEl.textContent : '';
            if (iconEl) iconEl.textContent = 'check';
            target.classList.add('bg-copy-active-bg', 'text-copy-active-text', 'border-copy-border');
            setTimeout(() => {
              if (iconEl && originalIcon) iconEl.textContent = originalIcon;
              target.classList.remove('bg-copy-active-bg', 'text-copy-active-text', 'border-copy-border');
            }, 1400);
            return;
          }
          const original = textSpan.textContent;
          textSpan.textContent = 'Copied';
          target.classList.add('bg-copy-active-bg', 'text-copy-active-text', 'border-copy-border');
          setTimeout(() => {
            textSpan.textContent = original;
            target.classList.remove('bg-copy-active-bg', 'text-copy-active-text', 'border-copy-border');
          }, 1400);
        });
        break;
      }
      case 'reveal': {
        const row = target.closest('.secret-row') || target.parentElement;
        const codeEl = row ? row.querySelector('.secret-value') : null;
        if (!codeEl) break;
        const iconEl = target.querySelector('.material-symbols-outlined');
        const revealed = codeEl.dataset.revealed === 'true';
        const secret = codeEl.dataset.secret || '';
        if (revealed) {
          codeEl.textContent = bullets(secret);
          codeEl.dataset.revealed = 'false';
          if (iconEl) iconEl.textContent = 'visibility';
        } else {
          codeEl.textContent = secret;
          codeEl.dataset.revealed = 'true';
          if (iconEl) iconEl.textContent = 'visibility_off';
        }
        break;
      }
      case 'open-link': {
        event.preventDefault();
        openExternal(target.dataset.url || target.getAttribute('href') || '');
        break;
      }
      case 'open-new-note':
        createUntitledNoteTab();
        break;
      case 'open-new-note-dialog':
        openNewNoteModal();
        break;
      case 'workspace-new':
        openWorkspaceDialog('workspace');
        break;
      case 'workspace-edit':
        if (activeWorkspace()) openWorkspaceDialog('workspace', activeWorkspace().id);
        break;
      case 'workspace-delete':
        if (activeWorkspace()) deleteWorkspaceById(activeWorkspace().id);
        break;
      case 'project-new':
        openWorkspaceDialog('project');
        break;
      case 'project-edit':
        openWorkspaceDialog('project', target.dataset.projectId);
        break;
      case 'project-delete':
        deleteProjectById(target.dataset.projectId);
        break;
      case 'select-project':
        selectProject(target.dataset.projectId);
        break;
      case 'open-project-env':
        openEnvForProject(target.dataset.projectId);
        break;
      case 'close-workspace':
        closeWorkspaceDialog();
        break;
      case 'save-workspace':
        saveWorkspaceDialog();
        break;
      case 'workspace-pick-env':
        pickWorkspaceEnvFile();
        break;
      case 'env-choose-file':
        chooseEnvFile(activeProject());
        break;
      case 'env-refresh':
        refreshEnvFile();
        break;
      case 'env-open-file':
        openEnvFileExternally();
        break;
      case 'env-save-file':
        saveEnvFile();
        break;
      case 'env-project-settings':
        if (activeProject()) openWorkspaceDialog('project', activeProject().id);
        break;
      case 'env-add-entry':
        addEnvEntry();
        break;
      case 'env-toggle-comment':
        toggleEnvComment(target.dataset.envLineId);
        break;
      case 'env-delete-line':
        deleteEnvLine(target.dataset.envLineId);
        break;
      case 'env-copy-entry':
        copyEnvEntry(target.dataset.envLineId);
        break;
      case 'env-select-all': {
        const env = envForProject(activeProject());
        if (!env) break;
        env.selected = new Set(env.lines.filter((line) => line.kind === 'entry').map((line) => line.id));
        updateEnvSelectionUi(env);
        break;
      }
      case 'env-clear-selection': {
        const env = envForProject(activeProject());
        if (!env) break;
        env.selected.clear();
        updateEnvSelectionUi(env);
        break;
      }
      case 'env-copy-selected':
        copyEnvSelection();
        break;
      case 'env-copy-all': {
        const env = envForProject(activeProject());
        if (!env) break;
        copyText(D.serializeEnvText(env), 'environment file');
        break;
      }
      case 'close-new-note':
        closeNewNoteModal();
        break;
      case 'create-note':
        createNoteFromModal();
        break;
      case 'env-filter':
        state.ui.envFilter = target.dataset.envFilter || 'all';
        render();
        break;
      case 'snippet-tag': {
        const sectionId = target.dataset.sectionId;
        state.ui.snippetTags[sectionId] = target.dataset.snippetTag || 'all';
        render();
        break;
      }
      case 'lib-lang':
        state.ui.libLang = target.dataset.libLang || 'all';
        render();
        break;
      case 'env-add-toggle': {
        const sectionId = target.dataset.sectionId;
        const isOpen = state.ui.envFormSectionId === sectionId;
        state.ui.envFormSectionId = isOpen ? null : sectionId;
        if (!isOpen) state.pendingFocus = '[data-env-new-key]';
        render();
        break;
      }
      case 'env-save':
        addEnvVariable(target.dataset.sectionId);
        break;
      case 'env-export':
        openEnvExportModal();
        break;
      case 'close-env-export':
        closeEnvExportModal();
        break;
      case 'env-copy-export':
        copyText($('#env-export-preview').value, '.env file contents').then(() => closeEnvExportModal());
        break;
      case 'env-save-file': {
        const content = $('#env-export-preview').value;
        const defaultDir = state.workspace.settings.defaultSaveDir;
        if (desktop?.saveFile) {
          desktop
            .saveFile({
              title: 'Export .env',
              fileName: '.env',
              defaultDir,
              content,
              filters: [
                { name: 'Environment file', extensions: ['env', 'txt'] },
                { name: 'All files', extensions: ['*'] },
              ],
            })
            .then((result) => {
              if (result && !result.canceled) {
                showToast(`Saved ${result.filePath}`);
                closeEnvExportModal();
              }
            })
            .catch(() => showToast('Could not save the .env file'));
        } else {
          downloadText(content, 'example.env');
          showToast('Downloaded example.env');
        }
        break;
      }
      case 'api-send': {
        const section = findSection(target.dataset.sectionId);
        if (section) sendApiRequest(section);
        break;
      }
      case 'api-add':
        addApiRequest(target.dataset.sectionId);
        break;
      case 'api-collection-select':
        selectApiCollection(target.dataset.sectionId, target.dataset.collection);
        break;
      case 'api-collection-new':
        openApiCollectionForm(target.dataset.sectionId, 'new');
        break;
      case 'api-collection-rename':
        openApiCollectionForm(target.dataset.sectionId, 'rename', target.dataset.collection);
        break;
      case 'api-collection-remove':
        removeApiCollection(target.dataset.sectionId, target.dataset.collection);
        break;
      case 'api-collection-save':
        saveApiCollection(target.dataset.sectionId);
        break;
      case 'api-collection-cancel':
        state.ui.apiCollectionForm = null;
        render();
        break;
      case 'api-body-type': {
        const section = findSection(target.dataset.sectionId);
        if (!section) break;
        const request = readApiInputs(section) || activeApiRequest(section);
        request.bodyType = ['json', 'text', 'form'].includes(target.dataset.bodyType)
          ? target.dataset.bodyType
          : 'json';
        markDirty();
        render();
        break;
      }
      case 'api-select':
        selectApiRequest(target.dataset.sectionId, target.dataset.requestId);
        break;
      case 'api-remove':
        removeApiRequest(target.dataset.sectionId, target.dataset.requestId);
        break;
      case 'api-add-header': {
        const section = findSection(target.dataset.sectionId);
        if (!section) break;
        const request = activeApiRequest(section);
        if (!Array.isArray(request.headers)) request.headers = [];
        readApiInputs(section);
        request.headers.push({ key: '', value: '' });
        state.pendingFocus = `[data-api-header-index="${request.headers.length - 1}"][data-api-header-field="key"]`;
        markDirty();
        render();
        break;
      }
      case 'api-del-header': {
        const section = findSection(target.dataset.sectionId);
        if (!section) break;
        const request = activeApiRequest(section);
        readApiInputs(section);
        request.headers.splice(Number(target.dataset.index), 1);
        markDirty();
        render();
        break;
      }
      case 'api-copy-curl': {
        const section = findSection(target.dataset.sectionId);
        if (!section) break;
        const request = readApiInputs(section) || activeApiRequest(section);
        copyText(buildCurl(request), 'API cURL command');
        break;
      }
      case 'api-copy-json': {
        const section = findSection(target.dataset.sectionId);
        if (!section) break;
        const request = activeApiRequest(section);
        const runtime = state.apiRuntime.get(request.id);
        let text = runtime?.rawBody;
        if (!text) {
          const sectionEl = document.getElementById(`sec-${section.id}`);
          text = sectionEl ? $('[data-api-body]', sectionEl)?.textContent || '' : '';
        }
        copyText(text, 'JSON response');
        break;
      }
      case 'rebuild-raw':
        rebuildRawView();
        break;
      case 'format-raw':
        formatRawNote();
        break;
      case 'undo-format':
        undoFormatDraft();
        break;
      case 'save-raw':
        if (commitFormatDraft()) {
          showToast('Formatted note saved');
          render({ resetScroll: false });
        }
        saveNow(true);
        break;
      case 'win-min':
        desktop?.minimize();
        break;
      case 'win-max':
        desktop?.toggleMaximize();
        break;
      case 'win-close':
        desktop?.close();
        break;
      default:
        break;
    }
  }

  function onChange(event) {
    const rawLanguageSelect = event.target.closest?.('select[data-raw-language]');
    if (rawLanguageSelect) {
      const value = String(rawLanguageSelect.value || 'auto').toLowerCase();
      state.ui.rawEditorLanguage = value;
      state.workspace.settings.rawEditorLanguage = value;
      state.scrollTop = $('#editor-scroll')?.scrollTop ?? state.scrollTop;
      markDirty();
      render();
      const label = rawLanguageOptions().find((option) => option.id === value)?.label || 'Auto-detect';
      showToast(value === 'auto' ? 'Language: auto-detect' : `Language: ${label}`);
      document.querySelector('.raw-editor-input')?.focus({ preventScroll: true });
      return;
    }

    const workspaceSelect = event.target.closest('#workspace-select');
    if (workspaceSelect) {
      selectWorkspace(workspaceSelect.value);
      return;
    }

    const releaseFilterSelect = event.target.closest('select[data-release-filter]');
    if (releaseFilterSelect) {
      const sectionId = releaseFilterSelect.dataset.sectionId;
      const field = releaseFilterSelect.dataset.releaseFilter;
      if (sectionId && (field === 'service' || field === 'status')) {
        const current = state.ui.releaseFilters[sectionId] || { service: 'all', status: 'all' };
        state.ui.releaseFilters = {
          ...state.ui.releaseFilters,
          [sectionId]: { ...current, [field]: releaseFilterSelect.value || 'all' },
        };
        applyVisibility();
      }
      return;
    }

    if (event.target.id === 'env-file-input') {
      const file = event.target.files?.[0];
      if (file) loadEnvFromBrowserFile(file);
      return;
    }

    const envSelect = event.target.closest('input[data-action="env-select"]');
    if (envSelect) {
      const env = envForProject(activeProject());
      if (!env) return;
      const lineId = envSelect.dataset.envLineId;
      if (envSelect.checked) env.selected.add(lineId);
      else env.selected.delete(lineId);
      updateEnvSelectionUi(env);
      return;
    }

    const setting = event.target.closest('input[data-setting]');
    if (setting) {
      const key = setting.dataset.setting;
      if (key === 'confirmDelete' || key === 'reopenLastNote' || key === 'ollamaEnabled') {
        state.workspace.settings[key] = setting.checked;
        markDirty();
        showToast('Settings saved');
      }
      return;
    }

    const apiCollectionSelect = event.target.closest?.('select[data-api-collection]');
    if (apiCollectionSelect) {
      const section = findSection(apiCollectionSelect.closest('.smart-block')?.dataset.sectionId);
      if (!section) return;
      if (apiCollectionSelect.value === '__new__') {
        const request = readApiInputs(section) || activeApiRequest(section);
        state.ui.apiCollectionForm = {
          sectionId: section.id,
          mode: 'new',
          value: '',
          assignRequestId: request?.id || '',
        };
        state.pendingFocus = `#sec-${section.id} [data-api-collection-input]`;
        render();
        return;
      }
      readApiInputs(section);
      const moved = activeApiRequest(section);
      const filter = state.ui.apiCollection?.[section.id];
      if (filter && filter !== 'all' && moved && apiCollectionKey(filter) !== apiCollectionKey(moved.collection)) {
        state.ui.apiCollection = { ...(state.ui.apiCollection || {}), [section.id]: moved.collection };
      }
      markDirty();
      render();
      return;
    }

    const checkbox = event.target.closest('input[data-action="qa-toggle"]');
    if (!checkbox) {
      // Changing the HTTP method toggles the Body editor (GET/HEAD have none).
      if (event.target.matches?.('[data-api-method]')) {
        const section = findSection(event.target.closest('.smart-block')?.dataset.sectionId);
        if (!section) return;
        readApiInputs(section);
        markDirty();
        render();
        document.getElementById(`sec-${section.id}`)?.querySelector('[data-api-method]')?.focus();
      }
      return;
    }
    const tab = activeTab();
    if (tab.type !== 'smart') return;
    const row = tab.sections.flatMap((section) => section.rows || []).find((entry) => entry.id === checkbox.dataset.rowId);
    if (!row) return;
    row.done = checkbox.checked;
    const text = checkbox.parentElement.querySelector('.qa-text');
    if (text) {
      text.classList.toggle('line-through', row.done);
      text.classList.toggle('opacity-60', row.done);
    }
    markDirty();
    if (row.done) showToast('Marked QA task complete');
  }

  // Pasting a cURL command into the API URL box fills method, URL, headers and body.
  function onPaste(event) {
    const target = event.target;
    if (!target.matches?.('[data-api-url]')) return;
    const text = (event.clipboardData || window.clipboardData)?.getData('text') || '';
    if (!/\bcurl\b/i.test(text)) return;
    const parsed = D.parseCurlCommand(text);
    if (!parsed) return;
    event.preventDefault();
    const section = findSection(target.closest('.smart-block')?.dataset.sectionId);
    if (!section) return;
    const request = readApiInputs(section) || activeApiRequest(section);
    request.method = parsed.method;
    request.url = parsed.url;
    request.headers = (parsed.headers || []).map((header) => ({ key: header.key, value: header.value }));
    request.body = parsed.body || '';
    request.bodyType = parsed.bodyType || 'json';
    markDirty();
    render();
    const cleaned = parsed.removedHeaderCount
      ? ` · removed ${parsed.removedHeaderCount} browser header${parsed.removedHeaderCount === 1 ? '' : 's'}`
      : '';
    showToast(`Imported cURL: ${request.method} ${request.url}${cleaned}`);
  }

  // Keeps the painted metadata layer (and line numbers) aligned with the
  // textarea's live value while typing or running editor commands.
  function syncRawHighlight(textarea) {
    const host = textarea.closest('.raw-editor');
    const layer = host ? host.querySelector('.raw-editor-highlight') : null;
    if (!layer) return;
    const lines = rawLines(textarea.value, state.ui.hideRawMeta);
    const sectionId = textarea.dataset.sectionRaw;
    const section = sectionId ? findSection(sectionId) : null;
    const value = lines.map((entry) => entry.line).join('\n');
    const language = rawEditorLanguageFor(section, value);
    layer.dataset.rawLanguage = language;
    layer.innerHTML = rawHighlightHtml(lines, { language, highlighting: rawHighlightingEnabled() });
    const gutter = host.closest('.grid')?.querySelector('[data-raw-gutter]');
    if (gutter) {
      const start = Number(gutter.dataset.lineStart) || 1;
      gutter.innerHTML = lines.map((_, index) => `<span>${start + index}</span>`).join('');
    }
  }

  function onInput(event) {
    const target = event.target;

    // Per-section raw editor: buffer the text; Apply rebuilds the section.
    if (target.matches('[data-section-raw]')) {
      syncRawHighlight(target);
      return;
    }

    const settingText = target.closest('[data-setting-text]');
    if (settingText) {
      const key = settingText.dataset.settingText;
      if (key === 'ollamaUrl' || key === 'ollamaModel') {
        state.workspace.settings[key] = settingText.value;
        markDirty();
      }
      return;
    }

    if (target.closest('#theme-modal') && state.themeDraft && THEMES) {
      if (target.id === 'theme-name') {
        state.themeDraft.name = target.value;
        renderThemePreview();
        return;
      }
      if (target.matches('[data-theme-color]')) {
        const index = Number(target.dataset.themeColor);
        const hex = THEMES.normalizeHex(target.value);
        if (hex) state.themeDraft.palette[index] = hex;
        delete state.themeDraft.roles;
        const keptUi = retainThemeUiOverrides(state.themeDraft.colors);
        if (keptUi) state.themeDraft.colors = keptUi;
        else delete state.themeDraft.colors;
        renderThemePreview();
        return;
      }
      if (target.matches('[data-theme-token]')) {
        const key = target.dataset.themeToken;
        const hex = THEMES.normalizeHex(target.value) || target.value;
        if (!state.themeDraft.colors) state.themeDraft.colors = {};
        const existingKey = themeOverrideKey(state.themeDraft.colors, key);
        if (existingKey && existingKey !== key) delete state.themeDraft.colors[existingKey];
        state.themeDraft.colors[key] = hex;
        renderThemePreview();
        return;
      }
    }

    if (target.closest('#syntax-theme-modal') && state.syntaxThemeDraft && THEMES) {
      if (target.id === 'syntax-theme-name') {
        state.syntaxThemeDraft.name = target.value;
        renderSyntaxThemePreview();
        return;
      }
      if (target.matches('[data-syntax-theme-token]')) {
        const key = target.dataset.syntaxThemeToken;
        const hex = THEMES.normalizeHex(target.value) || target.value;
        if (!state.syntaxThemeDraft.colors) state.syntaxThemeDraft.colors = {};
        state.syntaxThemeDraft.colors[key] = hex;
        renderSyntaxThemePreview();
        const field = target.closest('[data-syntax-token-field]');
        const label = field ? field.querySelector('[data-syntax-token-label]') : null;
        if (label) label.textContent = hex;
        return;
      }
    }

    if (target.id === 'edit-tag-text') {
      updateTagComposerPreview();
      return;
    }

    if (target.id === 'env-search') {
      state.ui.envSearch = target.value;
      applyEnvFilter();
      return;
    }

    if (target.matches('[data-env-line-id][data-env-field]')) {
      const env = envForProject(activeProject());
      const line = envLineById(env, target.dataset.envLineId);
      if (!env || !line || line.kind !== 'entry') return;
      if (target.dataset.envField === 'key') {
        line.key = target.value;
        target.classList.toggle('text-error', !/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(line.key));
      }
      if (target.dataset.envField === 'value') {
        line.value = target.value;
        line.valueDirty = true;
      }
      const row = target.closest('.env-line');
      if (row) row.dataset.envSearch = envLineSearchText(line);
      env.dirty = true;
      updateEnvDirtyUi(env);
      markDirty();
      return;
    }

    if (target.id === 'global-search') {
      state.ui.search = target.value;
      applyVisibility();
      return;
    }

    if (target.id === 'raw-editor-textarea') {
      const tab = activeTab();
      if (tab.type !== 'smart') return;
      const draft = state.formatDraft?.tabId === tab.id ? state.formatDraft : null;
      const previousText = draft ? draft.text : tab.rawText || '';
      // Repair metadata that was saved sharing a line with content.
      const edited = splitMetaLines(target.value);
      if (edited !== target.value) target.value = edited;
      const nextText = state.ui.hideRawMeta ? mergeHiddenMeta(previousText, target.value) : target.value;
      if (draft) {
        draft.text = nextText;
      } else {
        tab.rawText = nextText;
        markDirty();
      }
      syncRawHighlight(target);
      const left = $('#status-left');
      const before = target.value.slice(0, target.selectionStart).split(/\r?\n/);
      left.innerHTML = `<span>Ln ${before.length}, Col ${before[before.length - 1].length + 1}</span><span>${
        target.value.length
      } characters</span>`;
      return;
    }

    if (target.matches('[data-api-header-index]')) {
      const section = findSection(target.closest('.smart-block')?.dataset.sectionId);
      if (!section) return;
      const panel = target.closest('[data-api-request-panel]');
      const request =
        apiRequests(section).find((entry) => entry.id === panel?.dataset.apiRequestPanel) || activeApiRequest(section);
      const index = Number(target.dataset.apiHeaderIndex);
      const field = target.dataset.apiHeaderField;
      if (request.headers[index] && (field === 'key' || field === 'value')) {
        request.headers[index][field] = target.value;
        markDirty();
      }
      return;
    }

    if (target.matches('[data-floating-search]')) {
      state.ui.floatingSearch = target.value;
      render();
      const input = $('[data-floating-search]');
      if (input) {
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      }
      return;
    }

    if (target.matches('[data-api-name]')) {
      const section = findSection(target.closest('.smart-block')?.dataset.sectionId);
      if (!section) return;
      readApiInputs(section);
      markDirty();
      updateApiDom(section);
      return;
    }

    if (target.matches('[data-api-url],[data-api-method],[data-api-body-input]')) {
      const section = findSection(target.closest('.smart-block')?.dataset.sectionId);
      if (!section) return;
      readApiInputs(section);
      if (target.matches('[data-api-body-input]')) {
        const hint = target.closest('.flex.flex-col')?.querySelector('[data-api-body-hint]');
        const request = activeApiRequest(section);
        if (hint && request.bodyType === 'json') {
          const valid = isValidJson(target.value);
          hint.textContent = valid ? 'Valid JSON' : 'Invalid JSON — sent as-is';
          hint.className = `font-body text-label-sm ${valid ? 'text-on-surface-variant' : 'text-error'}`;
        }
      }
      markDirty();
    }
  }

  function onKeyDown(event) {
    // Raw editor shortcuts (VS Code-style) take priority inside the editors.
    const rawEditor = event.target.closest?.('.raw-editor-input');
    if (rawEditor && handleRawShortcut(event, rawEditor)) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    if (document.activeElement?.matches?.('[data-api-collection-input]')) {
      if (event.key === 'Enter') {
        event.preventDefault();
        saveApiCollection(document.activeElement.closest('.smart-block')?.dataset.sectionId);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        state.ui.apiCollectionForm = null;
        render();
        return;
      }
    }

    // Always keep a keyboard escape hatch for closing the desktop window.
    if (desktop && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'w') {
      event.preventDefault();
      desktop.close();
      return;
    }

    if (event.key === 'Escape') {
      if (closeIconPickerMenus()) return;
      closeNewNoteModal();
      closeEnvExportModal();
      closeTabMenu();
      closeRenameModal();
      closeEditModal();
      closeThemePicker();
      closeSyntaxThemeModal();
      closeThemeModal();
      closeWorkspaceDialog();
      closeConfirm();
      return;
    }

    const editModal = $('#edit-modal');
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && editModal && !editModal.classList.contains('hidden')) {
      event.preventDefault();
      saveEdit();
      return;
    }

    const workspaceModal = $('#workspace-modal');
    if (event.key === 'Enter' && workspaceModal && !workspaceModal.classList.contains('hidden')) {
      if (document.activeElement?.id === 'workspace-name' || document.activeElement?.id === 'workspace-env-path') {
        event.preventDefault();
        saveWorkspaceDialog();
        return;
      }
    }

    if (event.key === 'Enter' && document.activeElement?.matches('#env-new-key, #env-new-value')) {
      event.preventDefault();
      addEnvEntry();
      return;
    }

    const modal = $('#smart-paste-modal');
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && modal && !modal.classList.contains('hidden')) {
      event.preventDefault();
      createNoteFromModal();
      return;
    }

    if (
      (event.ctrlKey || event.metaKey) &&
      event.key === 'Enter' &&
      document.activeElement?.matches('[data-env-new-val]')
    ) {
      event.preventDefault();
      const sectionId = document.activeElement.closest('.smart-block')?.dataset.sectionId;
      addEnvVariable(sectionId);
      return;
    }

    // Browser preview shortcuts; Electron handles these through the app menu.
    if (!desktop) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        const input = $('#global-search');
        input.focus();
        input.select();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        createUntitledNoteTab();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        saveNow(true);
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'e') {
        event.preventDefault();
        toggleRawView();
      } else if ((event.ctrlKey || event.metaKey) && event.key === ',') {
        event.preventDefault();
        openSettings();
      }
    }
  }

  function setupWindowControls() {
    const controls = $('#window-controls');
    if (!desktop) return;
    controls.classList.remove('hidden');
    controls.classList.add('flex');

    const icon = $('#win-max-icon');
    const applyState = (maximized) => {
      if (!icon) return;
      icon.textContent = maximized ? 'filter_none' : 'crop_square';
      const button = icon.closest('button');
      if (button) button.setAttribute('aria-label', maximized ? 'Restore window' : 'Maximize window');
    };

    desktop.isMaximized?.().then(applyState).catch(() => {});
    desktop.onMaximizeChange?.(applyState);
  }

  function bindDocumentEvents() {
    document.addEventListener('click', onClick);
    document.addEventListener('change', onChange);
    document.addEventListener('input', onInput);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('paste', onPaste);
    window.addEventListener('mouseup', () => {
      if (state.windowMode === 'floating' && state.floatingMode === 'pinned') {
        desktop?.floatingDragEnd?.();
      }
    });

    $('#toast-dismiss').addEventListener('click', () => $('#copy-toast').classList.add('hidden'));

    const search = $('#global-search');
    search.addEventListener('search', () => {
      if (search.value === '' && state.ui.search !== '') {
        state.ui.search = '';
        applyVisibility();
      }
    });

    const stillModal = $('#smart-paste-modal');
    stillModal.addEventListener('mousedown', (event) => {
      if (event.target === stillModal) closeNewNoteModal();
    });
    const envModal = $('#env-export-modal');
    envModal.addEventListener('mousedown', (event) => {
      if (event.target === envModal) closeEnvExportModal();
    });
    const renameModal = $('#rename-modal');
    renameModal.addEventListener('mousedown', (event) => {
      if (event.target === renameModal) closeRenameModal();
    });
    renameModal.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        saveRename();
      }
    });
    const confirmModal = $('#confirm-modal');
    confirmModal.addEventListener('mousedown', (event) => {
      if (event.target === confirmModal) closeConfirm();
    });

    const workspaceModal = $('#workspace-modal');
    if (workspaceModal) {
      workspaceModal.addEventListener('mousedown', (event) => {
        if (event.target === workspaceModal) closeWorkspaceDialog();
      });
    }

    const themeModal = $('#theme-modal');
    if (themeModal) {
      themeModal.addEventListener('mousedown', (event) => {
        if (event.target === themeModal) closeThemeModal();
      });
      themeModal.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          closeThemeModal();
          return;
        }
        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
          event.preventDefault();
          saveThemeDraft();
        }
      });
    }

    const syntaxThemeModal = $('#syntax-theme-modal');
    if (syntaxThemeModal) {
      syntaxThemeModal.addEventListener('mousedown', (event) => {
        if (event.target === syntaxThemeModal) closeSyntaxThemeModal();
      });
      syntaxThemeModal.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          closeSyntaxThemeModal();
          return;
        }
        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
          event.preventDefault();
          saveSyntaxThemeDraft();
        }
      });
    }

    const themePickerModal = $('#theme-picker-modal');
    if (themePickerModal) {
      themePickerModal.addEventListener('mousedown', (event) => {
        if (event.target === themePickerModal) closeThemePicker();
      });
      themePickerModal.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          closeThemePicker();
        }
      });
    }

    const editModal = $('#edit-modal');
    editModal.addEventListener('mousedown', (event) => {
      if (event.target === editModal) closeEditModal();
    });
    $('#edit-tag-text').addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        addEditTag();
      }
    });

    document.addEventListener('dblclick', (event) => {
      if (event.target.closest('button, a, input, select, textarea')) return;
      const editable = event.target.closest('.edit-on-dblclick');
      if (!editable) return;
      const rowEl = editable.closest('.row-item');
      if (rowEl) {
        openEditRow(rowEl.dataset.rowId);
        return;
      }
      const sectionEl = editable.closest('.smart-block');
      if (sectionEl) openEditSection(sectionEl.dataset.sectionId);
    });

    document.addEventListener('contextmenu', (event) => {
      const tab = event.target.closest('#tab-list [data-tab-id]');
      if (!tab) return;
      event.preventDefault();
      openTabMenu(tab.dataset.tabId, event.clientX, event.clientY);
    });

    document.addEventListener('mousedown', (event) => {
      if (!event.target.closest('#tab-menu')) closeTabMenu();
      if (!event.target.closest('.icon-picker')) closeIconPickerMenus();
    });

    const editModalBody = $('#edit-modal-body');
    if (editModalBody) {
      editModalBody.addEventListener('scroll', () => {
        $$('.icon-picker').forEach((picker) => positionIconPickerMenu(picker));
      });
    }

    const editorScroll = $('#editor-scroll');
    editorScroll.addEventListener('scroll', () => {
      state.scrollTop = editorScroll.scrollTop;
      closeTabMenu();
    });

    if (desktop?.onMenuCommand) desktop.onMenuCommand(handleMenuCommand);
  }

  /* ------------------------------------------------------------------ */
  /* Boot                                                               */
  /* ------------------------------------------------------------------ */

  async function boot() {
    bindDocumentEvents();

    const urlParams = new URLSearchParams(window.location.search);
    const requestedMode = urlParams.get('mode');
    if (requestedMode === 'tab' || requestedMode === 'floating') {
      state.windowMode = requestedMode;
      state.windowId = urlParams.get('id') || '';
      state.detachedTabId = urlParams.get('tabId') || '';
      state.floatingSectionId = urlParams.get('sectionId') || '';
      state.floatingTabId = state.detachedTabId;
    }
    document.body.dataset.windowMode = state.windowMode;
    document.body.dataset.floatingMode = state.floatingMode;

    if (desktop?.onStateSync) {
      desktop.onStateSync((incoming) => {
        const keepTabId = state.workspace?.activeTabId;
        state.workspace = D.normalizeWorkspace(incoming);
        if (state.windowMode === 'tab' && state.detachedTabId) {
          state.workspace.activeTabId = state.detachedTabId;
        } else if (keepTabId && state.workspace.tabs.some((entry) => entry.id === keepTabId)) {
          state.workspace.activeTabId = keepTabId;
        }
        state.scrollTop = $('#editor-scroll')?.scrollTop ?? state.scrollTop;
        render();
      });
    }
    if (desktop?.onDetachedClosed) {
      desktop.onDetachedClosed((tabId) => {
        state.detachedTabs.delete(tabId);
        if (state.windowMode === 'main') render();
      });
    }
    if (desktop?.onFloatingMode) {
      desktop.onFloatingMode((mode) => {
        state.floatingMode = mode === 'pinned' ? 'pinned' : 'panel';
        render();
      });
    }
    if (desktop?.onInitMode) {
      desktop.onInitMode((payload) => {
        if (!payload || payload.mode !== state.windowMode) return;
        state.windowId = payload.id || state.windowId;
        state.detachedTabId = payload.tabId || state.detachedTabId;
        state.floatingSectionId = payload.sectionId || state.floatingSectionId;
        if (payload.state) state.workspace = D.normalizeWorkspace(payload.state);
        if (state.windowMode === 'tab' && state.detachedTabId) {
          state.workspace.activeTabId = state.detachedTabId;
        }
        if (state.windowMode === 'floating') {
          const found = (state.workspace.tabs || [])
            .find((tab) => (tab.sections || []).some((section) => section.id === state.floatingSectionId));
          if (found) state.floatingTabId = found.id;
        }
        applyCurrentTheme();
        render({ resetScroll: true });
        if (state.windowMode === 'floating') {
          desktop?.floatingResizePanel?.(
            Math.min(420, Math.max(260, 340)),
            Math.min(760, Math.max(260, 460))
          );
        }
      });
    }

    setupWindowControls();

    if (desktop?.appInfo) {
      try {
        state.appInfo = await desktop.appInfo();
      } catch {
        state.appInfo = null;
      }
    }

    if (desktop?.updateStatus) {
      try {
        const status = await desktop.updateStatus();
        if (status) state.update = { ...state.update, ...status };
      } catch {
        /* update feed unavailable */
      }
    }
    if (desktop?.onUpdateStatus) {
      desktop.onUpdateStatus((status) => {
        state.update = { ...state.update, ...status };
        applyUpdateDom();
      });
    }

    let stored = null;
    if (desktop?.loadState) {
      try {
        stored = await desktop.loadState();
      } catch {
        stored = null;
      }
    } else {
      try {
        stored = JSON.parse(localStorage.getItem('devpad.workspace') || 'null');
      } catch {
        stored = null;
      }
    }

    state.workspace = D.normalizeWorkspace(stored);
    applyCurrentTheme();

    // Restore the raw/GUI mode the user left each note in.
    state.rawNotes.clear();
    for (const tab of state.workspace.tabs || []) {
      if (tab.type === 'smart' && tab.view === 'raw') state.rawNotes.add(tab.id);
    }
    const active = state.workspace.tabs.find((tab) => tab.id === state.workspace.activeTabId);
    state.workspace.view = active && state.rawNotes.has(active.id) ? 'raw' : 'smart';
    state.ui.hideRawMeta = state.workspace.settings?.hideRawMeta === true;
    state.ui.rawEditorLanguage = state.workspace.settings?.rawEditorLanguage || 'auto';
    state.ui.rawHighlighting = state.workspace.settings?.rawHighlighting !== false;

    const initialWorkspace = activeWorkspace();
    const initialProject = activeProject();
    if (initialWorkspace && initialProject) {
      setActiveProject(initialProject, initialWorkspace, { skipSync: true });
    }

    if (!state.workspace.settings.reopenLastNote && state.windowMode === 'main') {
      const example = state.workspace.tabs.find((tab) => tab.id === 'example') || state.workspace.tabs[0];
      state.workspace.activeTabId = example.id;
    }

    render({ resetScroll: true });
    if (state.windowMode === 'floating' && desktop?.floatingSetBackground) {
      const theme = currentSyntaxTheme();
      desktop.floatingSetBackground(theme?.colors?.editorBackground || '#2A282F');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
