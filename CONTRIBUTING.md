# Contributing to DevPad++

Thanks for taking the time to contribute! This project is a small Electron app with a plain
JavaScript renderer — no framework and no bundler — so it is easy to hack on.

## Ways to help

- Report a reproducible bug in the issue tracker.
- Suggest a feature or UX improvement (screenshots or sketches help a lot).
- Improve the example workspace or documentation.
- Send a pull request for an open issue.

Please keep discussions respectful and constructive. Harassment or discriminatory behaviour is
not welcome.

## Development setup

Requirements: **Node.js 20+** and npm, on Windows, macOS or Linux.

```powershell
git clone https://github.com/omrajdorjee/devpad-plus.git
cd devpad-plus
npm install          # installs Electron, Tailwind and builder tooling
npm start            # builds CSS and launches the app
npm run dev          # opens DevTools as well
```

Useful commands:

```powershell
npm run build:css    # rebuild Tailwind after class/markup changes
npm run dist:dir     # package the app without an installer (release/win-unpacked)
npm run dist         # build the Windows installer
```

## Project layout

```
src/main/main.js       Electron main process, menu, IPC, updater
src/main/preload.js    contextBridge API (window.desktop)
src/main/store.js      atomic JSON persistence
src/renderer/index.html   app shell, dialogs, toast
src/renderer/model.js     example workspace, schema validation, parser, export helpers
src/renderer/app.js       rendering, events, settings, tab menu, persistence
src/renderer/styles/      Tailwind source + generated CSS
tailwind.config.js        design tokens from the original DevPad++ design
```

Read [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) before making structural changes.

## Coding conventions

- The renderer uses **classic scripts** (`window.DevPad` namespace) so the app also runs from
  `file://` without a bundler. Do not introduce ES module imports in `src/renderer`.
- Escape every piece of user or file content that goes into `innerHTML` with `esc()`.
- Use the existing Tailwind design tokens (`surface-container-low`, `gutter-md`, `label-sm`, …)
  instead of ad-hoc colours or pixel values.
- Keep the desktop shell non-scrolling: `#app` is fixed; only `#editor-scroll` and the sidebar
  scroll.
- Renderer → main communication goes through `window.desktop` only. Every new IPC handler must
  validate `event.sender` (see `trusted(event)` in `main.js`) and whitelist protocols/paths.
- Keep sample data generic (`example.com`, fake passwords). Never commit real credentials.

## Adding a smart token type

1. Add a row shape in `model.js` (and normalise it in `normalizeWorkspace`).
2. Render it in `app.js` (row renderer + copy/delete actions).
3. Include it in `countTokens`, `serializeTab` and — if it can come from pasted text — the parser.
4. Add it to the filter chips if it deserves its own category.
5. Verify copy, delete-with-confirm, search, filters and raw-view rebuild.

## Testing checklist

There is no automated test suite yet; run the app and exercise the flow you touched:

- [ ] `npm start` boots with the example workspace.
- [ ] Search (`Ctrl+K`), filter chips, env filter and snippet tags behave.
- [ ] Add/edit/delete rows and sections (confirm + cancel).
- [ ] Tab close / close others / close to the right / duplicate / rename / export.
- [ ] `.env` export and note export use the default save folder.
- [ ] Settings toggles persist across a restart.
- [ ] `npm run dist:dir` packages successfully.

## Pull requests

- Keep PRs focused; describe the problem, the solution and how you tested it.
- Update the README or docs when behaviour changes.
- Use clear commit messages (Conventional Commits style is welcome, not required).
- By contributing you agree that your work is licensed under the project's MIT license.

## Releases

Maintainers bump the version (`npm version patch|minor|major`), push the tag and let the
release workflow build and publish the installer plus `latest.yml`. See the "Managing updates"
section of the README.
