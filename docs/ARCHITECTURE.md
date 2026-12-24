# Architecture

DevPad++ is an Electron desktop app with a plain-JavaScript renderer. There is no framework
and no bundler at runtime: Tailwind is compiled ahead of time and the renderer scripts are
classic scripts attached to `window.DevPad`.

```
┌────────────────────────────── Electron main ──────────────────────────────┐
│ main.js  window/menu/IPC · clipboard · files/folders · HTTP · updater       │
│ store.js atomic JSON workspace + window state                               │
└───────────────▲───────────────────────────────────────────┬────────────────┘
                │ ipcMain.handle / webContents.send          │ preload contextBridge
┌───────────────┴───────────────────────────────────────────▼────────────────┐
│ Renderer (sandboxed, contextIsolation, no Node)                            │
│ index.html shell → app.js renders from model.js → styles/app.css           │
│ themes.js sets CSS variables · theme-boot.js applies the cached palette    │
└────────────────────────────────────────────────────────────────────────────┘
```

## Main process (`src/main`)

| File | Responsibility |
| --- | --- |
| `main.js` | Creates the frameless window, restores bounds, builds the menu, registers IPC handlers, proxies API requests, runs `electron-updater`, validates every sender |
| `preload.js` | Exposes a minimal `window.desktop` API via `contextBridge` |
| `store.js` | `JsonStore` with atomic write (`.tmp` + rename) for `workspace.json` and `window-state.json` |

Window chrome is custom (`frame: false`): the header is a drag region and the minimize /
maximize / close buttons call IPC. The shell is `position: fixed`; only the editor and sidebar
scroll, so the titlebar controls can never scroll out of reach.

## Renderer (`src/renderer`)

- `model.js`
  - `DEFAULT` example workspace (`example.md` plus document, command and snippet tabs).
  - `normalizeWorkspace()` validates/upgrades stored state (`version: 2`) into
    workspace → projects → tabs, wraps legacy top-level tabs in a starter workspace/project, and
    keeps one project/tab minimum. A version mismatch falls back to the example workspace.
  - `parseEnvText()` / `serializeEnvText()` implement the project `.env` line model: entries,
    commented entries, generic comments, blanks and other lines, preserving CRLF/LF and raw
    values unless edited.
  - `normalizeTags()` upgrades legacy string tags to `{ text, color, icon }` objects on sections
    and rows. Section icons are validated against the bundled Material Symbols subset
    (`SECTION_ICON_CHOICES`) and fall back to the behaviour default.
  - `parseRawNote()` turns pasted text into sections/rows: `## headings`, URLs, emails +
    `Password - …`, `KEY=value`, shell commands, labels and notes. Fenced `release` blocks
    (with `key: value` lines) become release rows; `parseReleaseBlock()` /
    `normalizeReleaseFields()` keep their fields normalised.
  - Export helpers (`serializeTab`, `sectionsToMarkdown`, `exportFileName`) and token counts
    (including `counts.release`).
  - `renderMarkdown()` / `renderMarkdownInline()` render raw note Markdown for the **View as
    Markdown** preview (headings, inline formatting, lists/task lists, blockquotes, fenced code,
    tables, autolinks); HTML is escaped, metadata comments are skipped and links are limited to
    `http(s)`/`mailto`. `options.renderCode(code, lang)` plugs in the app's syntax highlighter.
- `themes.js`
  - Built-in `THEME_SPECS` (palette + optional role overrides), colour maths (mix/lighten/darken,
    WCAG luminance/contrast), token derivation and theme JSON import/export.
  - Applies a resolved theme by writing `R G B` custom properties such as `--color-primary`,
    `--color-surface-container-low` and `--color-on-surface` on `<html>`.
- `theme-boot.js`
  - Runs in `<head>` and applies the cached `devpad.theme-cache` palette before `app.js` boots,
    avoiding a flash of the default theme. `app.js` refreshes the cache on every theme change.
- `app.js`
  - Renders tabs, workspace/project sidebar, filter toolbar, sections/rows and dialogs from the
    workspace model.
  - Owns UI state (active tab, filters, search, API responses, update status, edit draft, per-project
    env editor state).
  - Workspace/project CRUD in the sidebar (selector, add/edit/delete, deletion safeguards) and
    per-project `.env` tabs with search, inline key/value editing, select/copy, comment toggles,
    add/remove, reload/save and browser fallbacks.
  - Event delegation for copy/reveal/open/delete/edit/duplicate/context-menu/settings actions.
  - Section behaviour presets (`kind` + `controls`) drive the per-section UI; the new-section and
    add-item dialogs reuse the polished edit dialog (grouped fields, behaviour cards, custom
    icon-dropdowns, colour/icon tag composer with live preview), and API sections render multiple
    requests/responses. `controls === 'release'` renders the prod-release tracker: service/status
    filter dropdowns, **Add release** / **Copy active** header actions, release rows with status,
    build type, date, artifact/URL copy buttons, and **Set active** / **Rollback** actions that
    keep a single active release per service + environment (rollback reactivates the previous
    release).
  - Raw notepad has a **View as Markdown** toggle (`state.ui.rawMarkdownPreview`, reset when
    leaving raw mode or switching tabs). The preview replaces the textarea with a scrollable
    `.markdown-preview` container rendered by `D.renderMarkdown(raw, { renderCode:
    highlightMarkdownCode })`; **Copy Markdown** copies `stripRawMeta(raw)` and the toolbar keeps
    Auto-format / Rebuild smart view / Save available so formatted drafts preview live.
  - Settings → Appearance renders built-in/custom theme cards, opens the theme builder dialog and
    persists `settings.themeId` + `settings.customThemes`.
  - HTML5 drag & drop reorders tabs and sections; pointer-event dragging reorders rows and moves
    them between sections.
  - Persists debounced state through `window.desktop.saveState`.
- `index.html` shell: header, tab strip, sidebar, editor host, modals (new note, rename, edit,
  theme, workspace/project, confirm, `.env` export), hidden env file input, tab menu and toast.
- `styles/input.css` → `styles/app.css` (generated by Tailwind). Every semantic colour maps to a
  CSS variable (`rgb(var(--color-…)) / <alpha-value>`), custom component styles use the same
  variables, and the Tailwind radius scale is zeroed except for `rounded-full` badges/tags.
  Fonts are bundled under `fonts/` so the app works offline.

## Workspace model

```jsonc
{
  "version": 2,
  "activeWorkspaceId": "workspace-default",
  "activeProjectId": "project-example",
  "activeTabId": "example",
  "view": "smart",
  "settings": {
    "defaultSaveDir": "",
    "confirmDelete": true,
    "reopenLastNote": true,
    "themeId": "slate-mint",       // built-in id or a custom theme id
    "customThemes": []             // [{ id, name, mode, palette, roles?, colors? }]
  },
  "workspaces": [
    {
      "id": "workspace-default",
      "name": "My Workspace",
      "activeProjectId": "project-example",
      "projects": [
        {
          "id": "project-example",
          "name": "Example project",
          "envPath": "",           // absolute path to a .env file, or ""
          "activeTabId": "example",
          "tabs": [ /* same tab objects as the top-level mirror below */ ]
        }
      ]
    }
  ],
  // Top-level tabs/activeTabId mirror the active project; save syncs them.
  "tabs": [
    {
      "id": "example",
      "title": "example.md",
      "icon": "description",
      "type": "smart",            // smart | doc | library | settings | env
      "rawText": "## Getting started\n…",
      "sections": [
        {
          "id": "sec-demo",
          "kind": "credential",   // command | link | credential | env | snippet | api | release | note
          "title": "Demo accounts",
          "outlineLabel": "Demo Accounts",
          "headingSize": "sm",
          "meta": "4 accounts",
          "badge": { "text": "EXAMPLE", "tone": "status" },
          "tags": [{ "text": "demo", "color": "primary", "icon": "science" }],
          "color": "primary",      // section accent colour (tag palette) or "neutral"
          "controls": null,       // "env" | "snippets" | "api" | "release" — derived from behaviour
          "rows": [
            {
              "id": "cred-admin",
              "type": "credential",
              "email": "admin@example.com",
              "password": "Password123!",
              "badges": [{ "text": "ADMIN", "tone": "status" }],
              "tags": [{ "text": "admin", "color": "danger", "icon": "key" }]
            }
          ],
          "requests": [],         // API sections only
          "activeRequestId": "",  // API sections only
          "api": null             // present on kind === "api" (legacy mirror)
        }
      ]
    }
  ]
}
```

Row types: `command`, `check`, `link`, `credential`, `env`, `ssh`, `snippet`, `release`, `note`.
Sections with `controls` get the env manager, snippet tag filters, API tester UI or the prod
release tracker. Section behaviour is editable from the header settings dialog: the chosen preset
updates `kind` and `controls`, and keeps existing rows. API sections keep an ordered
`collections` name list (default `General`) and an array of requests
(`{ id, name, collection, method, url, headers, body, bodyType }`) plus `activeRequestId`; each
request has its own response runtime in the renderer. Collection names are trimmed, limited to 60
characters and deduped case-insensitively, and requests always reference an existing collection.
Release sections keep an array of release rows
(`{ id, service, build, env, version, image, date, status, server, region, url, commit, by, notes }`):
`build` is `docker | ec2 | ssh | k8s | serverless | other | <custom>`, `status` is
`active | staged | inactive | rolled_back`, and at most one row per service + environment stays
`active`.

A project's `.env` tab is a lightweight `{ id, title: ".env", icon: "key", type: "env" }` entry.
It is not a note: rename, duplicate and export are disabled for it, and its content lives in the
project's real env file rather than in `workspace.json`.

### Workspace tree and migration

`normalizeWorkspace()` accepts the legacy top-level `tabs` shape and wraps it in
`My Workspace → Project 1`, so existing installs keep their notes. New workspaces start with one
project and a starter note; new projects start with a starter note too. `state.workspace.tabs` and
`state.workspace.activeTabId` are runtime aliases for the active project; `syncActiveProjectAlias()`
runs before saves, renders and project switches so the tree and top-level mirror never drift.

`.env` paths are absolute strings on each project. The parser (`D.parseEnvText`) preserves
comments, blank lines, `export`, quoting, inline comments and CRLF/LF endings; the serializer
(`D.serializeEnvText`) only rewrites lines the user actually edited. See
[WORKSPACES.md](WORKSPACES.md) for the user-facing model and env format rules.

## Theming

- Built-in palettes live in `src/renderer/themes.js` (`THEME_SPECS`). The default `slate-mint`
  theme is the Color Hunt `37353e / 44444e / 715a5a / d3dad9` palette. Light, dark and custom
  themes all derive the same Material-style token set.
- `buildTheme()` resolves roles from the palette (or explicit `roles`/`colors` overrides), then
  derives containers, outlines, inverse colours and success/warning/error tokens with WCAG
  contrast safeguards. It then derives the 56 component tokens from those Material tokens (see
  `UI_TOKEN_GROUPS` / `createUiTokens()` — header, tabs, sidebar, menus, sections, copy buttons,
  icons, inputs, borders), applies overrides from `colors`, `ui` or `components`, and merges
  everything into one token set. `applyTheme()` writes the tokens to `<html>` as `R G B` CSS
  custom properties.
- Tailwind colours in `tailwind.config.js` reference those variables with
  `rgb(var(--color-…) / <alpha-value>)` (including `header-bg`, `tab-active-bg`, `sidebar-bg`,
  `menu-active-bg`, `section-header-bg`, `divider`, `copy-bg`, `icon`, `input-bg`, …); custom
  component CSS does the same. A theme change therefore repaints every utility class without a
  rebuild.
- The theme dialog edits the palette/mode plus the component tokens (`renderThemeUiFields()`);
  explicit component overrides survive palette/mode changes, per-token reset buttons remove a
  single override, **Reset overrides** clears them all, and **Copy JSON** exports the resolved
  token set via `serializeTheme()`.
- Custom themes are stored in `settings.customThemes`; `settings.themeId` selects either a
  built-in id or a custom id. `theme-boot.js` applies `localStorage['devpad.theme-cache']` before
  the renderer boots, then `app.js` applies the workspace theme and refreshes the cache.
- The shape language is square: the Tailwind radius scale is `0` and component CSS uses
  `border-radius: 0`. Only badges/tags use `rounded-full`.
- See [THEMES.md](THEMES.md) for the JSON formats, built-in palette table and the token reference.

## IPC surface

| Channel | Direction | Purpose |
| --- | --- | --- |
| `state:load` / `state:save` | invoke | Read/write the workspace JSON |
| `clipboard:write` | invoke | Native clipboard |
| `shell:open-external` | invoke | Open http(s)/mailto in the OS browser |
| `dialog:pick-folder` | invoke | Choose the default save folder |
| `dialog:pick-file` | invoke | Choose a `.env` or other text file |
| `file:read-text` | invoke | Read an absolute text path (2 MB cap, UTF-8) |
| `file:write-text` | invoke | Write an absolute text path (2 MB cap, UTF-8) |
| `file:save` | invoke | Save dialog + write export (`.env`, note) |
| `shell:open-path` | invoke | Open the app data folder |
| `api:request` | invoke | CORS-free HTTP request with timeout/size limits |
| `window:*` | invoke | Minimize, maximize, close, state |
| `update:check` / `update:download` / `update:install` | invoke | Auto-update actions |
| `update:current-status` | invoke | Last known updater state |
| `update:status` | main → renderer | Progress/availability events |
| `menu:command` | main → renderer | Menu shortcuts (new note, settings, …) |

Every invoke handler starts with `trusted(event)` and rejects untrusted senders.

## Persistence flow

1. A renderer action mutates the workspace object and calls `scheduleSave()` (350 ms debounce).
2. `state:save` serialises the workspace (max 8 MB) and `JsonStore` writes it atomically.
3. `saveState` is also triggered by tab switches, reorder, add/delete, settings toggles and API
   edits; `beforeunload` is not relied upon.
4. Window bounds are stored separately in `window-state.json` on close and validated against the
   current displays at startup.

## Smart-note round-trip

- Every GUI mutation calls `markDirty()`. While the smart editor is active, `markDirty()` runs
  `D.syncTabRawText(tab)`, so the tab's `rawText` is regenerated from `sections` before the
  debounced workspace save.
- `sectionsToMarkdown()` writes hidden HTML-comment metadata:
  - `<!-- devpad:section {…} -->` before each heading stores section id, behaviour, icon, heading
    size, tags, badge and API requests.
  - `<!-- devpad:row {…} -->` before each item stores the row id, row type, tags, credential
    badges, env/SSH scope and check state.
- Example:
  ```markdown
  <!-- devpad:section {"v":1,"id":"sec-links","kind":"link","title":"Project links"} -->
  ## Project links
  <!-- devpad:row {"v":1,"id":"link-docs","type":"link"} -->
  Docs: https://example.com/docs
  ```
- `parseRawNote()` consumes these comments. Visible Markdown still wins for editable content
  (headings, URLs, commands, variables, code); metadata restores GUI-only fields and stable ids.
- Opening **Raw notepad** first regenerates the raw text from the smart view. Editing raw text and
  choosing **Rebuild smart view** applies those visible edits. Switching back to the smart editor
  without rebuilding leaves the raw buffer untouched; the next GUI edit regenerates it.
- Raw/GUI mode is remembered per note: a note created with **New note** opens directly in the raw
  notepad (no dialog), and switching tabs restores the mode that note was last in. Both the note
  mode (`tab.view`) and each section's mode (`section.view`) are saved in the workspace, so they
  survive an app restart. **New section → Raw** toggles a single section to raw text with an
  **Apply** action that parses and rebuilds only that section.
- Raw editors paint `devpad:` metadata comments in a muted comment style and offer a **Metadata**
  toggle to hide them (`settings.hideRawMeta` is persisted). Edits made while hidden are merged
  back into the metadata by line position, so hiding never discards GUI-only data. Each raw editor
  has a drag grip at its bottom edge to resize it (double-click resets); a section in raw mode fills
  the editor viewport when it is the only section on the note.
- Raw editors use `highlighter.js` (`DevPad.highlight`) for VS Code-style syntax colouring:
  Markdown structure (headings, bold/emphasis with separate marker scopes, inline code, fences,
  links/images, lists, tasks, blockquotes, tables, rules) plus generic tokenizers for
  JavaScript/TypeScript, Python, JSON, SQL, Shell, PowerShell, YAML, INI/env, HTML, CSS, Java,
  C/C++, C#, Go, Rust, PHP, Ruby and Diff. Fenced Markdown blocks delegate to their declared
  language. The raw toolbar **Language** dropdown (`settings.rawEditorLanguage`: `auto` or a
  forced language, including an explicit `markdown` override) and **Syntax** toggle
  (`settings.rawHighlighting`) persist; snippet/command sections fall back to their stored
  language tag in auto mode. Token colours come from the independent editor syntax themes in
  `themes.js` (`--syntax-*` variables, 49 tokens incl. a dedicated Markdown group; see
  `docs/THEMES.md`) mapped to `.tok-*` classes in `styles/input.css` — the token CSS is
  deliberately **unlayered** because Tailwind purges `@layer` rules for dynamically generated
  class names. Raw HTML is always escaped.
- Raw editors implement VS Code-style editing commands: line cut/copy, move/copy line up/down,
  delete line, insert line above/below (keeping indentation), indent/outdent, toggle/add/remove
  line comment (`Ctrl+K` chord), jump to matching bracket, scroll line/page, word-wrap toggle
  (`Alt+Z`) and `Tab`/`Shift+Tab` indentation. A **Shortcuts** button in the raw toolbar lists them.
  The comment prefix follows the command tag (`#` for shells, `--` for SQL, none for JSON/text).
  The transparent textarea sits over a painted highlight layer that is re-rendered from the
  textarea's live value on every input (with the line-number gutter), so edits and line commands
  appear immediately. Dragging the resize grip pins the pane with `flex: 0 0 auto` so the inline
  height beats the default `flex-1` fill; double-click resets it.
- Command rows keep an optional label and a shell/tool tag (`bash`, `powershell`, `npm`, …) and
  support multi-line commands. They round-trip through fenced code blocks:
  ```markdown
  <!-- devpad:row {"v":1,"id":"row-deploy","type":"command","label":"Deploy","lang":"powershell"} -->
  ```powershell
  npm run build
  npm run deploy
  ```
  ```
- API requests carry a `body` and `bodyType` (`json` | `text` | `form`). The body is serialised as a
  fenced block after the request headers, and `readApiInputs` sends it for non-GET/HEAD methods
  (the main process already passed `options.body` to `net.fetch`). A `Content-Type` header is
  inferred from the body type when the user has not set one. GET and HEAD requests hide the Body
  editor; switching the method re-renders the panel.
- Release rows serialise their fields as a fenced `release` block after the row metadata comment
  (`service: FE`, `build: docker`, `env: PROD`, `version: v2.14.0`, `image: …`, `date: …`,
  `status: active`, `url: …`, `commit: …`, `by: …`, `notes: …`; multi-line notes continue as
  plain lines). Keys are written in the fixed `RELEASE_FIELD_ORDER` and only when
  non-empty; the visible block is the source of truth, so removed keys fall back to
  `RELEASE_DEFAULTS` (`build: docker`, `env: PROD`, `status: active`) instead of stale metadata.
- Pasting a `curl …` command into the API URL box is intercepted by `onPaste` and parsed with
  `D.parseCurlCommand()` (bash/zsh, PowerShell and cmd quoting, `$'…'` ANSI-C strings, `-X`,
  `-H`, `-d`/`--data*`, `-u` basic auth, `-H 'Cookie'`, `--url`, `-G`). Browser boilerplate
  headers emitted by Chrome's "Copy as cURL" (`sec-ch-ua*`, `sec-fetch-*`, `user-agent`,
  `accept-encoding`, `accept-language`, `priority`, `referer`, `origin`, `connection`,
  `content-length`, `host`, `upgrade-insecure-requests`, `cache-control`, `pragma`, `dnt`, `te`,
  `x-client-data` and HTTP/2 pseudo headers) are dropped while `Authorization`, `Content-Type`,
  `Accept`, `Cookie` and custom headers are kept; `parseCurlCommand` reports
  `removedHeaderCount`. The parsed method, URL, headers, body and body type replace the current
  request's fields, and a toast confirms the import and cleanup.
- API collections are stored per section (`section.collections` + `request.collection`) and
  canonicalised by `D.normalizeApiCollections` in `normalizeTabList` and `parseRawNote`; raw
  section metadata carries `collections` and each request's `collection`, so organisation
  survives raw Markdown editing and workspace reloads. The renderer keeps the active collection
  filter (`state.ui.apiCollection[sectionId]`) and inline collection form state in memory.
- Sections carry an accent colour (`section.color`, one of the tag colours) shown in the section
  header and outline entry; it is edited from the section dialog and stored in the section metadata.

## Note formatting

`formatPlainNote()` in the renderer model is the deterministic formatter behind **Auto-format**:

- Existing Markdown headings or `devpad:` metadata are preserved and canonicalised.
- Plain text is scanned into buckets: links, credentials, env/SSH, commands, snippets, API
  requests, checklists and notes.
- Credentials recognise email + `Password - …`; links recognise bare URLs, `Label: URL`,
  Markdown links and URL prefixes; env recognises `KEY=value` and `export KEY=value`; API
  recognises `METHOD URL` plus `Header: value` lines; fenced blocks become snippets.
- Buckets are emitted in a stable order with section icons, tags and metadata, making the result
  immediately useful in the smart editor.

Ollama support is optional and implemented in the main process:

- `ollama:status` checks `/api/tags`; `ollama:format` posts to `/api/generate`.
- `buildOllamaPrompt()` supplies the Markdown contract (section names, link/credential/env/
  command/snippet/API/checklist syntax) and explicitly forbids invented content or metadata.
- Renderer output is cleaned and passed through `formatPlainNote()` again, so the smart editor
  receives canonical metadata even when a local model ignores part of the formatting contract.
- Requests time out after 120 s (status after 5 s), prompts are capped at 120k characters, and
  responses at 5 MB. On failure the built-in formatter is used.

The raw formatter preview is held in `state.formatDraft` rather than `tab.rawText`; **Save
formatted** commits it, **Undo** discards it, and **Rebuild smart view** applies the preview to
the smart sections.

## Updates

- `electron-builder` produces an NSIS installer, its blockmap and `latest.yml`.
- `electron-updater` reads `app-update.yml` (generated from `build.publish`) or the feed override
  in `DEV_PAD_UPDATE_URL`. For a runtime override the app writes a small update config into the
  userData folder so portable/unpacked builds work too.
- Auto-download is off; the renderer shows “Download update”, then progress events, then
  “Restart & install” (`quitAndInstall`).
- The portable target sets `PORTABLE_EXECUTABLE_DIR`/`PORTABLE_EXECUTABLE_FILE`; the main process
  detects this and reports “installer required” instead of updating in place.
- Automatic checks run only when the packaged build has a non-placeholder feed.

## Packaging

`electron-builder` (configured in `package.json`) bundles `src/`, `package.json` and the icon
into `app.asar`, then creates:

- `release/DevPad++-Setup-<version>.exe` (NSIS, per-user install, choose folder)
- `release/DevPad++-Portable-<version>.exe`
- `release/latest.yml` + `.blockmap` for the update feed

Windows is the configured target (`npm run dist`). For macOS/Linux add the corresponding
`electron-builder` targets and icons.

See [DISTRIBUTION.md](DISTRIBUTION.md) for the GitHub Releases download flow, versioned asset
names, checksums, signing secrets and the manual release fallback.

## Security boundaries

- Sandboxed renderer, no Node, strict CSP, narrow preload API, sender-validated IPC.
- Protocols/paths are allow-listed before handing work to the OS.
- Project `.env` IPC requires an absolute path, a trusted sender and a 2 MB per-read/write cap.
- API tester is intentionally able to reach arbitrary HTTP(S) hosts; response bodies are capped
  at 1 MB and requests time out after 20 s.
- Secrets are stored in plain JSON locally and masked only in the UI (see SECURITY.md).
