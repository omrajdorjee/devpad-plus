# Security policy

## Reporting a vulnerability

Please **do not open a public issue** for security problems.

Use GitHub's private vulnerability reporting on this repository:
<https://github.com/omrajdorjee/devpad-plus/security/advisories/new>

Include the affected version, a description of the issue, reproduction steps and, if possible,
a suggested fix. You can expect an initial response within a few days.

## Supported versions

Only the latest release receives security fixes. Installer builds can auto-update to the newest
version; portable builds must be replaced manually.

## What DevPad++ stores

DevPad++ is a **local-first** notes app. The workspace, including credentials, in-note env
rows and snippets, is stored as plain JSON at:

- Windows: `%APPDATA%\DevPad++\workspace.json`
- macOS: `~/Library/Application Support/DevPad++/workspace.json`
- Linux: `~/.config/DevPad++/workspace.json`

Project `.env` files are different: DevPad stores only their absolute paths in `workspace.json`
and reads/writes the real files in place. Env values are not copied into the workspace JSON.

Passwords are masked **visually only**. Anyone with access to your user profile can read the
file. Use full-disk encryption and OS permissions if the data is sensitive, and do not store
production secrets you would not keep in a local notes file.

## Security controls in the app

- Renderer runs with `contextIsolation: true`, `sandbox: true` and Node integration disabled.
- A strict Content-Security-Policy limits scripts, styles and fonts to local resources.
- The preload bridge exposes a narrow, explicit API; IPC handlers validate the sender frame.
- External links are opened through the OS browser and restricted to `http(s)`/`mailto`.
- Native note exports use a save dialog chosen by the user. Project `.env` reads/writes use an
  absolute path, are sender-validated and are capped at 2 MB per operation.
- API requests run in the main process and are restricted to `http(s)` with a timeout and a
  response-size cap. By design, the tester can reach any HTTP(S) host the user enters.
- Auto-updates use `electron-updater` over HTTPS feeds. Portable builds do not auto-update.

## Dependency security

Run `npm audit` and keep Electron, electron-builder and electron-updater current. Releases built
by CI are unsigned by default; maintainers should configure code signing for distributed builds.
