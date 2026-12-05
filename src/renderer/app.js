/* DevPad++ renderer: renders the workspace model and wires every interaction. */
(function () {
  'use strict';

  const D = window.DevPad;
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

  const state = {
    workspace: null,
    ui: {
      filter: 'all',
      search: '',
      envFilter: 'all',
      snippetTag: 'all',
      libLang: 'all',
      envFormOpen: false,
    },
    apiRuntime: new Map(),
    scrollTop: 0,
    pendingFocus: null,
    toastTimer: null,
    saveTimer: null,
    draggedSectionId: null,
    appInfo: null,
    confirmAction: null,
    tabMenuTabId: null,
    renameTabId: null,
    update: { state: 'idle', message: '', percent: 0, version: '', packaged: false, configured: false },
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
    const normalized = String(lang || '').toLowerCase();
    const keywords = KEYWORDS[normalized] || KEYWORDS.typescript;
    const supportsHashComment = /bash|shell|sh|python|yaml/.test(normalized);
    const supportsDashComment = /sql|postgres/.test(normalized);

    let out = '';
    let i = 0;
    const n = code.length;

    while (i < n) {
      const ch = code[i];
      const rest = code.slice(i);

      if (rest.startsWith('//')) {
        const end = code.indexOf('\n', i);
        const stop = end === -1 ? n : end;
        out += `<span class="text-on-surface-variant">${esc(code.slice(i, stop))}</span>`;
        i = stop;
        continue;
      }
      if (supportsDashComment && rest.startsWith('--')) {
        const end = code.indexOf('\n', i);
        const stop = end === -1 ? n : end;
        out += `<span class="text-on-surface-variant">${esc(code.slice(i, stop))}</span>`;
        i = stop;
        continue;
      }
      if (supportsHashComment && ch === '#') {
        const end = code.indexOf('\n', i);
        const stop = end === -1 ? n : end;
        out += `<span class="text-on-surface-variant">${esc(code.slice(i, stop))}</span>`;
        i = stop;
        continue;
      }

      if (ch === '"' || ch === "'" || ch === '`') {
        let j = i + 1;
        while (j < n) {
          if (code[j] === '\\') {
            j += 2;
            continue;
          }
          if (code[j] === ch) {
            j += 1;
            break;
          }
          j += 1;
        }
        const isJsonKey = normalized === 'json' && /^\s*:/.test(code.slice(j));
        out += `<span class="${isJsonKey ? 'text-primary' : 'text-secondary'}">${esc(code.slice(i, j))}</span>`;
        i = j;
        continue;
      }

      if (rest.startsWith('http://') || rest.startsWith('https://')) {
        const match = rest.match(/^https?:\/\/[^\s'"`)]+/);
        if (match) {
          out += `<span class="text-secondary">${esc(match[0])}</span>`;
          i += match[0].length;
          continue;
        }
      }

      if (/[A-Za-z_$]/.test(ch)) {
        let j = i + 1;
        while (j < n && /[A-Za-z0-9_$]/.test(code[j])) j += 1;
        const word = code.slice(i, j);
        out += keywords.has(word)
          ? `<span class="text-primary font-medium">${esc(word)}</span>`
          : esc(word);
        i = j;
        continue;
      }

      if (/[0-9]/.test(ch)) {
        let j = i + 1;
        while (j < n && /[0-9._]/.test(code[j])) j += 1;
        out += `<span class="text-tertiary">${esc(code.slice(i, j))}</span>`;
        i = j;
        continue;
      }

      if (ch === '-' && /[A-Za-z-]/.test(code[i + 1] || '')) {
        let j = i + 1;
        while (j < n && /[A-Za-z0-9-]/.test(code[j])) j += 1;
        out += `<span class="text-tertiary">${esc(code.slice(i, j))}</span>`;
        i = j;
        continue;
      }

      out += esc(ch);
      i += 1;
    }

    return out;
  }

  /* ------------------------------------------------------------------ */
  /* Small utilities                                                    */
  /* ------------------------------------------------------------------ */

  function activeTab() {
    const workspace = state.workspace;
    return workspace.tabs.find((tab) => tab.id === workspace.activeTabId) || workspace.tabs[0];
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
    try {
      if (desktop?.saveState) await desktop.saveState(workspace);
      else localStorage.setItem('devpad.workspace', JSON.stringify(workspace));
      if (announce) showToast('Workspace saved');
    } catch {
      showToast('Could not save the workspace');
    }
  }

  function markDirty() {
    scheduleSave();
  }

  /* ------------------------------------------------------------------ */
  /* Rendering                                                          */
  /* ------------------------------------------------------------------ */

  function renderTabsStrip(tab) {
    $('#tab-list').innerHTML = state.workspace.tabs
      .map((entry) => {
        const isActive = entry.id === tab.id;
        const activeClasses =
          'bg-surface-container-lowest text-on-surface border-t-2 border-t-primary border-x border-x-outline-variant -mb-px';
        const idleClasses =
          'bg-surface-container text-on-surface-variant border-t border-x border-transparent hover:bg-surface-container-high hover:text-on-surface';
        return `<button role="tab" id="tab-${esc(entry.id)}" aria-selected="${isActive}" aria-controls="editor-content" tabindex="${
          isActive ? 0 : -1
        }" data-action="select-tab" data-tab-id="${esc(entry.id)}"
          class="group inline-flex items-center gap-gutter-sm px-gutter-md py-gutter-sm ${
            isActive ? activeClasses : idleClasses
          } rounded-t font-label text-label-lg transition-colors duration-state-change ease-state-change shrink-0">
          ${ICON(entry.icon, 16, isActive ? 'text-primary' : '')}
          <span class="truncate max-w-[180px]">${esc(entry.title)}</span>
          ${
            isActive
              ? `<span role="status" aria-label="Active file" class="inline-block w-2 h-2 rounded-full bg-secondary"></span>`
              : ''
          }
          <span role="button" tabindex="-1" aria-label="Close ${esc(
            entry.title
          )}" data-action="close-tab" data-tab-id="${esc(
            entry.id
          )}" class="ml-gutter-xs inline-flex items-center justify-center w-4 h-4 rounded-sm text-on-surface-variant hover:bg-surface-container-highest hover:text-on-surface ${
            isActive
              ? 'opacity-100'
              : 'opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus:opacity-100 focus:pointer-events-auto'
          } transition-opacity duration-state-change">${ICON('close', 12)}</span>
        </button>`;
      })
      .join('');

    const toggleWrap = $('#raw-toggle-wrap');
    toggleWrap.classList.toggle('hidden', tab.type !== 'smart');
    const isRaw = state.workspace.view === 'raw' && tab.type === 'smart';
    $('#toggle-raw-label').textContent = isRaw ? 'Smart editor' : 'Raw notepad';
    $('#toggle-raw-icon').textContent = isRaw ? 'data_object' : 'code';
  }

  function outlineItems(tab) {
    if (tab.type === 'smart') {
      return tab.sections.map((section, index) => ({
        target: `sec-${section.id}`,
        label: section.outlineLabel || section.title,
        icon: section.icon || 'description',
        count: D.sectionTokenCount(section),
        active: index === 0,
      }));
    }
    if (tab.type === 'doc') {
      return [{ target: 'doc-overview', label: 'Overview', icon: 'description', count: (tab.rows || []).length, active: true }];
    }
    if (tab.type === 'settings') {
      return [
        { target: 'settings-storage', label: 'Storage', icon: 'folder', count: 1, active: true },
        { target: 'settings-behavior', label: 'Behavior', icon: 'settings', count: 1, active: false },
        { target: 'settings-updates', label: 'Updates', icon: 'refresh', count: 1, active: false },
        { target: 'settings-about', label: 'About', icon: 'info', count: 1, active: false },
      ];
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

  function renderSidebar(tab) {
    const rawBase = D.stripExtension(tab.title);
    const base = rawBase.charAt(0).toUpperCase() + rawBase.slice(1);
    const items = outlineItems(tab);
    const total = items.reduce((sum, item) => sum + item.count, 0);

    const outlineHtml = `
      <div class="flex items-center justify-between mb-gutter-sm">
        <span class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">${esc(base)} Outline</span>
        <span role="status" class="inline-flex items-center justify-center px-gutter-sm py-0.5 rounded-sm bg-surface-container-high text-on-surface-variant font-mono text-mono-sm tabular-nums">${total}</span>
      </div>
      <nav aria-label="Jump to section" class="flex flex-col gap-0.5 outline-nav">
        ${items
          .map(
            (item) => `<a href="#${esc(item.target)}" data-action="jump" data-target="${esc(item.target)}"
              class="flex items-center justify-between px-gutter-sm py-1.5 rounded text-body-sm ${
                item.active
                  ? 'text-on-surface bg-surface-container hover:bg-surface-container-high'
                  : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container'
              } transition-colors duration-state-change">
              <span class="flex items-center gap-gutter-xs ${item.active ? 'font-medium' : ''}">
                ${ICON(item.icon, 15, item.active ? 'text-primary' : '')}
                <span class="truncate max-w-[140px]">${esc(item.label)}</span>
              </span>
              <span class="font-mono text-mono-sm text-on-surface-variant">${item.count}</span>
            </a>`
          )
          .join('')}
      </nav>`;

    $('#outline-panel').innerHTML = outlineHtml;

    $('#workspace-panel').innerHTML = `
      <span class="block font-label text-label-sm text-on-surface-variant uppercase tracking-wider mb-gutter-sm">Workspace</span>
      <ul class="flex flex-col gap-0.5 text-body-sm">
        ${state.workspace.tabs
          .map((entry) => {
            const isActive = entry.id === tab.id;
            const icon = entry.type === 'smart' ? (isActive ? 'folder_open' : entry.icon) : entry.icon;
            return `<li data-action="select-tab" data-tab-id="${esc(entry.id)}"
              class="flex items-center gap-gutter-xs px-gutter-sm py-1 rounded cursor-pointer ${
                isActive
                  ? 'text-on-surface font-medium bg-surface-container-high'
                  : 'text-on-surface-variant hover:bg-surface-container'
              }">
              ${ICON(icon, 15, isActive ? 'text-primary' : '')}
              <span class="truncate">${esc(entry.title)}</span>
            </li>`;
          })
          .join('')}
      </ul>`;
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
        tab.type === 'library' ? 'Snippets library' : tab.type === 'settings' ? 'Preferences' : 'Document';
      const sectionMeta =
        tab.type === 'library' ? 'Multi-language snippets' : tab.type === 'settings' ? 'Local configuration' : 'Plain text';
      host.innerHTML = `
        <div class="px-gutter-lg py-gutter-sm border-b border-outline-variant bg-surface-container-lowest flex flex-wrap items-center justify-between gap-gutter-md">
          <span class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">${sectionLabel}</span>
          <div class="flex items-center gap-gutter-sm font-mono text-mono-sm text-on-surface-variant">
            <span>UTF-8</span><span>·</span><span>${sectionMeta}</span>
          </div>
        </div>`;
      return;
    }

    const counts = filterCounts(tab);
    const chips = [
      { key: 'all', label: `All (${counts.all})` },
      { key: 'credential', label: `Credentials (${counts.credential})` },
      { key: 'link', label: `Links (${counts.link})` },
      { key: 'command', label: `Commands (${counts.command})` },
      { key: 'env', label: `Env & SSH (${counts.env})` },
      { key: 'snippet', label: `Snippets (${counts.snippet})` },
      { key: 'api', label: `API (${counts.api})` },
    ];

    host.innerHTML = `
      <div class="px-gutter-lg py-gutter-sm border-b border-outline-variant bg-surface-container-lowest flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <div role="tablist" aria-label="Filter smart tokens" class="inline-flex flex-wrap items-center gap-gutter-xs bg-surface-container-low p-gutter-xs rounded border border-outline-variant">
            ${chips
              .map((chip) => {
                const active = state.ui.filter === chip.key;
                return `<button role="tab" aria-selected="${active}" data-action="filter-kind" data-filter="${chip.key}"
                  class="filter-tab px-gutter-md py-gutter-xs rounded-sm font-label text-label-sm transition-colors duration-state-change ease-state-change ${
                    active
                      ? 'bg-surface-container-lowest text-primary border border-outline-variant'
                      : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container'
                  }">${chip.label}</button>`;
              })
              .join('')}
          </div>
        </div>
        <div class="flex items-center gap-gutter-sm font-mono text-mono-sm text-on-surface-variant">
          <span>UTF-8</span><span>·</span><span>${isRaw ? 'Raw notepad' : 'Markdown + Secrets'}</span>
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
    return `<span role="status" class="inline-flex items-center gap-gutter-xs px-gutter-sm py-0.5 rounded-sm ${badgeTone(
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
      class="copy-btn inline-flex items-center justify-center ${sizing} bg-surface-container text-on-surface border border-outline-variant rounded font-label text-label-sm hover:bg-surface-container-high hover:border-outline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change ease-state-change">
      ${ICON(icon, variant === 'xs' ? 13 : 14)}<span>${esc(labelText)}</span>
    </button>`;
  }

  function rowDeleteButton(rowId, label) {
    return `<button type="button" data-action="delete-row" data-row-id="${esc(rowId)}" aria-label="Delete ${esc(
      label
    )}" title="Delete ${esc(label)}"
      class="inline-flex items-center justify-center w-7 h-7 rounded text-on-surface-variant hover:bg-error-container hover:text-on-error-container opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-visible:opacity-100 focus-visible:pointer-events-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change">
      ${ICON('delete', 14)}
    </button>`;
  }

  function sectionDeleteButton(section) {
    return `<button type="button" data-action="delete-section" data-section-id="${esc(
      section.id
    )}" aria-label="Delete ${esc(section.title)} section" title="Delete section"
      class="inline-flex items-center justify-center w-7 h-7 rounded text-on-surface-variant hover:bg-error-container hover:text-on-error-container opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-visible:opacity-100 focus-visible:pointer-events-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change">
      ${ICON('delete', 14)}
    </button>`;
  }

  function lineCell(line, padding = 'py-2') {
    return `<div class="line-num ${padding} pr-gutter-sm text-right font-mono text-mono-sm text-on-surface-variant bg-surface-container-low/60 border-r border-outline-variant select-none tabular-nums">${line}</div>`;
  }

  function renderCommandRow(row, ctx) {
    return `<div class="group grid grid-cols-[44px_1fr] items-center hover:bg-surface-container-low/50 searchable-row" data-kind="command">
      ${lineCell(ctx.next())}
      <div class="px-gutter-lg py-1.5 flex flex-wrap items-center justify-between gap-gutter-sm">
        <div class="inline-flex items-center gap-gutter-sm px-gutter-md py-1 rounded bg-surface-container border border-outline-variant">
          <span class="font-mono text-mono-sm text-primary select-none">$</span>
          <code class="font-mono text-mono-md text-on-surface">${esc(row.command)}</code>
        </div>
        <div class="flex items-center gap-gutter-xs">
          ${copyButton(row.command, `command ${row.command}`)}
          ${rowDeleteButton(row.id, 'command')}
        </div>
      </div>
    </div>`;
  }

  function renderCheckRow(row, ctx) {
    return `<div class="group grid grid-cols-[44px_1fr] items-center hover:bg-surface-container-low/50 searchable-row" data-kind="note">
      ${lineCell(ctx.next(), 'py-1.5')}
      <div class="px-gutter-lg py-1.5 flex items-center justify-between gap-gutter-sm">
        <label class="inline-flex items-start gap-gutter-sm cursor-pointer select-none">
          <input type="checkbox" data-action="qa-toggle" data-row-id="${esc(row.id)}" ${row.done ? 'checked' : ''}
            class="qa-check mt-0.5 rounded-sm border-outline-variant text-primary focus:ring-primary" />
          <span class="qa-text font-body text-body-sm text-on-surface-variant text-pretty ${
            row.done ? 'line-through opacity-60' : ''
          }">${esc(row.text)}</span>
        </label>
        ${rowDeleteButton(row.id, 'checklist item')}
      </div>
    </div>`;
  }

  function renderLinkRow(row, ctx) {
    const display = String(row.url).replace(/^https?:\/\//, '');
    return `<div class="group grid grid-cols-[44px_1fr] items-center hover:bg-surface-container-low/50 searchable-row" data-kind="link">
      ${lineCell(ctx.next())}
      <div class="px-gutter-lg py-1.5 flex flex-wrap items-center justify-between gap-gutter-sm">
        <div class="flex items-center gap-gutter-sm min-w-0">
          <span class="font-label text-label-sm text-on-surface-variant w-32 shrink-0 truncate">${esc(row.label)}</span>
          <span class="inline-flex items-center gap-gutter-xs px-gutter-sm py-0.5 rounded bg-surface-container border border-outline-variant font-mono text-mono-sm text-primary truncate max-w-lg" title="${esc(
            row.url
          )}">
            ${ICON('link', 14, 'shrink-0')}
            <span class="truncate">${esc(display)}</span>
          </span>
        </div>
        <div class="flex items-center gap-gutter-xs shrink-0">
          <a href="${esc(row.url)}" data-action="open-link" data-url="${esc(row.url)}" target="_blank" rel="noopener noreferrer"
            class="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded text-on-surface-variant hover:bg-surface-container hover:text-on-surface font-label text-label-sm">
            ${ICON('open_in_new', 14)}<span>Open</span>
          </a>
          ${copyButton(row.url, `${row.label} URL`, { labelText: 'Copy URL' })}
          ${rowDeleteButton(row.id, `${row.label} link`)}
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
          <code class="secret-value font-mono text-mono-sm px-gutter-sm py-0.5 rounded bg-surface-container border border-outline-variant text-on-surface"
            data-secret="${esc(password)}" data-revealed="false">${esc(bullets(password))}</code>
          <button type="button" data-action="reveal" aria-label="Reveal password for ${esc(
            row.email
          )}" class="reveal-btn inline-flex items-center justify-center w-7 h-7 rounded text-on-surface-variant hover:bg-surface-container hover:text-on-surface">
            ${ICON('visibility', 15)}
          </button>
          ${copyButton(password, `password for ${row.email}`, { variant: 'xs' })}
        </div>`
      : `<span class="font-label text-label-sm text-on-surface-variant">No password saved</span>`;

    return `<div class="group grid grid-cols-[44px_1fr] items-center hover:bg-surface-container-low/50 searchable-row" data-kind="credential">
      ${lineCell(ctx.next())}
      <div class="px-gutter-lg py-1.5 flex flex-wrap items-center justify-between gap-gutter-md">
        <div class="flex flex-wrap items-center gap-gutter-sm min-w-0">
          <span class="font-mono text-mono-md text-on-surface break-all">${esc(row.email)}</span>
          ${badges}
          ${copyButton(row.email, `email ${row.email}`, { variant: 'xs' })}
          ${rowDeleteButton(row.id, `account ${row.email}`)}
        </div>
        <div class="flex items-center gap-gutter-xs">${secret}</div>
      </div>
    </div>`;
  }

  function renderEnvRow(row, ctx) {
    const isProd = row.scope === 'PROD';
    const badge = isProd
      ? `<span class="inline-flex items-center gap-gutter-xs px-gutter-sm py-0.5 rounded-sm bg-error-container text-on-error-container font-label text-label-sm">${ICON(
          'warning',
          13
        )}<span>PROD</span></span>`
      : `<span class="inline-flex items-center px-gutter-sm py-0.5 rounded-sm bg-surface-container-high text-on-surface-variant font-label text-label-sm">STAGING</span>`;

    return `<div class="group grid grid-cols-[44px_1fr] items-center hover:bg-surface-container-low/50 searchable-row env-var-row" data-kind="env" data-env-scope="${esc(
      row.scope
    )}" data-env-key="${esc(row.key)}" data-env-val="${esc(row.value)}">
      ${lineCell(ctx.next())}
      <div class="px-gutter-lg py-1.5 flex flex-wrap items-center justify-between gap-gutter-md">
        <div class="flex flex-wrap items-center gap-gutter-sm">
          <span class="font-mono text-mono-sm font-medium text-on-surface">${esc(row.key)}</span>
          ${badge}
        </div>
        <div class="flex items-center gap-gutter-xs secret-row">
          <code class="secret-value font-mono text-mono-sm px-gutter-sm py-0.5 rounded bg-surface-container border border-outline-variant text-on-surface"
            data-secret="${esc(row.value)}" data-revealed="false">${esc(bullets(row.value))}</code>
          <button type="button" data-action="reveal" aria-label="Reveal ${esc(
            row.key
          )}" class="reveal-btn inline-flex items-center justify-center w-7 h-7 rounded text-on-surface-variant hover:bg-surface-container hover:text-on-surface">
            ${ICON('visibility', 15)}
          </button>
          ${copyButton(row.value, row.key, { variant: 'xs' })}
          ${rowDeleteButton(row.id, row.key)}
        </div>
      </div>
    </div>`;
  }

  function renderSshRow(row, ctx) {
    return `<div class="group grid grid-cols-[44px_1fr] items-center hover:bg-surface-container-low/50 searchable-row" data-kind="env" data-env-scope="${esc(
      row.scope || 'STAGING'
    )}">
      ${lineCell(ctx.next())}
      <div class="px-gutter-lg py-1.5 flex flex-wrap items-center justify-between gap-gutter-sm">
        <div class="inline-flex items-center gap-gutter-sm px-gutter-md py-1 rounded bg-surface-container border border-outline-variant">
          <span class="font-mono text-mono-sm text-primary select-none">$</span>
          <code class="font-mono text-mono-sm text-on-surface break-all">${esc(row.command)}</code>
        </div>
        <div class="flex items-center gap-gutter-xs">
          ${copyButton(row.command, 'SSH command', { labelText: 'Copy SSH' })}
          ${rowDeleteButton(row.id, 'SSH connection')}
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
    const tags = (row.tags || []).map((tag) => `<span class="px-gutter-sm py-0.5 rounded-sm bg-surface-container text-on-surface-variant font-mono text-mono-sm">#${esc(tag)}</span>`).join('');
    return `<div class="group grid grid-cols-[44px_1fr] items-start hover:bg-surface-container-low/40 searchable-row snippet-card" data-kind="snippet" data-tags="${esc(
      (row.tags || []).join(' ')
    )}">
      ${lineCell(ctx.next(), 'py-3')}
      <div class="px-gutter-lg py-2.5 flex flex-col gap-gutter-sm">
        <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div class="flex flex-wrap items-center gap-gutter-sm">
            <span class="font-title text-title-sm text-on-surface">${esc(row.title)}</span>
            <span class="px-gutter-sm py-0.5 rounded-sm ${langBadgeTone(
              row.lang
            )} font-mono text-mono-sm">${esc(row.lang)}</span>
            ${tags}
          </div>
          <div class="flex items-center gap-gutter-xs">
            ${copyButton(row.code, `${row.title} snippet`)}
            ${rowDeleteButton(row.id, `${row.title} snippet`)}
          </div>
        </div>
        <pre class="snippet-code p-gutter-md rounded bg-surface-container-low border border-outline-variant font-mono text-mono-sm overflow-x-auto leading-relaxed">${highlightCode(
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

  function apiRuntimeFor(section) {
    return state.apiRuntime.get(section.id) || defaultApiRuntime();
  }

  function renderApiSection(section, ctx, isFirstHeadingSection) {
    const api = section.api || { method: 'GET', url: '', headers: [] };
    const runtime = apiRuntimeFor(section);
    const statusTone =
      runtime.tone === 'error'
        ? 'bg-error-container text-on-error-container'
        : 'bg-secondary-container text-on-secondary-container';

    return `<section id="sec-${esc(section.id)}" class="smart-block transition-opacity duration-state-change" data-section-id="${esc(
      section.id
    )}" data-kind="api">
      ${renderSectionHeader(section, ctx.next(), isFirstHeadingSection)}
      <div class="grid grid-cols-[44px_1fr] items-start searchable-row" data-kind="api">
        ${lineCell(ctx.next(), 'py-3')}
        <div class="px-gutter-lg py-3 flex flex-col gap-gutter-md">
          <div class="flex flex-wrap items-center gap-gutter-sm">
            <label for="api-method-${esc(section.id)}" class="sr-only">HTTP Method</label>
            <select id="api-method-${esc(
              section.id
            )}" data-api-method class="px-gutter-md py-1.5 rounded bg-surface-container border border-outline-variant font-mono text-mono-sm font-medium text-primary focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary">
              ${['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
                .map((verb) => `<option value="${verb}" ${api.method === verb ? 'selected' : ''}>${verb}</option>`)
                .join('')}
            </select>
            <label for="api-url-${esc(section.id)}" class="sr-only">Request URL</label>
            <input id="api-url-${esc(section.id)}" data-api-url type="url" spellcheck="false" value="${esc(api.url)}"
              class="flex-1 min-w-[260px] px-gutter-md py-1.5 rounded bg-surface-container-low border border-outline-variant font-mono text-mono-sm text-on-surface focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary" />
            <button type="button" data-action="api-send" data-section-id="${esc(section.id)}"
              class="inline-flex items-center gap-gutter-xs bg-primary text-on-primary px-gutter-md py-1.5 rounded font-label text-label-lg hover:bg-on-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change">
              ${ICON('send', 16)}<span>Send</span>
            </button>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
            <div class="p-gutter-md rounded-md bg-surface-container-low border border-outline-variant flex flex-col gap-gutter-sm">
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
                  api.headers.length
                    ? api.headers
                        .map(
                          (header, index) => `<div class="api-header-row flex items-center gap-gutter-xs min-w-0">
                      <input type="text" value="${esc(header.key)}" placeholder="X-Custom-Header" aria-label="Header key"
                        data-api-header-index="${index}" data-api-header-field="key"
                        class="api-hdr-key w-28 shrink-0 px-gutter-sm py-1 rounded bg-surface-container-lowest border border-outline-variant font-mono text-mono-sm text-on-surface focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary" />
                      <input type="text" value="${esc(header.value)}" placeholder="value" aria-label="Header value"
                        data-api-header-index="${index}" data-api-header-field="value"
                        class="api-hdr-val flex-1 min-w-0 px-gutter-sm py-1 rounded bg-surface-container-lowest border border-outline-variant font-mono text-mono-sm text-on-surface focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary" />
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
            </div>

            <div class="p-gutter-md rounded-md bg-surface-container-low border border-outline-variant flex flex-col gap-gutter-sm">
              <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
                <div class="flex items-center gap-gutter-sm">
                  <span class="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">Response</span>
                  <span data-api-status class="inline-flex items-center px-gutter-sm py-0.5 rounded-sm ${statusTone} font-mono text-mono-sm">${esc(
                    runtime.statusText
                  )}</span>
                  <span data-api-latency class="font-mono text-mono-sm text-on-surface-variant tabular-nums">${esc(
                    runtime.latency
                  )}</span>
                </div>
                <button type="button" data-action="api-copy-json" data-section-id="${esc(
                  section.id
                )}" class="inline-flex items-center gap-gutter-xs bg-surface-container text-on-surface border border-outline-variant px-gutter-sm py-0.5 rounded font-label text-label-sm hover:bg-surface-container-high">
                  ${ICON('content_copy', 13)}<span>Copy JSON</span>
                </button>
              </div>
              <pre data-api-body class="p-gutter-sm rounded bg-surface-container-lowest border border-outline-variant font-mono text-mono-sm overflow-x-auto leading-relaxed">${runtime.bodyHtml}</pre>
            </div>
          </div>
        </div>
      </div>
    </section>`;
  }

  function renderSectionHeader(section, line, isFirst) {
    const bg = ['credential', 'env', 'snippet', 'api'].includes(section.kind) ? 'bg-surface-container-low/40' : '';
    const badge = section.badge ? renderBadge(section.badge) : '';

    const titleMarkup =
      section.headingSize === 'lg'
        ? `<span class="font-mono text-mono-sm text-on-surface-variant">##</span>
           <h1 class="font-headline text-headline-md text-on-surface">${esc(section.title)}</h1>`
        : section.headingSize === 'md'
          ? `<span class="font-mono text-mono-sm text-on-surface-variant">##</span>
             <h2 class="font-headline text-title-md text-on-surface">${esc(section.title)}</h2>`
          : `<h2 class="font-title text-title-sm text-on-surface">${esc(section.title)}</h2>`;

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
                      : 'bg-surface-container text-on-surface-variant border border-outline-variant hover:bg-surface-container-high'
                  }">${filter.label}</button>`;
              })
              .join('')}
          </div>`
        : '';

    const snippetControls =
      section.controls === 'snippets'
        ? `<div class="flex flex-wrap items-center gap-gutter-xs" role="group" aria-label="Filter snippets by tag">
            ${[
              { key: 'all', label: `All (${section.rows.length})`, mono: false },
              ...['curl', 'sql', 'typescript', 'api', 'auth'].map((tag) => ({ key: tag, label: `#${tag}`, mono: true })),
            ]
              .map((tag) => {
                const active = state.ui.snippetTag === tag.key;
                return `<button type="button" data-action="snippet-tag" data-snippet-tag="${tag.key}"
                  class="snippet-tag-btn px-gutter-sm py-0.5 rounded-sm font-label text-label-sm ${
                    tag.mono ? 'font-mono text-mono-sm' : ''
                  } ${
                    active
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface-container text-on-surface-variant border border-outline-variant hover:bg-surface-container-high'
                  }">${esc(tag.label)}</button>`;
              })
              .join('')}
          </div>`
        : '';

    const rightSide =
      section.controls === 'env'
        ? `<div class="flex items-center gap-gutter-xs">
            <button type="button" data-action="env-add-toggle" class="inline-flex items-center gap-gutter-xs bg-surface-container text-on-surface border border-outline-variant px-gutter-sm py-0.5 rounded font-label text-label-sm hover:bg-surface-container-high">
              ${ICON('add', 13)}<span>Add variable</span>
            </button>
            <button type="button" data-action="env-export" class="inline-flex items-center gap-gutter-xs bg-primary text-on-primary px-gutter-sm py-0.5 rounded font-label text-label-sm hover:bg-on-primary-container">
              ${ICON('output', 13)}<span>Export .env</span>
            </button>
          </div>`
        : section.controls === 'api'
          ? `<button type="button" data-action="api-copy-curl" data-section-id="${esc(
              section.id
            )}" class="inline-flex items-center gap-gutter-xs bg-surface-container text-on-surface border border-outline-variant px-gutter-sm py-0.5 rounded font-label text-label-sm hover:bg-surface-container-high">
              ${ICON('content_copy', 13)}<span>Copy cURL</span>
            </button>`
          : `<span class="font-label text-label-sm text-on-surface-variant">${esc(section.meta || '')}</span>`;

    const formOpen = section.controls === 'env' && state.ui.envFormOpen;

    return `<div class="group grid grid-cols-[44px_1fr] items-center ${bg} hover:bg-surface-container-low/50">
      ${lineCell(line, 'py-1.5')}
      <div class="px-gutter-lg py-1.5 flex flex-wrap items-center justify-between gap-gutter-sm">
        <div class="flex flex-wrap items-center gap-gutter-sm">
          <button type="button" class="drag-handle inline-flex items-center justify-center text-on-surface-variant hover:text-primary cursor-grab active:cursor-grabbing rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" aria-label="Drag to reorder ${esc(
            section.title
          )} section" title="Drag to reorder section">
            ${ICON('drag_indicator', 16)}
          </button>
          ${titleMarkup}
          ${badge}
          ${envControls}
        </div>
        <div class="flex flex-wrap items-center gap-gutter-xs">
          ${snippetControls}
          ${rightSide}
          ${sectionDeleteButton(section)}
        </div>
      </div>
    </div>
    ${
      formOpen
        ? `<div class="grid grid-cols-[44px_1fr] items-center bg-surface-container-low/60 border-b border-outline-variant">
            <div class="py-2 pr-gutter-sm text-right font-mono text-mono-sm text-on-surface-variant border-r border-outline-variant select-none">+</div>
            <div class="px-gutter-lg py-2 flex flex-wrap items-center gap-gutter-sm">
              <label for="new-env-key" class="sr-only">Variable key</label>
              <input id="new-env-key" type="text" placeholder="API_KEY" spellcheck="false"
                class="w-40 px-gutter-sm py-1 rounded bg-surface-container-lowest border border-outline-variant font-mono text-mono-sm text-on-surface focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary" />
              <span class="font-mono text-mono-sm text-on-surface-variant">=</span>
              <label for="new-env-val" class="sr-only">Variable value</label>
              <input id="new-env-val" type="text" placeholder="sk_test_..." spellcheck="false"
                class="flex-1 min-w-[180px] px-gutter-sm py-1 rounded bg-surface-container-lowest border border-outline-variant font-mono text-mono-sm text-on-surface focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary" />
              <label for="new-env-scope" class="sr-only">Environment</label>
              <select id="new-env-scope" class="px-gutter-sm py-1 rounded bg-surface-container-lowest border border-outline-variant font-label text-label-sm text-on-surface focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary">
                <option value="STAGING">STAGING</option>
                <option value="PROD">PROD</option>
              </select>
              <button type="button" data-action="env-save" class="px-gutter-md py-1 rounded bg-primary text-on-primary font-label text-label-sm hover:bg-on-primary-container">Save</button>
            </div>
          </div>`
        : ''
    }`;
  }

  function renderSection(section, index, ctx) {
    if (section.kind === 'api') return renderApiSection(section, ctx, index === 0);

    // Reserve the header's line number before rows consume the counter.
    const header = renderSectionHeader(section, ctx.next(), index === 0);
    const rows = section.rows || [];
    const body = rows
      .map((row) => {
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
          default:
            return `<div class="group grid grid-cols-[44px_1fr] items-center hover:bg-surface-container-low/50 searchable-row" data-kind="note">
              ${lineCell(ctx.next(), 'py-1.5')}
              <div class="px-gutter-lg py-1.5 flex items-center justify-between gap-gutter-sm">
                <span class="font-body text-body-sm text-on-surface-variant">${esc(row.text || '')}</span>
                <div class="flex items-center gap-gutter-xs">
                  ${copyButton(row.text || '', 'note', { variant: 'xs' })}
                  ${rowDeleteButton(row.id, 'note')}
                </div>
              </div>
            </div>`;
        }
      })
      .join('');

    return `<section id="sec-${esc(section.id)}" class="smart-block transition-opacity duration-state-change" data-section-id="${esc(
      section.id
    )}" data-kind="${esc(section.kind)}">
      ${header}
      ${body}
    </section>`;
  }

  function renderSmartView(tab) {
    const ctx = { line: 1, next() { return this.line++; } };
    const sections = tab.sections.map((section, index) => renderSection(section, index, ctx)).join('');
    return {
      html: `<div class="divide-y divide-outline-variant/40">${sections}</div>
        <div id="no-results" class="hidden p-gutter-xl text-center font-body text-body-sm text-on-surface-variant">
          No tokens match the current filters.
        </div>`,
      lineCount: Math.max(1, ctx.line - 1),
      tokenCount: D.countTokens(tab.sections).all,
    };
  }

  function renderRawView(tab) {
    const raw = tab.rawText || '';
    const lineCount = raw.split(/\r?\n/).length;
    return {
      html: `<div class="p-gutter-lg flex flex-col gap-gutter-md">
        <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
          <span class="font-label text-label-sm text-on-surface-variant">Raw notepad · edits are saved automatically</span>
          <div class="flex items-center gap-gutter-xs">
            <button type="button" data-action="rebuild-raw"
              class="inline-flex items-center gap-gutter-xs bg-surface-container text-on-surface border border-outline-variant px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-surface-container-high">
              ${ICON('refresh', 14)}<span>Rebuild smart view</span>
            </button>
            <button type="button" data-action="save-raw"
              class="inline-flex items-center gap-gutter-xs bg-primary text-on-primary px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-on-primary-container">
              ${ICON('save', 14)}<span>Save</span>
            </button>
          </div>
        </div>
        <label for="raw-editor-textarea" class="sr-only">Raw Notepad++ text</label>
        <textarea id="raw-editor-textarea" spellcheck="false"
          class="w-full h-[calc(100vh-260px)] min-h-[320px] p-gutter-md font-mono text-mono-md text-on-surface bg-surface-container-low border border-outline-variant rounded-md focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary resize-none">${esc(
            raw
          )}</textarea>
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
              (row) => `<div class="doc-row searchable-row p-gutter-md rounded-md bg-surface-container-low border border-outline-variant flex items-center justify-between gap-gutter-md">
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
                      : 'bg-surface-container text-on-surface-variant border border-outline-variant hover:bg-surface-container-high'
                  }">${esc(filter.label)}</button>`;
              })
              .join('')}
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
          ${(tab.cards || [])
            .map(
              (card) => `<div id="lib-card-${esc(card.id)}" class="lib-card searchable-row p-gutter-md rounded-md bg-surface-container-low border border-outline-variant flex flex-col gap-gutter-sm" data-lang="${esc(
                card.lang
              )}">
                <div class="flex items-center justify-between gap-gutter-sm">
                  <div class="flex items-center gap-gutter-sm">
                    <span class="font-title text-title-sm text-on-surface">${esc(card.title)}</span>
                    <span class="px-gutter-sm py-0.5 rounded-sm ${langBadgeTone(
                      card.lang
                    )} font-mono text-mono-sm">${esc(card.lang)}</span>
                  </div>
                  ${copyButton(card.code, `${card.title} snippet`)}
                </div>
                <pre class="snippet-code p-gutter-sm rounded bg-surface-container-lowest border border-outline-variant font-mono text-mono-sm overflow-x-auto leading-relaxed">${highlightCode(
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
    if (state.update.state === 'checking') return 'Checking…';
    if (state.update.state === 'downloading') return 'Downloading…';
    return 'Check for updates';
  }

  function renderSettingsView() {
    const settings = state.workspace.settings;
    const info = state.appInfo || {};
    const dir = settings.defaultSaveDir;
    const update = state.update;
    const updateMessage =
      update.message ||
      (update.packaged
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
      <div class="max-w-3xl flex flex-col gap-gutter-xl">
        <div id="settings-storage" class="flex flex-col gap-gutter-md">
          <div>
            <h2 class="font-headline text-headline-md text-on-surface">Settings</h2>
            <p class="font-body text-body-sm text-on-surface-variant">Configure where files are saved and how DevPad++ behaves.</p>
          </div>
          <div class="rounded-md border border-outline-variant bg-surface-container-low flex flex-col divide-y divide-outline-variant">
            <div class="p-gutter-lg flex flex-wrap items-center justify-between gap-gutter-md">
              <div class="flex flex-col gap-0.5">
                <span class="font-title text-title-sm text-on-surface">Default save folder</span>
                <span class="font-body text-body-sm text-on-surface-variant">Used for exported notes and .env files. Leave empty to choose a folder each time.</span>
              </div>
              <div class="flex items-center gap-gutter-xs">
                <button type="button" data-action="settings-choose-folder"
                  class="inline-flex items-center gap-gutter-xs bg-surface-container text-on-surface border border-outline-variant px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-surface-container-high">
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
            <div class="mx-gutter-lg mb-gutter-lg px-gutter-md py-2 rounded bg-surface-container-lowest border border-outline-variant font-mono text-mono-sm text-on-surface-variant flex items-center gap-gutter-sm">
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
                class="inline-flex items-center gap-gutter-xs bg-surface-container text-on-surface border border-outline-variant px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-surface-container-high">
                ${ICON('folder_open', 14)}<span>Open folder</span>
              </button>
            </div>
          </div>
        </div>

        <div id="settings-behavior" class="flex flex-col gap-gutter-md">
          <h3 class="font-headline text-headline-md text-on-surface">Behavior</h3>
          <div class="rounded-md border border-outline-variant bg-surface-container-low flex flex-col divide-y divide-outline-variant">
            <label class="flex items-center justify-between gap-gutter-md p-gutter-lg cursor-pointer select-none">
              <span class="flex flex-col gap-0.5">
                <span class="font-title text-title-sm text-on-surface">Confirm before deleting</span>
                <span class="font-body text-body-sm text-on-surface-variant">Ask before removing rows, sections or resetting data.</span>
              </span>
              <input type="checkbox" data-setting="confirmDelete" ${settings.confirmDelete ? 'checked' : ''}
                class="w-4 h-4 rounded-sm border-outline-variant text-primary focus:ring-primary" />
            </label>
            <label class="flex items-center justify-between gap-gutter-md p-gutter-lg cursor-pointer select-none">
              <span class="flex flex-col gap-0.5">
                <span class="font-title text-title-sm text-on-surface">Reopen the last note on launch</span>
                <span class="font-body text-body-sm text-on-surface-variant">Otherwise DevPad++ always starts on example.md.</span>
              </span>
              <input type="checkbox" data-setting="reopenLastNote" ${settings.reopenLastNote ? 'checked' : ''}
                class="w-4 h-4 rounded-sm border-outline-variant text-primary focus:ring-primary" />
            </label>
          </div>
        </div>

        <div id="settings-updates" class="flex flex-col gap-gutter-md">
          <h3 class="font-headline text-headline-md text-on-surface">Updates</h3>
          <div class="rounded-md border border-outline-variant bg-surface-container-low p-gutter-lg flex flex-col gap-gutter-md">
            <div class="flex flex-wrap items-center justify-between gap-gutter-md">
              <div class="flex flex-col gap-0.5">
                <span class="font-title text-title-sm text-on-surface">Current version</span>
                <span class="font-mono text-mono-sm text-on-surface-variant">
                  v${esc(info.version || '1.0.0')} · ${update.packaged ? 'Installed build' : 'Development / browser preview'}
                </span>
              </div>
              <div class="flex flex-wrap items-center gap-gutter-xs">
                <button type="button" data-action="settings-check-updates" ${update.state === 'checking' ? 'disabled' : ''}
                  class="inline-flex items-center gap-gutter-xs bg-surface-container text-on-surface border border-outline-variant px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-surface-container-high disabled:opacity-50 disabled:cursor-not-allowed">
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
              } h-1.5 rounded-full bg-surface-container-high overflow-hidden">
                <div id="update-progress-bar" class="h-full bg-primary transition-all duration-300" style="width:${Number(
                  update.percent || 0
                )}%"></div>
              </div>
            </div>
            <p class="font-body text-body-sm text-on-surface-variant border-t border-outline-variant pt-gutter-md">
              Auto-update uses the feed configured for this build (<span class="font-mono text-mono-sm">build.publish</span>
              in package.json, or <span class="font-mono text-mono-sm">DEV_PAD_UPDATE_URL</span>). Installer builds update in
              place; portable builds do not auto-update.
            </p>
          </div>
        </div>

        <div id="settings-about" class="flex flex-col gap-gutter-md">
          <h3 class="font-headline text-headline-md text-on-surface">About</h3>
          <div class="rounded-md border border-outline-variant bg-surface-container-low p-gutter-lg flex flex-col gap-gutter-md">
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
            <div class="pt-gutter-md border-t border-outline-variant flex flex-wrap items-center justify-between gap-gutter-md">
              <span class="font-body text-body-sm text-on-surface-variant">Restore the built-in example note and snippets.</span>
              <button type="button" data-action="settings-reset-example"
                class="inline-flex items-center gap-gutter-xs bg-surface-container text-error border border-outline-variant px-gutter-sm py-gutter-xs rounded font-label text-label-sm hover:bg-error-container hover:text-on-error-container">
                ${ICON('refresh', 14)}<span>Reset example data</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>`;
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
    applyVisibility();
    syncToggleButton(tab);

    if (state.pendingFocus) {
      const target = $(state.pendingFocus);
      state.pendingFocus = null;
      if (target) target.focus();
    }
  }

  function syncToggleButton(tab) {
    const isRaw = tab.type === 'smart' && state.workspace.view === 'raw';
    $('#toggle-raw-label').textContent = isRaw ? 'Smart editor' : 'Raw notepad';
    $('#toggle-raw-icon').textContent = isRaw ? 'data_object' : 'code';
    $('#raw-toggle-wrap').classList.toggle('hidden', tab.type !== 'smart');
  }

  function renderStatus(tab, lineCount, tokenCount) {
    const left = $('#status-left');
    if (tab.type === 'smart' && state.workspace.view === 'raw') {
      const raw = tab.rawText || '';
      left.innerHTML = `<span>Ln ${lineCount}, Col 1</span><span>${raw.length} characters</span>`;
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
    if (tab.type === 'settings') {
      left.innerHTML = `<span>Settings</span><span>Stored locally</span>`;
      return;
    }
    left.innerHTML = `<span>${(tab.cards || []).length} snippets</span><span>${new Set(
      (tab.cards || []).map((card) => card.lang)
    ).size} languages</span>`;
  }

  function render(options = {}) {
    const tab = activeTab();
    if (!tab) return;
    closeTabMenu();
    renderTabsStrip(tab);
    renderSidebar(tab);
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
        if (visible && row.classList.contains('snippet-card') && state.ui.snippetTag !== 'all') {
          visible = (row.dataset.tags || '').split(/\s+/).includes(state.ui.snippetTag);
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
        state.ui.snippetTag !== 'all' ||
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
  }

  /* ------------------------------------------------------------------ */
  /* API tester                                                         */
  /* ------------------------------------------------------------------ */

  function findSection(sectionId) {
    const tab = activeTab();
    if (tab.type !== 'smart') return null;
    return tab.sections.find((section) => section.id === sectionId) || null;
  }

  function buildCurl(section) {
    const api = section.api || {};
    const parts = [`curl -X ${api.method || 'GET'} "${api.url || ''}"`];
    for (const header of api.headers || []) {
      const key = String(header.key || '').trim();
      if (key) parts.push(`-H "${key}: ${header.value || ''}"`);
    }
    return parts.join(' \\\n  ');
  }

  function readApiInputs(section) {
    const sectionEl = document.getElementById(`sec-${section.id}`);
    if (!sectionEl) return;
    const method = $('[data-api-method]', sectionEl);
    const url = $('[data-api-url]', sectionEl);
    if (method) section.api.method = method.value;
    if (url) section.api.url = url.value;
    $$('[data-api-header-index]', sectionEl).forEach((input) => {
      const index = Number(input.dataset.apiHeaderIndex);
      const field = input.dataset.apiHeaderField;
      if (section.api.headers[index] && (field === 'key' || field === 'value')) {
        section.api.headers[index][field] = input.value;
      }
    });
  }

  function updateApiDom(section) {
    const runtime = apiRuntimeFor(section);
    const sectionEl = document.getElementById(`sec-${section.id}`);
    if (!sectionEl) return;
    const status = $('[data-api-status]', sectionEl);
    const latency = $('[data-api-latency]', sectionEl);
    const body = $('[data-api-body]', sectionEl);
    if (status) {
      status.textContent = runtime.statusText;
      status.className = `inline-flex items-center px-gutter-sm py-0.5 rounded-sm ${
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
    readApiInputs(section);
    const sectionEl = document.getElementById(`sec-${section.id}`);
    const status = sectionEl ? $('[data-api-status]', sectionEl) : null;
    if (status) {
      status.textContent = 'Sending…';
      status.className = 'inline-flex items-center px-gutter-sm py-0.5 rounded-sm bg-surface-container-high text-on-surface-variant font-mono text-mono-sm';
    }

    const headers = {};
    for (const header of section.api.headers || []) {
      const key = String(header.key || '').trim();
      if (key) headers[key] = String(header.value || '');
    }

    let result;
    if (desktop?.request) {
      result = await desktop.request({
        method: section.api.method,
        url: section.api.url,
        headers,
      });
    } else {
      await new Promise((resolve) => setTimeout(resolve, 350));
      result = {
        ok: true,
        status: section.api.method === 'POST' ? 201 : 200,
        statusText: section.api.method === 'POST' ? 'Created' : 'OK',
        headers: {},
        body: JSON.stringify({ method: section.api.method, status: 'ok', version: '1.2.3' }, null, 2),
        sizeBytes: 1229,
        timeMs: 90 + Math.floor(Math.random() * 120),
      };
    }

    const runtime = runtimeFromResult(result);
    state.apiRuntime.set(section.id, runtime);
    updateApiDom(section);
    markDirty();
    showToast(`${section.api.method} ${section.api.url} → ${runtime.statusText}`);
  }

  /* ------------------------------------------------------------------ */
  /* Notifications & commands                                           */
  /* ------------------------------------------------------------------ */

  function openNewNoteModal() {
    const modal = $('#smart-paste-modal');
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

    state.workspace.tabs.push(tab);
    state.workspace.activeTabId = tab.id;
    state.workspace.view = 'smart';
    state.ui.filter = 'all';
    state.ui.search = '';
    $('#global-search').value = '';
    closeNewNoteModal();
    markDirty();
    render({ resetScroll: true });
    showToast(`Created smart note: ${title}`);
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
          controls: null,
          rows: [],
        },
      ],
    };
  }

  function removeTab(tabId) {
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
    const index = state.workspace.tabs.findIndex((entry) => entry.id === tabId);
    if (index === -1) return;
    const source = state.workspace.tabs[index];
    if (source.type === 'settings') return;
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
    withConfirm('Delete note?', `Permanently remove “${tab.title}” from the workspace? This cannot be undone.`, () => {
      removeTab(tabId);
      showToast(`Deleted ${tab.title}`);
    });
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
    if (!tab) return;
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
    if (!tab || tab.type === 'settings') return;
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

  function applyUpdateDom() {
    const status = document.getElementById('update-status-text');
    if (!status || !document.getElementById('settings-updates')) return;
    const update = state.update;
    const defaultMessage = update.packaged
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
      checkBtn.disabled = update.state === 'checking';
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

  function deleteRow(rowId) {
    const tab = activeTab();
    if (tab.type !== 'smart') return;
    const section = tab.sections.find((entry) => (entry.rows || []).some((row) => row.id === rowId));
    if (!section) return;
    const row = section.rows.find((entry) => entry.id === rowId);
    if (!row) return;

    withConfirm('Delete item?', `Remove “${rowLabel(row)}” from ${section.title}?`, () => {
      section.rows = section.rows.filter((entry) => entry.id !== rowId);
      if (['credential', 'link', 'env', 'snippet'].includes(section.kind)) {
        section.meta = D.metaForKind(section.kind, D.sectionTokenCount(section));
      }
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
      { action: 'menu-duplicate', icon: 'content_copy', label: 'Duplicate', disabled: isSettings },
      { action: 'menu-rename', icon: 'edit', label: 'Rename…' },
      { action: 'menu-export', icon: 'save', label: 'Export note…', disabled: isSettings },
      { separator: true },
      { action: 'menu-delete', icon: 'delete', label: 'Delete note…', danger: true },
    ];

    const menu = $('#tab-menu');
    menu.innerHTML = items
      .map((item) => {
        if (item.separator) return '<div class="my-1 border-t border-outline-variant"></div>';
        return `<button type="button" role="menuitem" data-action="${item.action}" data-tab-id="${esc(tabId)}" ${
          item.disabled ? 'disabled' : ''
        } class="w-full flex items-center gap-gutter-sm px-gutter-md py-1.5 font-label text-label-lg text-left ${
          item.danger
            ? 'text-error hover:bg-error-container hover:text-on-error-container'
            : 'text-on-surface hover:bg-surface-container'
        } disabled:opacity-40 disabled:cursor-not-allowed">
          ${ICON(item.icon, 16)}<span>${esc(item.label)}</span>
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
    state.workspace.activeTabId = tabId;
    state.ui.filter = 'all';
    state.ui.envFilter = 'all';
    state.ui.snippetTag = 'all';
    state.ui.libLang = 'all';
    state.ui.envFormOpen = false;
    state.scrollTop = 0;
    markDirty();
    render({ resetScroll: true });
  }

  function toggleRawView() {
    const tab = activeTab();
    if (tab.type !== 'smart') return;
    state.workspace.view = state.workspace.view === 'raw' ? 'smart' : 'raw';
    state.scrollTop = 0;
    state.pendingFocus = state.workspace.view === 'raw' ? '#raw-editor-textarea' : null;
    markDirty();
    render({ resetScroll: true });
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

  function addEnvVariable() {
    const keyInput = $('#new-env-key');
    const valueInput = $('#new-env-val');
    const scopeInput = $('#new-env-scope');
    if (!keyInput || !valueInput) return;
    const key = (keyInput.value || '').trim().toUpperCase();
    const value = (valueInput.value || '').trim();
    const scope = scopeInput?.value === 'PROD' ? 'PROD' : 'STAGING';
    if (!key || !value) {
      showToast('Enter both a key and a value');
      return;
    }

    const tab = activeTab();
    let target = tab.sections.find((section) => section.controls === 'env' || section.kind === 'env');
    if (!target) {
      target = {
        id: D.uid('sec'),
        kind: 'env',
        title: 'Environment Variables Manager',
        icon: 'terminal',
        headingSize: 'sm',
        meta: '',
        badge: null,
        controls: 'env',
        rows: [],
      };
      tab.sections.push(target);
    }

    target.rows.push({ id: D.uid('row'), type: 'env', key, value, scope });
    target.meta = D.metaForKind('env', target.rows.length);
    state.ui.envFormOpen = false;
    markDirty();
    render();
    showToast(`Added variable ${key}`);
  }

  function rebuildRawView() {
    const tab = activeTab();
    if (tab.type !== 'smart') return;
    withConfirm(
      'Rebuild smart view?',
      'This replaces the current sections of this note with the content parsed from the raw text.',
      () => {
        tab.sections = D.parseRawNote(tab.title, tab.rawText || '');
        state.workspace.view = 'smart';
        state.ui.filter = 'all';
        markDirty();
        render({ resetScroll: true });
        showToast(`Rebuilt ${tab.sections.length} sections`);
      },
      'Rebuild'
    );
  }

  function handleMenuCommand(command) {
    switch (command) {
      case 'new-note':
        openNewNoteModal();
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
        else if (action === 'menu-rename') openRenameModal(tabId);
        else if (action === 'menu-export') exportTab(tabId);
        else if (action === 'menu-delete') deleteNoteById(tabId);
        break;
      }
      case 'filter-kind': {
        state.ui.filter = target.dataset.filter || 'all';
        if (state.workspace.view === 'raw') state.workspace.view = 'smart';
        render();
        break;
      }
      case 'toggle-raw': {
        toggleRawView();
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
              link.classList.toggle('text-on-surface', link === target);
              link.classList.toggle('bg-surface-container', link === target);
              link.classList.toggle('font-medium', link === target);
              link.classList.toggle('text-on-surface-variant', link !== target);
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
          if (!textSpan) return;
          const original = textSpan.textContent;
          textSpan.textContent = 'Copied';
          target.classList.add('bg-secondary-container', 'text-on-secondary-container', 'border-secondary');
          setTimeout(() => {
            textSpan.textContent = original;
            target.classList.remove('bg-secondary-container', 'text-on-secondary-container', 'border-secondary');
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
        openNewNoteModal();
        break;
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
      case 'snippet-tag':
        state.ui.snippetTag = target.dataset.snippetTag || 'all';
        render();
        break;
      case 'lib-lang':
        state.ui.libLang = target.dataset.libLang || 'all';
        render();
        break;
      case 'env-add-toggle':
        state.ui.envFormOpen = !state.ui.envFormOpen;
        render();
        if (state.ui.envFormOpen) state.pendingFocus = '#new-env-key';
        break;
      case 'env-save':
        addEnvVariable();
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
      case 'api-add-header': {
        const section = findSection(target.dataset.sectionId);
        if (!section) break;
        section.api.headers.push({ key: '', value: '' });
        state.pendingFocus = `[data-api-header-index="${section.api.headers.length - 1}"][data-api-header-field="key"]`;
        markDirty();
        render();
        break;
      }
      case 'api-del-header': {
        const section = findSection(target.dataset.sectionId);
        if (!section) break;
        section.api.headers.splice(Number(target.dataset.index), 1);
        markDirty();
        render();
        break;
      }
      case 'api-copy-curl': {
        const section = findSection(target.dataset.sectionId);
        if (!section) break;
        readApiInputs(section);
        copyText(buildCurl(section), 'API cURL command');
        break;
      }
      case 'api-copy-json': {
        const section = findSection(target.dataset.sectionId);
        if (!section) break;
        const runtime = state.apiRuntime.get(section.id);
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
      case 'save-raw':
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
    const setting = event.target.closest('input[data-setting]');
    if (setting) {
      const key = setting.dataset.setting;
      if (key === 'confirmDelete' || key === 'reopenLastNote') {
        state.workspace.settings[key] = setting.checked;
        markDirty();
        showToast('Settings saved');
      }
      return;
    }

    const checkbox = event.target.closest('input[data-action="qa-toggle"]');
    if (!checkbox) return;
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

  function onInput(event) {
    const target = event.target;

    if (target.id === 'global-search') {
      state.ui.search = target.value;
      if (state.workspace.view === 'raw') {
        state.workspace.view = 'smart';
        render();
      } else {
        applyVisibility();
      }
      return;
    }

    if (target.id === 'raw-editor-textarea') {
      const tab = activeTab();
      if (tab.type !== 'smart') return;
      tab.rawText = target.value;
      markDirty();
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
      const index = Number(target.dataset.apiHeaderIndex);
      const field = target.dataset.apiHeaderField;
      if (section.api.headers[index] && (field === 'key' || field === 'value')) {
        section.api.headers[index][field] = target.value;
        markDirty();
      }
      return;
    }

    if (target.matches('[data-api-url],[data-api-method]')) {
      const section = findSection(target.closest('.smart-block')?.dataset.sectionId);
      if (!section) return;
      readApiInputs(section);
      markDirty();
    }
  }

  function onKeyDown(event) {
    // Always keep a keyboard escape hatch for closing the desktop window.
    if (desktop && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'w') {
      event.preventDefault();
      desktop.close();
      return;
    }

    if (event.key === 'Escape') {
      closeNewNoteModal();
      closeEnvExportModal();
      closeTabMenu();
      closeRenameModal();
      closeConfirm();
      return;
    }

    const modal = $('#smart-paste-modal');
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && modal && !modal.classList.contains('hidden')) {
      event.preventDefault();
      createNoteFromModal();
      return;
    }

    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && $('#new-env-val') === document.activeElement) {
      event.preventDefault();
      addEnvVariable();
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
        openNewNoteModal();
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

    document.addEventListener('contextmenu', (event) => {
      const tab = event.target.closest('#tab-list [data-tab-id]');
      if (!tab) return;
      event.preventDefault();
      openTabMenu(tab.dataset.tabId, event.clientX, event.clientY);
    });

    document.addEventListener('mousedown', (event) => {
      if (!event.target.closest('#tab-menu')) closeTabMenu();
    });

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

    if (!state.workspace.settings.reopenLastNote) {
      const example = state.workspace.tabs.find((tab) => tab.id === 'example') || state.workspace.tabs[0];
      state.workspace.activeTabId = example.id;
    }

    render({ resetScroll: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
