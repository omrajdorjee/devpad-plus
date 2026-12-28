# Distribution and installation

End users should **not** clone the repository. They download the published Windows or Ubuntu/Linux
build from GitHub Releases and run it. Node.js, npm, Git and build tools are only required for
development.

## For users

### Windows

1. Open the [latest release](https://github.com/omrajdorjee/devpad-plus/releases/latest).
2. Download one of:
   - **`devpad-plus-setup-<version>.exe`** — per-user installer, Start Menu/desktop shortcuts,
     auto-updates.
   - **`devpad-plus-portable-<version>.exe`** — portable executable, no installation.
3. Run the `.exe`.

### Ubuntu (Linux x64)

1. Open the [latest release](https://github.com/omrajdorjee/devpad-plus/releases/latest).
2. Download one of:
   - **`devpad-plus_<version>_amd64.deb`** — Debian/Ubuntu package (recommended). Install with
     `sudo apt install ./devpad-plus_<version>_amd64.deb` — dependencies resolve automatically.
   - **`devpad-plus-<version>-x86_64.AppImage`** — portable single file, no installation:
     `chmod +x devpad-plus-<version>-x86_64.AppImage && ./devpad-plus-<version>-x86_64.AppImage`.
3. Launch **DevPad++** from your applications menu (`.deb`) or run the AppImage directly.

Notes:

- The `.deb` build does not auto-update (electron-updater limitation) — reinstall the latest
  `.deb` to update. AppImage builds can check for updates when a feed is configured.
- Ubuntu data lives at `~/.config/DevPad++/workspace.json`.

Direct downloads use the release tag and the exact asset name:

```text
https://github.com/omrajdorjee/devpad-plus/releases/download/v<version>/devpad-plus-setup-<version>.exe
https://github.com/omrajdorjee/devpad-plus/releases/download/v<version>/devpad-plus-portable-<version>.exe
https://github.com/omrajdorjee/devpad-plus/releases/download/v<version>/devpad-plus_<version>_amd64.deb
https://github.com/omrajdorjee/devpad-plus/releases/download/v<version>/devpad-plus-<version>-x86_64.AppImage
```

For example, the v1.4.0 installer is:

<https://github.com/omrajdorjee/devpad-plus/releases/download/v1.4.0/devpad-plus-setup-1.4.0.exe>

Replace both `<version>` values and keep the `v` prefix on the tag. If the portable asset is not
listed on the release page, that release does not include it yet.

`SHA256SUMS.txt` is attached to releases created by the current workflow for download
verification. Installed builds use `electron-updater`; portable builds do not auto-update.

Builds are currently unsigned, so Windows SmartScreen may show a warning. Users can choose
**More info → Run anyway**. For warning-free distribution, configure code signing.

## Release assets

The Release workflow (`.github/workflows/release.yml`) publishes these assets:

| Asset | Purpose |
| --- | --- |
| `devpad-plus-setup-<version>.exe` | NSIS installer used by `electron-updater` and direct downloads |
| `devpad-plus-setup-<version>.exe.blockmap` | Differential update block map |
| `latest.yml` | Update feed metadata (`version`, sha512, size, path) |
| `devpad-plus-portable-<version>.exe` | Versioned portable build |
| `devpad-plus_<version>_amd64.deb` | Ubuntu/Debian package (x64); install via `sudo apt install ./<file>.deb` |
| `devpad-plus-<version>-x86_64.AppImage` | Portable Linux build (x64), no installation |
| `SHA256SUMS.txt` | SHA-256 checksums for installer/portable/Linux assets |

Direct download URLs include the tag: `releases/download/v<version>/<asset-name>`. The
update-safe versioned name is intentional. `latest.yml` must reference the exact uploaded
installer file name. The workflow rewrites `latest.yml` if electron-builder used the local
artifact name `DevPad++-Setup-<version>.exe`.

## Publishing a release

1. Bump the version and create a matching tag:

   ```powershell
   npm version patch        # or minor/major; updates package.json (+ lockfile) and tags vX.Y.Z
   git push --follow-tags
   ```

2. The **Release** workflow runs on `v*` tags. It verifies that the tag matches
   `package.json`, builds the NSIS installer and portable executable on Windows and the `.deb` /
   AppImage on Ubuntu with `--publish never`, prepares `latest.yml` + checksums, then creates one
   GitHub Release with `gh release create --generate-notes --latest`.

   Linux targets cannot be cross-built from Windows reliably (AppImage sandbox/`.deb` tooling),
   so the workflow builds Windows and Linux in parallel jobs and a final `publish` job attaches
   every artifact to the single release.

3. The new release becomes the target of `releases/latest`. Direct asset URLs remain tied to
   their tag, for example
   `releases/download/v1.4.0/devpad-plus-setup-1.4.0.exe`.

Do not use electron-builder's GitHub publisher directly for this repository; it can create
duplicate releases or split assets. The explicit `gh release create` step keeps the update feed
and human downloads in one release.

### Manual fallback

```powershell
npm run dist:all
$version = node -p "require('./package.json').version"
Copy-Item "release/DevPad++-Setup-$version.exe" "release/devpad-plus-setup-$version.exe"
Copy-Item "release/DevPad++-Setup-$version.exe.blockmap" "release/devpad-plus-setup-$version.exe.blockmap"
Copy-Item "release/DevPad++-Portable-$version.exe" "release/devpad-plus-portable-$version.exe"

# latest.yml must reference the uploaded update-safe installer name.
$latestPath = (Resolve-Path 'release/latest.yml').Path
$yml = [IO.File]::ReadAllText($latestPath)
$yml = $yml.Replace("DevPad++-Setup-$version.exe", "devpad-plus-setup-$version.exe")
if ($yml -notmatch [regex]::Escape("devpad-plus-setup-$version.exe")) {
  throw 'latest.yml does not reference devpad-plus-setup-<version>.exe'
}
[IO.File]::WriteAllText($latestPath, $yml, (New-Object System.Text.UTF8Encoding($false)))

$assets = @(
  "release/devpad-plus-setup-$version.exe",
  "release/devpad-plus-portable-$version.exe"
)
$checksums = $assets | ForEach-Object {
  "$((Get-FileHash $_ -Algorithm SHA256).Hash.ToLowerInvariant())  $(Split-Path $_ -Leaf)"
}
[IO.File]::WriteAllLines(
  (Join-Path (Get-Location) 'release/SHA256SUMS.txt'),
  $checksums,
  (New-Object System.Text.UTF8Encoding($false))
)

gh release create "v$version" `
  "release/devpad-plus-setup-$version.exe" `
  "release/devpad-plus-setup-$version.exe.blockmap" `
  "release/devpad-plus-portable-$version.exe" `
  "release/latest.yml" `
  "release/SHA256SUMS.txt" `
  --verify-tag --title "DevPad++ $version" --generate-notes --latest
```

Verify `latest.yml` points at `devpad-plus-setup-<version>.exe` before publishing. Mismatched
names break update checks.

### Manual Linux build

Linux artifacts must be built on Linux (AppImage tooling and `.deb` packaging do not run reliably
on Windows). With Docker:

```powershell
docker run --rm -v "${PWD}:/project" -v devpad-node-modules:/project/node_modules -w /project `
  electronuserland/builder:wine-chrome bash -lc "npm ci --no-audit --no-fund && npm run dist:deb"
```

This produces `release/devpad-plus_<version>_amd64.deb` and
`release/devpad-plus-<version>-x86_64.AppImage`. Attach them to the release with
`gh release upload v<version> <files> --clobber`, then regenerate `SHA256SUMS.txt` to include the
Linux assets.

## Code signing

Windows SmartScreen warnings disappear only when the installer has a trusted signature. The
workflow accepts:

- `CSC_LINK` — path/URL/base64 of a `.pfx` certificate (repository secret).
- `CSC_KEY_PASSWORD` — certificate password (repository secret).

Configure these under **Settings → Secrets and variables → Actions**. Without them,
electron-builder produces an unsigned installer, which still works but may show
“Windows protected your PC”.

## Future distribution channels

GitHub Releases requires no store account and is the current supported channel. For broader
reach, these can be added later:

- **winget**: submit a manifest after a release so users can run
  `winget install DevPad++`. Use the versioned installer URL
  (`releases/download/v<version>/devpad-plus-setup-<version>.exe`) and its `SHA256SUMS.txt`
  entry.
- **Microsoft Store / Chocolatey / Scoop**: additional packaging and review processes.
- **Auto-update**: already implemented for installed NSIS builds via `latest.yml` and
  `electron-updater`.

The goal is that a new user needs exactly one download and one Run/Next sequence, never a Git
clone or local build.
