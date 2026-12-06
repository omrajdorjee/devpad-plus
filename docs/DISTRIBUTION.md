# Distribution and installation

End users should **not** clone the repository. They download the published Windows build from
GitHub Releases and run it. Node.js, npm, Git and build tools are only required for development.

## For users

1. Open the [latest release](https://github.com/omrajdorjee/devpad-plus/releases/latest).
2. Download one of:
   - **`devpad-plus-setup-<version>.exe`** — per-user installer, Start Menu/desktop shortcuts,
     auto-updates.
   - **`devpad-plus-portable-<version>.exe`** — portable executable, no installation.
3. Run the `.exe`.

Stable direct links (published by the release workflow):

- Installer: <https://github.com/omrajdorjee/devpad-plus/releases/latest/download/devpad-plus-setup.exe>
- Portable: <https://github.com/omrajdorjee/devpad-plus/releases/latest/download/devpad-plus-portable.exe>

These stable aliases appear from the first release created by the current workflow. Older
releases only contain the versioned installer, so use the release page in that case.

`SHA256SUMS.txt` is attached to releases created by the current workflow for download
verification. Installed builds use `electron-updater`; portable builds do not auto-update.

Builds are currently unsigned, so Windows SmartScreen may show a warning. Users can choose
**More info → Run anyway**. For warning-free distribution, configure code signing.

## Release assets

The Release workflow (`.github/workflows/release.yml`) publishes these assets:

| Asset | Purpose |
| --- | --- |
| `devpad-plus-setup-<version>.exe` | NSIS installer used by `electron-updater` |
| `devpad-plus-setup-<version>.exe.blockmap` | Differential update block map |
| `latest.yml` | Update feed metadata (`version`, sha512, size, path) |
| `devpad-plus-portable-<version>.exe` | Versioned portable build |
| `devpad-plus-setup.exe` | Stable human download alias |
| `devpad-plus-portable.exe` | Stable human download alias |
| `SHA256SUMS.txt` | SHA-256 checksums for installer/portable assets |

The update-safe versioned name is intentional. `latest.yml` must reference the exact uploaded
installer file name; the stable aliases are extra copies for humans and are not used by the
updater. The workflow rewrites `latest.yml` if electron-builder used the local artifact name
`DevPad++-Setup-<version>.exe`.

## Publishing a release

1. Bump the version and create a matching tag:

   ```powershell
   npm version patch        # or minor/major; updates package.json (+ lockfile) and tags vX.Y.Z
   git push --follow-tags
   ```

2. The **Release** workflow runs on `v*` tags. It verifies that the tag matches
   `package.json`, builds the NSIS installer and portable executable with `--publish never`,
   prepares stable aliases and checksums, then creates one GitHub Release with
   `gh release create --generate-notes --latest`.

3. The new release becomes the target of `releases/latest`, so the README buttons and stable
   download URLs point at it automatically.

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
Copy-Item "release/DevPad++-Setup-$version.exe" "release/devpad-plus-setup.exe"
Copy-Item "release/DevPad++-Portable-$version.exe" "release/devpad-plus-portable.exe"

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
  "release/devpad-plus-portable-$version.exe",
  "release/devpad-plus-setup.exe",
  "release/devpad-plus-portable.exe"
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
  "release/devpad-plus-setup.exe" `
  "release/devpad-plus-portable.exe" `
  "release/latest.yml" `
  "release/SHA256SUMS.txt" `
  --verify-tag --title "DevPad++ $version" --generate-notes --latest
```

Verify `latest.yml` points at `devpad-plus-setup-<version>.exe` before publishing. Mismatched
names break update checks.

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
  `winget install DevPad++`. The stable installer URL and `SHA256SUMS.txt` make this
  straightforward.
- **Microsoft Store / Chocolatey / Scoop**: additional packaging and review processes.
- **Auto-update**: already implemented for installed NSIS builds via `latest.yml` and
  `electron-updater`.

The goal is that a new user needs exactly one download and one Run/Next sequence, never a Git
clone or local build.
