<p align="center">
  <img src="build/icon.png" alt="DevPad++ bolt icon" width="112" />
</p>

<h1 align="center">DevPad++</h1>

<p align="center">
  <b>The supercharged notepad for developer projects.</b><br/>
  One portable Markdown note that holds your credentials, API requests, production releases,
  environment variables, commands, links, snippets and checklists — each as a live, purpose-built
  section instead of a separate tool.
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg" /></a>
  <a href="https://www.electronjs.org/"><img alt="Electron 45" src="https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=white" /></a>
  <a href="#download"><img alt="Platform Windows Ubuntu Linux" src="https://img.shields.io/badge/platform-Windows%20%7C%20Ubuntu%20%7C%20Linux-lightgrey.svg" /></a>
  <a href="CONTRIBUTING.md"><img alt="PRs welcome" src="https://img.shields.io/badge/PRs-welcome-brightgreen.svg" /></a>
</p>

<p align="center">
  <a href="https://github.com/omrajdorjee/devpad-plus/releases/download/v1.8.0/devpad-plus-setup-1.8.0.exe"><img alt="Download for Windows" src="https://img.shields.io/badge/Download_v1.8.0-Windows-0078D4?style=for-the-badge&logo=windows&logoColor=white" /></a>
  <a href="https://github.com/omrajdorjee/devpad-plus/releases/download/v1.8.0/devpad-plus_1.8.0_amd64.deb"><img alt="Download for Ubuntu" src="https://img.shields.io/badge/Download_v1.8.0-Ubuntu-E95420?style=for-the-badge&logo=ubuntu&logoColor=white" /></a>
  <a href="https://github.com/omrajdorjee/devpad-plus/releases"><img alt="All releases" src="https://img.shields.io/badge/All_releases-GitHub-444444?style=for-the-badge&logo=github&logoColor=white" /></a>
</p>

<p align="center">
  <img src="docs/screenshot.png" alt="DevPad++ smart workspace in Slate Mint" width="100%" />
</p>

<p align="center"><i>Smart workspace (Slate Mint) — sections with purpose-built controls, colour + icon tags, masked passwords and a live outline.</i></p>

---

---

## One note for your whole project

DevPad++ is built around a simple idea: **one note can be the complete workspace for a project**.
Instead of switching between a password manager, a Postman collection, a `.env` editor, a snippet
library and a scratch pad, keep **one DevPad++ note per project** and add a section for each kind
of detail. Every section renders its own controls while the project stays in a single file.

Why developers keep it open all day:

- **Pastes become structure** — drop in messy Notepad++ text and **Auto-format** (built-in) or
  your local Ollama model turns it into typed sections with credentials, env vars, commands and
  API requests already recognised.
- **It edits like VS Code** — the raw notepad has real syntax colours, a **View as Markdown**
  preview, and VS Code-style line commands (move/copy/delete lines, comments, bracket jump,
  word wrap) on both the whole note and any single section.
- **Two independent theme systems** — 11 app palettes with 56+ component colour tokens for the
  chrome, and a completely separate editor syntax theme (Dark+, Monokai, One Dark, GitHub Light,
  Solarized, Dracula, custom) with 49 tokens including full Markdown control. The footer shows
  both (**App:** / **Editor:**) and switches them instantly.
- **Stays local and portable** — everything lives in one local JSON workspace (plus your real
  `.env` files in place); notes export as readable Markdown with hidden metadata comments, so
  GUI-only fields survive raw editing.

| What the project needs | Section type | What the section gives you |
| --- | --- | --- |
| Accounts & logins | **Credentials** | Emails, masked passwords with reveal, role/status badges (ADMIN, Verified, …), one-click copy |
| API endpoints | **API tester** | Several requests per section, grouped into collections (e.g. User Management, Masters), method + URL, headers, JSON/Text/Form body, send & inspect responses, paste cURL to import (Chrome browser noise headers removed), copy cURL/JSON |
| Production releases | **Prod releases** | Service (FE/BE/MAIL/…), build type (Docker, manual EC2/SSH, Kubernetes, Serverless), image tag, app version, date selector, active status, server/region/URL/commit, filters, **Set active** / **Rollback**, copy buttons everywhere |
| Environment variables | **Environment & SSH** | `KEY=value` rows scoped STAGING/PROD with reveal, copy and `.env` export — or link the project's real `.env` file |
| Runbooks & shell commands | **Commands** | Optional label, shell/tool tag (`bash`, `powershell`, `npm`, …) and multi-line commands |
| Docs & dashboards | **Links** | Labelled URLs with **Open** and **Copy URL** |
| Reusable code | **Code snippets** | Language badge, syntax highlighting, tag filters and copy |
| Notes / QA steps | **Notes** | Plain notes and checklists with tickable items |

Everything is just sections in the one note:

- **Shape the note however you like** — reorder sections, drag items within or between sections,
  collapse any section to its raw Markdown with its own **Raw** toggle and rebuild it with
  **Apply**.
- **Make it scannable** — each section has an accent colour, icon, heading size and optional
  colour + icon tags; tags are searchable and filter snippets.
- **Search everything at once** — `Ctrl+K` and the filter chips scan credentials, links, commands,
  env vars, snippets, API requests and releases across all sections.
- **Single portable file** — notes are plain Markdown with hidden `<!-- devpad:… -->` metadata
  comments, so the whole project can be exported as one readable file and GUI-only fields (tags,
  API requests and bodies, colours, icons) survive raw editing and rebuilds.
- **One note per project** — each project in the sidebar keeps its own note tabs and optional
  `.env` file path; a starter note is created automatically when you add a project, and
  **New note** opens another tab in the same project directly in the raw editor.

---

## Download

**Windows 10/11 (x64) — no Node.js, npm, Git or build tools required.**

1. Open the [latest DevPad++ release](https://github.com/omrajdorjee/devpad-plus/releases/latest).
2. Download **`devpad-plus-setup-<version>.exe`** (installer). The release workflow also publishes
   **`devpad-plus-portable-<version>.exe`** for a no-install option.
3. Run the downloaded `.exe`.
   - The installer is per-user, does not require administrator rights, and creates Start Menu and
     desktop shortcuts.
   - The portable build runs directly from the `.exe` with no installation.
4. Uninstall the installer build from **Windows Settings → Apps** whenever you want.

**Ubuntu / Debian (Linux x64):**

1. Download **`devpad-plus_<version>_amd64.deb`** and install with
   `sudo apt install ./devpad-plus_<version>_amd64.deb`, or grab
   **`devpad-plus-<version>-x86_64.AppImage`** for a portable single file:
   `chmod +x devpad-plus-<version>-x86_64.AppImage` then run it.
2. Launch **DevPad++** from your applications menu (`.deb`) or run the AppImage directly. The
   `.deb` build does not auto-update — reinstall the latest `.deb` to update; data lives at
   `~/.config/DevPad++/workspace.json`.

Direct installer for the current **v1.8.0** release:

<https://github.com/omrajdorjee/devpad-plus/releases/download/v1.8.0/devpad-plus-setup-1.8.0.exe>

Direct asset URLs always include the tag:
`releases/download/v<version>/devpad-plus-setup-<version>.exe`.

- Installed builds auto-update from GitHub Releases. Releases created by the current workflow also
  include `SHA256SUMS.txt` if you want to verify the download.
- Data lives in `%APPDATA%\DevPad++\workspace.json` (both installer and portable builds).
- Builds are currently unsigned, so Windows SmartScreen may show a warning on first launch:
  choose **More info → Run anyway**. Release signing is supported by setting the
  `CSC_LINK` and `CSC_KEY_PASSWORD` repository secrets.

Releases published before the current workflow may only contain the versioned installer; the
latest release page always shows the available assets.

See [docs/DISTRIBUTION.md](docs/DISTRIBUTION.md) for release assets, versioned download URLs,
verification and signing details.

---

## Table of contents

- [One note for your whole project](#one-note-for-your-whole-project)
- [Download](#download)
- [Features by section type](#features-by-section-type)
- [Editor, themes and formatting](#editor-themes-and-formatting)
- [Tech stack](#tech-stack)
- [Quick start](#quick-start)
- [Using the app](#using-the-app)
- [Data, privacy and security](#data-privacy-and-security)
- [Build & distribute](#build-distribute)
- [Managing updates](#managing-updates)
- [Project structure](#project-structure)
- [Architecture](#architecture)
- [Contributing](#contributing)
- [Support](#support)
- [License](#license)

## Features by section type

### Credentials — accounts without the password-manager round trip

Emails with masked passwords (reveal on demand), role/status badges (ADMIN, Verified, …),
one-click **Copy** for email and password, edit/duplicate/delete, and tags. See the smart-view
screenshot above for the demo accounts section.

### API tester — Postman-style collections inside your note

- **Collections** (User Management, Masters, Payments, …) with tabs + counts, grouped chips in
  **All**, create/rename/delete, and per-request **Name** + **Collection** assignment.
- **Full request editor**: method, URL, headers, JSON/Text/Form body (hidden for GET/HEAD),
  live JSON validity hint, and a response panel with status, latency, size and pretty JSON.
- **Paste cURL to import** — bash/PowerShell/cmd quoting handled; Chrome "Copy as cURL" browser
  boilerplate headers (`sec-ch-ua*`, `sec-fetch-*`, `user-agent`, …) are stripped automatically.
- **Copy cURL / Copy JSON**, send via the Electron main process (no CORS), 20 s timeout, 1 MB cap.

### Prod releases — what is live, and how it got there

One row per deployment: **service** (FE/BE/MAIL/WORKER/… with custom values), **build type**
(Docker, manual EC2/SSH, Kubernetes, Serverless), **environment**, **version**, Docker
**image/tag**, **date** picker, **status**, server/region/URL/commit/deployed-by/notes. Filter by
service/status, **Set active**, **Rollback** to the previous release, and copy buttons everywhere
(version, image, `docker pull`, URL, commit, notes, active-releases summary). Raw mode stores
each release as a readable ```` ```release ```` fenced block.

### Environment & SSH — two ways to manage env vars

- **In-note manager**: `KEY=value` rows scoped STAGING/PROD with reveal/copy, add/delete, scope
  filters, and **Export .env** (preview first, then copy or save natively).
- **Project `.env` tab** (key button on a project): reads and writes the project's real file in
  place — search, edit, add, comment/uncomment, select, copy and save, preserving comments,
  blanks, `export` prefixes, quotes and line endings. Only the path is stored in DevPad.

<p align="center">
  <img src="docs/env-manager.png" alt="Project .env manager" width="100%" />
</p>

<p align="center"><i>Project environment manager — the real <code>.env</code> file, edited in place with commented variables kept visible.</i></p>

### Commands — labelled, tagged runbooks

Optional **label** and shell/tool **tag** (`bash`, `powershell`, `npm`, `docker`, `git`, … with
suggestions), **multi-line** commands with per-line numbers, copy, edit, duplicate and drag
between sections. Comment shortcuts in the raw editor follow the tag (`#` shells, `--` SQL).

### Links, snippets, notes & checklists

- **Links** — labelled URLs with **Open** and **Copy URL**, searchable and taggable.
- **Snippets** — language badge, syntax highlighting, tag filters and copy; the separate
  **Snippets Library** tab (`snippets.lib`) holds shared snippets across projects, filterable by
  language.
- **Notes / checklist** — plain notes and tickable QA items that persist in the note. Notes
  sections can instead switch to a single-document **Markdown view** (see below).

## Editor, themes and formatting

### Raw notepad — Markdown you can edit like code

<p align="center">
  <img src="docs/raw-editor.png" alt="Raw notepad with Markdown syntax highlighting" width="100%" />
</p>

<p align="center"><i>Raw notepad — Markdown scopes (headings, tasks, bold, code, links, tables) plus fenced TypeScript, all coloured by the independent editor theme. Toolbar: View as Markdown, Shortcuts, Metadata, Syntax, Language.</i></p>

Every note and every section flips between GUI widgets and raw Markdown (**Rebuild smart view** /
**Apply** re-parses). The raw editor paints hidden `<!-- devpad:… -->` metadata as muted comments
(toggle **Metadata** to hide it), keeps line numbers in sync while typing, and can be resized by
dragging its bottom edge. Raw/GUI mode is remembered per note and per section across restarts.

- **Syntax highlighting** for 21 languages (Markdown, JavaScript, TypeScript, Python, JSON,
  SQL, Shell, PowerShell, YAML, INI/env, HTML, CSS, Java, C/C++, C#, Go, Rust, PHP, Ruby, Diff)
  with a **Language** dropdown (Auto-detect or forced) and a **Syntax** on/off toggle — both
  remembered. Fenced blocks delegate to their declared language.
- **View as Markdown** renders a read-only preview (headings, lists/tasks, tables, blockquotes,
  highlighted code with copy buttons, safe links only). **Copy Markdown** copies the clean text
  without metadata.
- **VS Code-style commands** in both editors: cut/copy/move/copy-line, delete line, insert
  above/below, indent/outdent, jump to matching bracket, scroll line/page, comment chords
  (`Ctrl+K` …), `Ctrl+/`, and `Alt+Z` word wrap. The **Shortcuts** button lists them all.
- **Auto-format** classifies pasted text into typed sections with a Save/Undo preview; optionally
  route it through a **local Ollama** model (Settings → Local AI formatting, built-in formatter
  as fallback, nothing leaves your machine except to your own Ollama URL).

### Two theme systems: app chrome + editor syntax

The footer always shows both (**App:** / **Editor:**) — click either for the combined picker.

<p align="center">
  <img src="docs/settings.png" alt="Appearance settings with app themes" width="100%" />
</p>

<p align="center"><i>Appearance — 11 built-in app palettes (Slate Mint shown active) plus custom themes and JSON import/export.</i></p>

<p align="center">
  <img src="docs/syntax-themes.png" alt="Editor syntax theme presets" width="100%" />
</p>

<p align="center"><i>Editor syntax themes — Auto follows the app theme (Dark+/Light+); presets include Monokai, One Dark, GitHub Light, Solarized Dark and Dracula, plus fully custom themes.</i></p>

- **App themes** — 11 built-in light/dark palettes, a four-colour custom builder, live preview,
  **56 component colour tokens** (header, tabs, sidebar, menus, sections, copy buttons, icons,
  inputs, borders, …) and JSON import/export. See [docs/THEMES.md](docs/THEMES.md).
- **Editor syntax themes (independent)** — Dark+, Light+, Monokai, One Dark, GitHub Light,
  Solarized Dark, Dracula, or Auto; custom themes edit **49 tokens** (editor canvas, syntax
  scopes, and a dedicated **Markdown syntax** group: headings/markers, bold/emphasis + markers,
  inline code, fences, links, lists, blockquotes, tables, tasks, rules) with a live preview.
  Pair any editor theme with any app theme; snippet cards and Markdown preview code follow it too.

### Workspace highlights

- **Workspaces, projects and notes** — organise work in a three-level tree: a workspace holds
  projects, and each project keeps its own note tabs, active tab and optional `.env` path. Switch
  workspaces from the sidebar selector or projects with one click; create, rename and delete
  either level from the same panel. See [docs/WORKSPACES.md](docs/WORKSPACES.md).
- **Tabbed notes** with a project outline, project note list and status bar.
- **Drag tabs** in the header to arrange their order; drag sections or individual items (including
  moving items between sections) to reorganise a note.
- **Tab actions** on right-click: Close, Close others, Close to the right, Duplicate, Rename,
  Export note and Delete note (with confirmation). A hover ✕ is available on every tab.
- **New note** — opens a blank tab directly in the raw editor (like a regular notepad). The note
  button beside it opens the paste-and-parse dialog for **New smart note**, which turns raw
  Notepad++ text into sections and rows.
- **Raw notepad mode** — edit the underlying Markdown; **View as Markdown** renders it as a
  read-only preview and “Rebuild smart view” re-parses it back into sections. GUI edits are
  mirrored into hidden `<!-- devpad:section … -->` / `<!-- devpad:row … -->` metadata comments, so
  tags, icons, section behaviour, row IDs, section colours and API requests survive the raw
  round-trip. Metadata is shown as a muted comment and can be hidden with the **Metadata** toggle
  (edits are merged back); raw editors can be resized by dragging their bottom edge. Raw/GUI mode
  is remembered per note and per section (even after restarting the app), and each section also
  has its own **Raw** toggle with an **Apply** action to rebuild just that section. See
  [Raw editor and keyboard shortcuts](#raw-editor-and-keyboard-shortcuts).
- **Auto-format** — the toolbar formats pasted notes into typed sections (Overview, Links,
  Credentials, Environment variables, Commands, Code snippets, API requests, Checklist). The
  result appears as a preview with **Save formatted** / **Undo**, so you can reject it before it
  is committed. Existing headings and devpad metadata are preserved; formatting never calls an
  external service.
- **Local AI formatting** — optionally send the raw note to a local Ollama endpoint from
  **Settings → Local AI formatting**. The prompt supplies the section/link/credential/env/command/
  snippet/API contract, and the result is canonicalised through the same formatter so
  **Rebuild smart view** gets proper sections and metadata. See
  [Auto-format and local Ollama](#auto-format-and-local-ollama).
- **Inline editing** — every item has edit and duplicate buttons (or double-click its text), so
  commands, links, credentials, env vars, snippets and notes can be changed without leaving the
  smart editor. Section titles, icons, heading sizes and accent colours are editable the same way.
- **New section** — create a section from the subtoolbar, choose its behaviour (notes, commands,
  links, credentials, env & SSH, code snippets, API tester or prod releases) and add items with
  the section's `+` button (`+ Add release`, `+ Add API` or `+ Add variable` for the specialised
  sections).
- **Section settings** — the gear on every section header changes its behaviour, icon, heading
  size, accent colour and tags; switching behaviour swaps in the matching UI (env manager, snippet
  filters, API tester, prod releases, …) while keeping the existing rows. The **Duplicate** button
  clones a section as a new one next to it.
- **Project environment manager** — point a project at a real `.env` file, then read, search,
  edit, add, comment/uncomment, select, copy and save variables in a dedicated `.env` tab. Comments,
  blank lines, `export` prefixes, quotes, inline comments and CRLF/LF endings are preserved. The
  path is saved with the project; values stay in your file rather than the workspace JSON.
- **Colour + icon tags** — attach tags with a colour and a Material icon to items and sections to
  scan them faster; tags are searchable and snippets can be filtered by tag. Section-icon and
  tag-icon pickers render the actual icons in the dropdown, with a live tag preview.
- **Themes** — 11 built-in palettes (Slate Mint is the default and shown in the screenshots)
  with light/dark modes, a custom palette builder, per-component colour overrides and JSON
  import/export. The footer shows both the app theme (**App:**) and the independent editor
  syntax theme (**Editor:**); click either to open the theme picker and switch built-in or
  custom themes instantly. Beside the Material palette you can
  recolour the header, tab bar and tabs, sidebar,
  menu items, section and section-title backgrounds, row hover, copy buttons (including the
  Copied state), icons, inputs, scrollbars, text selection, code blocks and border separators,
  either from the theme dialog or from theme JSON. All colours are CSS variables, so switching a
  theme repaints the entire UI instantly. The interface uses square corners; badges and tags are
  the only pill-shaped elements. See [docs/THEMES.md](docs/THEMES.md).

### Smart tokens

| Token | What you can do |
| --- | --- |
| Credentials | Copy email/password, reveal masked password, show role/status badges (ADMIN, Verified, …), open the portal link |
| Links | Open the URL in your browser, copy it, delete with confirm |
| Commands / SSH | Add an optional label and shell/tool tag (`bash`, `powershell`, `npm`, `docker`, `git`, …), keep multi-line commands with per-line numbers, copy, delete with confirm |
| Environment variables | In-note env rows: add, filter STAGING/PROD, reveal, copy, export `.env`, delete |
| Code snippets | Tag filters, language badge, syntax highlighting, copy, delete |
| API tester | Organise requests into collections (create, rename, delete, filter via collection tabs; requests are grouped under collection headings in **All**), name requests, assign a collection per request, switch request chips, edit headers and a JSON/Text/Form request body (GET/HEAD requests have no body), paste a cURL command into the URL box to import method/URL/headers/body with Chrome browser noise headers removed, send requests, inspect each request's status/latency/size/JSON, copy cURL/JSON |
| Prod releases | Service, build type, environment, version, image tag, release date, active/staged/inactive/rolled-back status, server, region, URL, commit, deployed-by and notes; filter by service/status, Set active, Rollback to the previous release, copy version/image/pull command/server/URL/commit/notes or the active releases summary |
| Notes / checklist | Check off QA items, copy text, delete |

All tokens can be edited inline, duplicated and dragged into another section; each can carry
colour-coded tags with an icon.

- **Search** (`Ctrl+K`) filters rows live; chips filter by token type and environment.
- **Copy** uses the native clipboard and shows a toast; password values stay masked until revealed.
- **Export** note or `.env` through a native save dialog; files default to the configured folder.

### Desktop integration

- Frameless window with custom minimize/maximize/close controls, app icon and remembered bounds.
- Native menu with keyboard shortcuts, native file/folder dialogs and an external-browser link
  handler.
- Local JSON persistence for notes, order, settings, in-note env rows and window state. Project
  `.env` files are read/written in place; only their paths are stored in the workspace.
- Auto-update support through `electron-updater` and GitHub Releases (or any generic HTTPS feed).
- Offline: Tailwind is compiled locally and all fonts (Outfit, Geist, Geist Mono, Material
  Symbols) are bundled.

## Tech stack

| Layer | Technology |
| --- | --- |
| Shell | Electron 45 (main + sandboxed renderer, `contextIsolation`) |
| UI | Plain JavaScript + HTML, Tailwind CSS 3 (precompiled), Material Symbols |
| Fonts | Outfit, Geist, Geist Mono — bundled woff2 subsets |
| Persistence | Atomic JSON files in Electron `userData` |
| Packaging | electron-builder → Windows NSIS/portable + Ubuntu `.deb`/AppImage |
| Updates | electron-updater (GitHub Releases or generic feed) |
| CI/CD | GitHub Actions (CI packaging + tagged releases) |

## Quick start

> **End users:** use [Download](#download) above — you do not need to clone the repository or
> install Node.js. The steps below are for contributors and local development.

**Prerequisites:** Node.js 20 or newer and npm. Git is optional (needed to clone/contribute).

```powershell
git clone https://github.com/omrajdorjee/devpad-plus.git
cd devpad-plus
npm install
npm start
```

`npm start` compiles Tailwind automatically (`prestart`) and launches the app. The first run
downloads the Electron binary, so it can take a minute.

Other scripts:

| Script | Purpose |
| --- | --- |
| `npm run build:css` | Compile `styles/input.css` → `styles/app.css` |
| `npm run watch:css` | Rebuild CSS while editing markup |
| `npm run dev` | Launch Electron with DevTools opened |
| `npm run fonts` | Re-download the bundled web fonts (needs internet) |
| `npm test` | Run the model round-trip tests (`node --test`) |
| `npm run dist` | Build the Windows NSIS installer |
| `npm run dist:portable` | Build a single portable `.exe` |
| `npm run dist:all` | Build installer + portable `.exe` |
| `npm run dist:dir` | Unpacked build in `release/win-unpacked` (quick test) |
| `npm run release` | Build the installer plus `latest.yml` for the update feed |

## Using the app

### Workspaces and projects

- The sidebar shows **Workspace → Projects → Notes → Outline**. Use the workspace selector to
  switch context, and the `+` / pencil / trash buttons to create, rename and delete workspaces.
- Each workspace owns its projects. **New project** asks for a name and an optional `.env` path;
  **Project settings** (the tune button) renames the project or changes that path. Deleting a
  workspace or project only removes it from DevPad — files on disk are untouched.
- A project is created with a starter note. **New note** adds more tabs to the active project;
  each project remembers its own tab order and active tab.
- The key button on a project opens its **`.env`** tab. Choose a file once and DevPad remembers
  the path for that project. In the desktop app the file loads automatically; **Reload** re-reads
  it, **Open file** hands it to the OS editor, and **Save .env** writes your edits back.
- In the env tab you can filter lines, edit keys/values inline, **comment out/uncomment** variables,
  add or remove lines, select variables and copy a `.env` snippet or the whole file. Commented
  variables and `#` comments are rendered muted with a `#` marker. Comments, blank lines, `export`
  prefixes, quotes, inline comments and the original CRLF/LF line endings are preserved on save.
- In the browser preview the app cannot read an absolute path directly: use **Choose .env** to
  load a file and **Save .env** downloads the edited copy. See [docs/WORKSPACES.md](docs/WORKSPACES.md).

### Tabs and notes

- **example.md** is the smart editor; `config.env`, `workflows.md`, `commands.txt` and
  `snippets.lib` show the document and snippet-library views.
- **New note** (`Ctrl+N`) opens a blank tab directly in the raw notepad, like a regular text
  editor; switch each section to the GUI when you want widgets. The paste-and-parse dialog is
  still available from the note button next to **New note**. Recognised patterns: `## headings`,
  URLs, labels ending in `:`, emails followed by `Password - …`, `KEY=value`, shell commands and
  plain notes.
- **Right-click a tab** for close/duplicate/rename/export/delete. Deleting asks for confirmation
  (configurable in Settings).
- Closing the last tab opens a fresh blank note.

### Search, filters and deletion

- `Ctrl+K` focuses the global search; matching rows stay visible and empty sections hide.
- Filter chips: All, Credentials, Links, Commands, Env & SSH, Snippets, API, Releases.
- Env rows can be filtered by STAGING/PROD; snippets by tag; the library by language; prod
  releases by service and status from the dropdowns in the section header.
- Every row exposes edit, duplicate, drag and delete actions; section headers add settings and
  duplicate. Delete prompts unless you turn “Confirm before deleting” off in Settings.

### In-note environment sections and exports

- **Environment Variables Manager**: add variables inline, choose STAGING or PROD, reveal/copy
  values, delete them, and export the visible scope as a `.env` file. This manager lives inside a
  smart note. For reading and writing a project's real `.env` file, use the project's key button /
  `.env` tab (see [Workspaces and projects](#workspaces-and-projects)).
- **Export .env** shows the generated content first; **Copy .env** copies it, **Save file…** writes
  it through a native dialog using Settings → Default save folder.
- **Export note** (tab menu or `Ctrl+Shift+S`) saves Markdown/text for the current tab.

### Sections, items and tags

- **New section** in the subtoolbar creates a section and lets you pick its behaviour, icon,
  heading size and accent colour, plus tags. Use the section's `+` button to add an item (or
  `+ Add variable` / `+ Add API` / `+ Add release` for the env manager, API tester and prod
  releases).
- **Section settings** (gear on the section header) changes the behaviour preset — notes,
  commands, links, credentials, env & SSH, code snippets, API tester or prod releases — plus icon,
  heading size, accent colour and tags. The matching controls appear immediately and existing rows
  are kept.
- **Raw / GUI toggle** on every section header switches just that section between its widgets and
  its editable Markdown (with **Apply** to rebuild it). See
  [Raw editor and keyboard shortcuts](#raw-editor-and-keyboard-shortcuts).
- **Markdown view (Notes sections)** — sections whose behaviour is **Notes** get an extra
  **Markdown** toggle. With it on, the whole section renders as one Markdown document (headings,
  paragraphs, lists, quotes, tables, highlighted code) instead of one row per line, and raw edits
  save back as a single multi-line note — so long-form writing (project notes, specs, runbooks)
  stays one document. Turn it off to return to individual note/check rows. The mode persists with
  the section (including through raw Markdown round-trips).
- **Edit** (pencil) opens a type-aware inline editor, **Duplicate** clones the item or section,
  and the drag handle moves items within or between sections. Command items accept an optional
  **Label** (shown as a badge) and a **Tag** such as `bash`, `powershell`, `npm`, `docker` or
  `git`, with suggestions in the field; multi-line commands are supported.
- **Section colours** — choose Neutral, Primary, Secondary, Tertiary, Green, Amber or Red in the
  section dialog to tint the header accent bar, colour chip and the outline entry.

### Raw editor and keyboard shortcuts

The raw editor is the plain-Markdown view of a note or a single section: a transparent textarea
sits over a painted layer that dims hidden `<!-- devpad:… -->` metadata like comments and keeps
the line numbers in sync while you type. It is available at two levels:

- **Whole note** — the **Raw notepad** button in the subtoolbar (or `Ctrl+E`) toggles the entire
  note; **New note** opens a fresh tab directly in this mode. **View as Markdown**, **Auto-format**,
  **Rebuild smart view** and **Save** live in its toolbar.
  - **View as Markdown** renders the raw note as a read-only Markdown preview (headings,
    bold/italic/strikethrough, inline code, fenced code blocks with syntax highlighting and copy
    buttons, links, bullet/ordered/task lists, blockquotes, tables and horizontal rules). Raw HTML
    is escaped and only `http(s)`/`mailto` links are clickable; hidden `devpad:` metadata comments
    are not rendered. **Copy Markdown** copies the clean Markdown without the metadata comments;
    **Raw editor** switches back to the editable textarea.
- **Single section** — the **Raw** button on any section header swaps only that section.
  **Apply** parses the textarea and rebuilds that section; **GUI** returns to widgets. The choice
  is stored with the note/section, so it is restored when you reopen the app or switch tabs.

In both editors:

- **Metadata as comments** — `<!-- devpad:section … -->` / `<!-- devpad:row … -->` lines are
  painted in muted italic gray and always sit on their own line. The **Metadata** toggle hides
  them; edits made while hidden are merged back into the metadata by line position, so hiding
  never discards tags, icons, colours or API requests. The preference is remembered.
- **Language syntax highlighting** — the raw editor paints real VS Code-style colours for the
  note content (keywords, strings, numbers, comments, types, properties, operators, functions,
  variables, constants, HTML tags, regexes and diff additions/removals). Languages include
  Markdown, JavaScript, TypeScript, Python, JSON, SQL, Shell, PowerShell, YAML, INI/env, HTML,
  CSS, Java, C, C++, C#, Go, Rust, PHP, Ruby and Diff. The **Language** dropdown defaults to
  **Auto-detect** (Markdown structure wins for notes; snippet/command sections use their stored
  language tag), and **Syntax** toggles highlighting on/off. Both preferences are remembered.
  Fenced code blocks inside Markdown are highlighted in their own language, and the same palette
  colours snippet cards and Markdown preview code blocks.
- **Independent editor syntax themes** — editor colours are completely separate from the app
  theme. Pick from built-in VS Code-style presets (Dark+, Light+, Monokai, One Dark, GitHub
  Light, Solarized Dark, Dracula) or **Auto** (Dark+/Light+ follows the app theme), create your
  own with the syntax theme editor (49 tokens: editor canvas, syntax tokens, and a dedicated
  **Markdown syntax** group for headings, heading markers, bold, emphasis, bold/italic markers,
  inline code, code fences, link text/URLs, list markers, blockquotes, tables, task states and
  horizontal rules), or import/export syntax JSON. The footer shows both **App:** and
  **Editor:** theme names; click either to change it instantly. See [docs/THEMES.md](docs/THEMES.md).
- **Resizable panes** — drag the grip along the bottom edge to change the editor height (minimum
  112 px); double-click the grip to reset it. A single-section raw view fills the editor area.
- **Apply / Rebuild** — **Apply** rebuilds only the section it belongs to; **Rebuild smart view**
  re-parses the entire note into sections (with a confirmation prompt).
- **Shortcuts panel** — the **Shortcuts** button in the toolbar shows the command list below;
  word wrap toggles with `Alt+Z`.

The raw editor implements VS Code-style editing commands (`Ctrl` on Windows/Linux, `Cmd` on macOS):

| Shortcut | Action |
| --- | --- |
| `Ctrl+X` | Cut line (empty selection) |
| `Ctrl+C` | Copy line (empty selection) |
| `Alt+↑ / ↓` | Move line up/down |
| `Shift+Alt+↓ / ↑` | Copy line up/down |
| `Ctrl+Shift+K` | Delete line |
| `Ctrl+Enter` | Insert line below (keeps indentation) |
| `Ctrl+Shift+Enter` | Insert line above (keeps indentation) |
| `Ctrl+Shift+\` | Jump to matching bracket |
| `Ctrl+]` / `Ctrl+[` | Indent / outdent line |
| `Tab` / `Shift+Tab` | Indent / outdent line |
| `Home` / `End` | Go to beginning / end of line |
| `Ctrl+Home` / `Ctrl+End` | Go to beginning / end of file |
| `Ctrl+↑` / `Ctrl+↓` | Scroll line up/down |
| `Alt+PgUp` / `Alt+PgDn` | Scroll page up/down |
| `Ctrl+K Ctrl+C` | Add line comment |
| `Ctrl+K Ctrl+U` | Remove line comment |
| `Ctrl+/` | Toggle line comment |
| `Alt+Z` | Toggle word wrap |

The line-comment prefix follows the section's command tag: `#` for shells and PowerShell, `--`
for SQL, and no comment prefix for JSON/text snippets.

### API tester

- **Collections** — group requests inside an API section into collections such as **User
  Management**, **Masters** or **Payments**, like folders in Postman. The collection bar on the
  section shows **All** plus each collection with its request count:
  - **+ Collection** creates a new collection; **Create / Rename / Delete** controls are shown on
    the active collection chip. Deleting a collection moves its requests to the first remaining
    collection (at least one collection is always kept).
  - **All** shows every request grouped under its collection heading; selecting a collection
    filters the request chips to that collection and switches the editor to its first request.
  - **+ Add API** adds the new request to the selected collection. Inside the request editor,
    **Name** lets you name the request and the **Collection** dropdown moves it to another
    collection (choose **+ New collection…** to create one inline).
  - Collection names and assignments survive raw Markdown round-trips through the hidden section
    metadata (`collections` + each request's `collection` field).
- **Multiple requests per section** — request chips switch between requests; the ✕ on a chip
  removes it (at least one is kept). Each request keeps its own collection, name, method, URL,
  headers, body and last response.
- **Request fields** — choose the method, URL and headers, then add a body for POST, PUT, PATCH
  or DELETE. **Body** supports **JSON**, **Text** and **Form** modes with a live JSON validity
  hint; a matching `Content-Type` is inferred when you have not set one. GET and HEAD requests
  have no body: the body editor is hidden and the panel explains that it is not sent.
- **Paste a cURL command** into the URL box — like Postman, pasting a `curl …` command imports
  it: method, URL, headers, body and body type are filled in and the panel re-renders. The parser
  handles bash/zsh, PowerShell (backtick continuations) and cmd (caret continuations) quoting,
  `$'…'` ANSI-C strings, `-X`, `-H`, `-d`/`--data`/`--data-raw`/`--data-binary`/
  `--data-urlencode`, `-u` (Basic auth), `-b` Cookie, `-A` User-Agent, `-e` Referer, `--url`,
  `-I`, `-G`, and ignores common flags such as `--compressed` or `-L`. Pasting ordinary text is
  untouched.
- **Chrome "Copy as cURL" cleanup** — when cURL comes from Chrome DevTools' network panel,
  browser plumbing headers are removed automatically so the imported request stays clean:
  `sec-ch-ua*`, `sec-fetch-*`, `sec-purpose`, other `sec-*` and HTTP/2 pseudo headers,
  `user-agent`, `accept-encoding`, `accept-language`, `priority`, `referer`, `origin`,
  `connection`, `content-length`, `host`, `upgrade-insecure-requests`, `cache-control`, `pragma`,
  `dnt`, `te` and `x-client-data`. Meaningful headers such as `Authorization`, `Content-Type`,
  `Accept`, `Cookie` and custom `X-*` headers are kept. The import toast reports how many browser
  headers were removed.
- **Send** — requests execute in the Electron main process (no browser CORS restriction); the
  response panel shows status, latency, size and pretty-printed JSON. **Copy JSON** copies the
  response body; **Copy cURL** builds a ready-to-run command from the active request (including
  `--data-raw` when a body is set).
- Requests time out after 20 s and response bodies are capped at 1 MB.

### Prod releases

Keep a running history of what is deployed to production — one row per release record.

- **Fields** — **Service** (FE, BE, MAIL, WORKER, ADMIN, MOBILE, DB, INFRA, OTHER or any custom
  value), **Build type** (Docker, Manual · EC2, Manual · SSH, Kubernetes, Serverless, Other),
  **Environment** (PROD/STAGING), **Version / tag**, **Docker image / tag**, **Commit SHA**,
  **Release date** (native date picker, defaults to today), **Status** (Active, Staged, Inactive,
  Rolled back), **Server / instance / host**, **Region / zone**, **Live URL**, **Deployed by** and
  **Release / rollback notes**. Edit any row with the pencil or double-click, duplicate it to
  create the next version, or drag it to reorder.
- **Rows** — each record shows service, version, status, build type, environment, release date
  with relative age and tags, plus a detail strip with the Docker image, `docker pull` command,
  server, region, live URL, commit and deployed-by. Version, image, pull command, server, URL,
  commit and notes each have their own copy button; the URL also has **Open**.
- **Set active / Rollback** — each service + environment keeps one active release. **Set active**
  promotes a row and marks the previous active release for that service Inactive. **Rollback**
  marks the row as Rolled back and reactivates the most recent previous (non-rolled-back) release
  of the same service + environment. Saving a new or edited release as Active applies the same
  one-active-per-service rule.
- **Filters and copy** — filter the section by service and by status from the two dropdowns in
  the header. **Copy active** copies a Slack-ready summary of every active release. The
  subtoolbar adds a **Releases** chip for search and filtering across the note.
- **Raw format** — in raw mode each release is a fenced `release` block under its metadata
  comment:
  ````markdown
  <!-- devpad:row {"v":1,"id":"rel-fe","type":"release"} -->
  ```release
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
  ```
  ````
  Keys are `service`, `build`, `env`, `version`, `image`, `date`, `status`, `server`, `region`,
  `url`, `commit`, `by` and `notes`; `notes` may span multiple lines. The visible block always
  wins over metadata comments.

### Auto-format and local Ollama

- Open **Raw notepad** and choose **Auto-format**. The built-in formatter groups simple text into
  typed sections and shows a preview. Review it, then choose **Save formatted** or **Undo**.
- To use Ollama, install it, pull a model (for example `ollama pull llama3.2`), open
  **Settings → Local AI formatting**, set the URL/model, enable the toggle and use
  **Test connection**. Auto-format then asks the local model; if it is unavailable, DevPad falls
  back to the built-in formatter.
- Only the note text and formatting instructions are sent to the configured Ollama URL. No
  external AI service is used.

### Settings (`Ctrl+,`)

- **Appearance** — the footer shows both themes (**App:** and **Editor:**); click either for the
  quick picker dialog covering app themes and independent editor syntax themes. In Settings you
  can pick a built-in light/dark palette, create a custom app theme from four colours, fine-tune
  any component colour (header, tabs, sidebar, menus, sections, copy buttons, icons, inputs,
  borders, …), pick a syntax preset (Dark+, Monokai, One Dark, …) or build a custom syntax theme
  with full Markdown token control, or import/export theme JSON. Changes apply instantly. See
  [docs/THEMES.md](docs/THEMES.md).
- **Local AI formatting** — optional Ollama URL/model, connection test and enable toggle. See
  [Auto-format and local Ollama](#auto-format-and-local-ollama).
- **Default save folder** — native folder picker; used by `.env` and note exports. Clear it to be
  asked every time. The display shows `%APPDATA%`/`~` instead of your full home path.
- **App data folder** — shows where `workspace.json` lives and opens it in the file manager.
- **Confirm before deleting** and **Reopen the last note on launch** toggles (persisted).
- **Updates** — current version, update status, Check / Download / Restart & install.
- **Reset example data** restores the built-in workspace while keeping your settings.

### Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+K` | Focus global search |
| `Ctrl+N` | New note (opens in the raw editor) |
| `Ctrl+S` | Save workspace |
| `Ctrl+E` | Toggle raw notepad / smart editor for the current note |
| `Ctrl+Shift+E` | Open `.env` export |
| `Ctrl+Shift+S` | Export the current note |
| `Ctrl+,` | Open Settings |
| `Ctrl+W` | Close the app window |
| `Esc` | Close the open dialog or menu |

Inside the raw editor, VS Code-style editing commands (line move/copy/delete/insert, comments,
bracket jump, indent, word wrap, …) are available on both the whole-note and per-section raw
editors — see the full table in
[Raw editor and keyboard shortcuts](#raw-editor-and-keyboard-shortcuts).

## Data, privacy and security

All notes, settings and secrets are stored locally as plain JSON:

| OS | Location |
| --- | --- |
| Windows | `%APPDATA%\DevPad++\workspace.json` |
| macOS | `~/Library/Application Support/DevPad++/workspace.json` |
| Linux | `~/.config/DevPad++/workspace.json` |

Passwords are **masked only in the UI**. Anyone with access to your user profile can read the
file, so use full-disk encryption and avoid storing secrets you would not keep in a local notes
file. Window bounds live next to it in `window-state.json`.

Project environment files are different: DevPad stores only the configured path in
`workspace.json` and reads/writes the real file in place. Env values are never copied into the
workspace JSON. **Save .env** is an explicit write; **Reload** discards unsaved editor changes.

Security model:

- Sandboxed renderer with `contextIsolation: true`, no Node integration and a strict CSP.
- Narrow preload bridge (`window.desktop`); IPC handlers validate the sender.
- Links open in the OS browser and only `http(s)`/`mailto` are allowed.
- Save/open operations require native dialogs or absolute paths.
- Project `.env` reads/writes require an absolute path and are capped at 2 MB per operation.
- Ollama formatting is opt-in; note text goes only to the configured Ollama URL through the main
  process, with request/response size and timeout limits.
- Updates are fetched over HTTPS feeds and installed only on user action.

See [SECURITY.md](SECURITY.md) for reporting vulnerabilities and the full policy.

## Build & distribute

Windows targets are configured out of the box:

```powershell
npm run dist            # release\DevPad++-Setup-<version>.exe (~117 MB)
npm run dist:portable   # release\DevPad++-Portable-<version>.exe (~106 MB)
npm run dist:all        # both
npm run dist:dir        # release\win-unpacked\DevPad++.exe (no installer)
npm run dist:deb        # Linux .deb + AppImage (must run on Linux or in Docker; see below)
```

Linux builds produce `release/devpad-plus_<version>_amd64.deb` and
`release/devpad-plus-<version>-x86_64.AppImage`. They cannot be cross-built reliably from Windows,
so build them on Linux or in the `electronuserland/builder` Docker image (see
[docs/DISTRIBUTION.md](docs/DISTRIBUTION.md)); the release workflow builds them on an Ubuntu
runner. macOS targets are not configured yet.

The `build` block in [package.json](package.json) controls the app id, icon, NSIS options and
publish provider. Builds are **unsigned** by default, so Windows SmartScreen warns on first run.
To sign, provide a certificate through `CSC_LINK` + `CSC_KEY_PASSWORD` (or `win.certificateFile`
and `win.certificatePassword` in the build config).

Linux (Ubuntu/Debian x64) targets are configured: the `linux`/`deb`/`appImage` blocks in
[package.json](package.json) produce a `.deb` (with modern-Ubuntu-compatible dependencies) and a
portable AppImage. macOS targets are not configured yet.

### CI and releases

- `.github/workflows/ci.yml` packages the app on every push/PR and uploads the unpacked build.
- `.github/workflows/release.yml` runs on `v*` tags, checks that the tag matches
  `package.json`, builds **both the NSIS installer and the portable build**, verifies the expected
  artifacts, and creates a single GitHub release. It uploads:
  - versioned updater assets (`devpad-plus-setup-<version>.exe` + `.blockmap`, `latest.yml`),
  - a versioned portable build (`devpad-plus-portable-<version>.exe`),
  - `SHA256SUMS.txt` checksums.
- Release notes are generated from commits with `gh release create --generate-notes`; publishing
  explicitly avoids electron-builder's GitHub publisher splitting assets across duplicate releases.

## Managing updates

The app uses **electron-updater** with the NSIS installer. Updates are checked against the feed
configured in `build.publish` (GitHub Releases by default for this repository); automatic checks
only run when a real feed is configured. Settings → Updates and Help → Check for updates… expose
the manual flow:

1. **Check** → “Version X is available.”
2. **Download update** → progress bar.
3. **Restart & install** → quits and installs the new version.

### Publishing a new version

```powershell
npm version patch        # bumps package.json + creates a git tag
git push --follow-tags   # triggers the Release workflow
```

The workflow publishes both builds to GitHub Releases using update-safe asset names. Installed
apps keep using `devpad-plus-setup-<version>.exe` + `.blockmap` + `latest.yml`. Download links
are tied to the release tag:

- Installer: `https://github.com/omrajdorjee/devpad-plus/releases/download/v<version>/devpad-plus-setup-<version>.exe`
- Portable: `https://github.com/omrajdorjee/devpad-plus/releases/download/v<version>/devpad-plus-portable-<version>.exe`

For example:
`https://github.com/omrajdorjee/devpad-plus/releases/download/v1.8.0/devpad-plus-setup-1.8.0.exe`

Local builds keep the friendlier `DevPad++-Setup-<version>.exe` and
`DevPad++-Portable-<version>.exe` names. If you publish by hand, upload the installer under the
safe name that `latest.yml` references — mismatched names make update checks fail. Full asset
names and a manual fallback are documented in [docs/DISTRIBUTION.md](docs/DISTRIBUTION.md).

Installed apps detect the new version on their next check; portable builds never auto-update.

If GitHub Actions is unavailable (for example an account billing lock), follow the
[manual fallback](docs/DISTRIBUTION.md#manual-fallback): run `npm run dist:all`, rewrite
`latest.yml` to the update-safe installer name, create `SHA256SUMS.txt`, then publish with
`gh release create`.

This needs the GitHub CLI (`gh auth login`) and a tag whose version matches `package.json`.

### Using a different feed

Edit the `build.publish` block in `package.json`:

```jsonc
// Static HTTPS host
"publish": [{ "provider": "generic", "url": "https://updates.example.com/devpad" }]
```

Upload the setup `.exe`, `.blockmap` and `latest.yml` to that URL on each release. You can also
override the feed at runtime with the `DEV_PAD_UPDATE_URL` environment variable — handy for
testing against a local HTTP server. Update checks require an installed NSIS build; the portable
exe and dev mode report that updates are only available in the installed app.

## Project structure

```
.github/workflows/   CI + tagged release automation
build/               App icon
docs/                Screenshots, architecture/workspace/distribution notes and theme reference
scripts/             Font fetcher, bolt-icon generator, README screenshot capture
src/main/            Electron main process, preload bridge, JSON store
src/renderer/        HTML shell, workspace model, theme engine, UI logic, Tailwind CSS, bundled fonts
tailwind.config.js   Design tokens mapped to CSS variables + spacing/typography
```

## Architecture

A short tour is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): process boundaries, workspace
schema, IPC surface, persistence, parsing rules, theming, update flow and packaging. Theme JSON
formats and the built-in palette table are in [docs/THEMES.md](docs/THEMES.md).

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) for the development
setup, coding conventions, adding new token types and the manual test checklist. Bug reports and
feature ideas can be filed in the
[issue tracker](https://github.com/omrajdorjee/devpad-plus/issues).

## Support

If DevPad++ saves you time, you can buy me a coffee at
[buymeacoffee.com/omrajdev](https://buymeacoffee.com/omrajdev).

## License

Released under the [MIT License](LICENSE). © 2026 DevPad++ contributors.

## Acknowledgements

- The original DevPad++ HTML design that defined the layout and design tokens.
- [Electron](https://www.electronjs.org/), [Tailwind CSS](https://tailwindcss.com/),
  [electron-builder](https://www.electron.build/) and
  [electron-updater](https://www.electron.build/auto-update).
- Outfit, Geist and Material Symbols fonts, bundled for offline use.
