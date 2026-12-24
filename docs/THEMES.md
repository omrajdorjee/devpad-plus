# Themes

DevPad++ ships with themeable Material-style colour tokens. The default theme is built from the
Color Hunt palette **`#37353e` · `#44444e` · `#715a5a` · `#d3dad9`** (Slate Mint).

Open **Settings → Appearance** to switch themes or create a custom one. Changes apply instantly
and are saved in the workspace.

## Built-in themes

| ID | Name | Mode | Palette |
| --- | --- | --- | --- |
| `slate-mint` | Slate Mint (default) | Dark | `#37353E` `#44444E` `#715A5A` `#D3DAD9` |
| `indigo-sky` | Indigo Sky | Light | `#091540` `#1B2CC1` `#7692FF` `#ABD2FA` |
| `rose-blush` | Rose Blush | Light | `#FCF8F8` `#FBEFEF` `#F9DFDF` `#F5AFAF` |
| `rosewood-cream` | Rosewood Cream | Light | `#CB7087` `#EDBECA` `#FFD6DC` `#FFF1E4` |
| `meadow-navy` | Meadow Navy | Light | `#B5E18B` `#F0FFC2` `#EAE6BC` `#28396C` |
| `burgundy-ivory` | Burgundy Ivory | Light | `#800020` `#F3E6D5` `#FFF9F2` `#D45060` |
| `amber-sand` | Amber Sand | Light | `#FEF3E2` `#F4AE52` `#D4621A` `#2A1A0E` |
| `lagoon-mist` | Lagoon Mist | Light | `#071B2B` `#167D8D` `#B9E4E8` `#EEEEEE` |
| `ember-navy` | Ember Navy | Dark | `#FF6500` `#1E3E62` `#0B192C` `#000000` |
| `forest-sage` | Forest Sage | Dark | `#092328` `#12544F` `#2A835F` `#8BBB92` |
| `ultraviolet` | Ultraviolet | Dark | `#2F2FE4` `#162E93` `#1A1953` `#080616` |

Built-in themes are defined in [`src/renderer/themes.js`](../src/renderer/themes.js) in
`THEME_SPECS`. Each spec has an `id`, `name`, `mode`, four-colour `palette`, and optional explicit
`roles` (`background`, `surface`, `primary`, `accent`, `text`).

## Custom themes

Create a theme in **Settings → Appearance → New theme**:

1. Give it a name.
2. Pick Light or Dark.
3. Choose four palette colours.
4. Optionally fine-tune any **Component colours** (header, tabs, sidebar, menus, sections, copy
   buttons, icons, inputs, borders, …). Every token starts from a value derived from the palette;
   editing one marks it as overridden and shows a reset button for that token.
5. Review the live preview and save.

Custom themes are stored in the workspace settings:

```jsonc
{
  "settings": {
    "themeId": "theme-mxbfvjrge9guq",
    "customThemes": [
      {
        "id": "theme-mxbfvjrge9guq",
        "name": "My theme",
        "mode": "dark",
        "palette": ["#101820", "#FEE715", "#FF6B35", "#FFFFFF"],
        "roles": { "primary": "#FF6B35" },         // optional
        "colors": {
          "onPrimary": "#1A1200",                  // optional Material token override
          "headerBg": "#101820",                   // optional component token override
          "copy-bg": "#FF6B35"                     // kebab-case works too
        }
      }
    ]
  }
}
```

Use **Edit** / **Delete** on a custom theme card to manage it. Deleting the active theme falls
back to the default theme.

### Component colour tokens

Component tokens are derived from the Material tokens (so they follow `palette`, `roles` and any
`colors` Material overrides) and can be overridden individually. They are grouped in the theme
dialog and written as CSS variables (`headerBg` → `--color-header-bg`).

| Group | Tokens (JSON keys) |
| --- | --- |
| Header, tabs & chrome | `headerBg`, `headerText`, `headerMuted`, `headerBorder`, `headerHover`, `tabBarBg`, `tabBarBorder`, `tabBg`, `tabText`, `tabHoverBg`, `tabActiveBg`, `tabActiveText`, `tabActiveBorder`, `toolbarBg`, `toolbarText`, `toolbarBorder`, `statusBarBg`, `statusBarText`, `statusBarBorder`, `editorBg`, `editorText` |
| Sidebar & menus | `sidebarBg`, `sidebarBorder`, `sidebarText`, `sidebarMuted`, `menuBg`, `menuText`, `menuHoverBg`, `menuHoverText`, `menuActiveBg`, `menuActiveText`, `menuBorder` |
| Sections, rows & borders | `sectionBg`, `sectionHeaderBg`, `sectionHeaderText`, `sectionBorder`, `rowHoverBg`, `divider` |
| Copy buttons | `copyBg`, `copyText`, `copyBorder`, `copyHoverBg`, `copyHoverText`, `copyActiveBg`, `copyActiveText` |
| Icons, inputs & highlights | `icon`, `iconActive`, `inputBg`, `inputText`, `inputBorder`, `scrollbar`, `scrollbarHover`, `selectionBg`, `selectionText`, `codeBg`, `codeText` |
| Syntax highlighting (legacy fallback) | `syntaxKeyword`, `syntaxString`, `syntaxNumber`, `syntaxComment`, `syntaxType`, `syntaxProperty`, `syntaxOperator`, `syntaxFunction`, `syntaxVariable`, `syntaxConstant`, `syntaxTag`, `syntaxRegexp`, `syntaxMeta`, `syntaxDiffAdd`, `syntaxDiffRemove` |
| Markdown (legacy fallback) | `mdHeading`, `mdHeadingMarker`, `mdBold`, `mdEmphasis`, `mdStrongMarker`, `mdEmphasisMarker`, `mdCode`, `mdCodeFence`, `mdLink`, `mdLinkUrl`, `mdListMarker`, `mdBlockquote`, `mdTable`, `mdTaskDone`, `mdTaskOpen`, `mdSeparator` |

> The `syntax*` / `md*` component tokens above are now only a **fallback** used when no editor
> syntax theme variables are set. The real editor palette comes from the independent syntax
> themes described below (`--syntax-*` variables), which you can pair with any app theme.

Defaults always derive from the active Material palette. For example `headerBg` follows
`surfaceContainerLow`, `tabActiveBg` follows `surfaceContainerLowest`, `sectionHeaderBg` follows
`surfaceContainerLow`, `divider` follows `outlineVariant`, `copyBg` follows `surfaceContainer`,
`icon` follows `onSurfaceVariant` and `iconActive` follows `primary`. Syntax tokens follow
`primary` (keywords/properties), `secondary` (strings/directives), `tertiary` (numbers/types),
`success` (functions/regex/diff additions), `warning` (constants) and `error` (tags/diff removals).
Overriding a Material token
(such as `primary` or `surfaceContainerLow`) recalculates any component token that was not
explicitly overridden.

Notes on what each group drives:

- **Header** — top bar background, text, muted icons/search hint, border, button hover and search
  input.
- **Tabs** — the tab strip background/border, idle and active tab backgrounds/text, hover and the
  active tab's top accent border.
- **Sidebar & menus** — sidebar background/border/text/muted, project/note/outline item hover and
  active states, the tab right-click menu and the icon-picker menu.
- **Sections** — smart-section background, the section header/title row, section borders, row
  hover background and every structural border separator (cards, inputs, modals, raw editor).
- **Copy buttons** — every copy button (rows, release rows, markdown code blocks, theme JSON,
  API/env exports) and the copied-state feedback after clicking one.
- **Icons** — muted icons (`text-on-surface-variant` / `text-icon`) and accent icons
  (`text-primary`), plus inputs, scrollbars, text selection and code blocks.
- **Syntax highlighting (legacy fallback)** — palette-derived editor colours used only until an
  independent syntax theme applies its `--syntax-*` variables (see next section). Keywords follow
  `primary`, strings `secondary`, numbers/types `tertiary`, functions/diff-additions `success`,
  constants `warning` and tags/diff-removals `error`.

Changing the palette or Light/Dark mode drops palette-derived Material overrides but keeps your
explicit component colour overrides. **Reset overrides** in the component section clears every
colour override so the theme falls back to palette derivation. **Copy JSON** exports the full
resolved token set, including all component tokens, so any value can be edited by hand.

## Editor syntax themes (independent)

The raw editor, snippet cards and Markdown preview code blocks use a **separate** syntax theme
system (`--syntax-*` CSS variables) so editor colours never clash with the app chrome. Choose one
from the footer (**Editor:** button), the theme picker dialog, or **Settings → Appearance →
Editor syntax theme**:

| Preset | Mode |
| --- | --- |
| Auto (follow app theme) | Dark+ or Light+ |
| Dark+ (VS Code) | dark |
| Light+ (VS Code) | light |
| Monokai | dark |
| One Dark | dark |
| GitHub Light | light |
| Solarized Dark | dark |
| Dracula | dark |

**New syntax theme** (or edit on a custom card) opens the syntax editor with 49 individually
editable tokens and a live Markdown + TypeScript preview:

- **Editor canvas** — `editorBackground`, `editorForeground`, `editorLineHighlight`,
  `editorCursor`, `editorSelectionBackground`, `editorIndentGuide`, `editorActiveIndentGuide`,
  `editorWhitespace`, `minimapBackground`.
- **Syntax tokens** — `keyword`, `storage`, `string`, `number`, `constant`, `comment`, `type`,
  `className`, `function`, `supportFunction`, `builtin`, `variable`, `parameter`, `property`,
  `operator`, `punctuation`, `tag`, `attributeName`, `attributeValue`, `regexp`, `meta`,
  `diffAdded`, `diffRemoved`, `diffModified`.
- **Markdown syntax** (absolute customisation, since Markdown is the primary language) —
  `mdHeading`, `mdHeadingMarker`, `mdBold`, `mdEmphasis`, `mdStrongMarker`, `mdEmphasisMarker`,
  `mdCode`, `mdCodeFence`, `mdLink`, `mdLinkUrl`, `mdListMarker`, `mdBlockquote`, `mdTable`,
  `mdTaskDone`, `mdTaskOpen`, `mdSeparator`.

Syntax themes persist as `settings.syntaxThemeId` (`auto` or a preset/custom id) plus
`settings.customSyntaxThemes`. Import/export JSON shape:

```json
{
  "name": "My editor theme",
  "mode": "dark",
  "colors": {
    "editorBackground": "#1E1E1E",
    "editorForeground": "#D4D4D4",
    "keyword": "#569CD6",
    "string": "#CE9178",
    "mdHeading": "#569CD6",
    "mdCode": "#CE9178"
  }
}
```

Nested `syntax` / `editor` / `markdown` objects with the same keys are also accepted on import.
The footer shows **App:** (app theme) and **Editor:** (syntax theme) side by side; clicking either
opens the combined picker.

### JSON import and export

In the theme dialog, open **Import / paste theme JSON** or use **Settings → Appearance → Import
JSON**. Supported shapes:

```json
{
  "name": "My theme",
  "mode": "dark",
  "palette": ["#101820", "#FEE715", "#FF6B35", "#FFFFFF"]
}
```

Optional role overrides:

```json
{
  "name": "My theme",
  "mode": "light",
  "palette": ["#FCF8F8", "#FBEFEF", "#F9DFDF", "#F5AFAF"],
  "roles": {
    "background": "#FCF8F8",
    "surface": "#FFFFFF",
    "primary": "#B34F60",
    "accent": "#F5AFAF",
    "text": "#3D252A"
  }
}
```

Optional token overrides (camelCase or kebab-case keys) — Material tokens and component tokens can
be mixed in `colors`:

```json
{
  "name": "My theme",
  "mode": "dark",
  "palette": ["#101010", "#FF8800", "#FFB703", "#FFFFFF"],
  "colors": {
    "background": "#101010",
    "surface": "#181818",
    "primary": "#FF8800",
    "onPrimary": "#1A1200",
    "headerBg": "#0B0B0B",
    "tabBarBg": "#121212",
    "tabActiveBg": "#1E1E1E",
    "sectionHeaderBg": "#1A1A1A",
    "sectionBg": "#111111",
    "copyBg": "#FF8800",
    "copyText": "#1A1200",
    "icon": "#FFD166",
    "divider": "#2A2A2A"
  }
}
```

Component tokens can also be grouped for readability under `ui` or `components`; all three
sources (`colors`, `ui`, `components`) are merged, with flat `colors` taking precedence for the
same token:

```json
{
  "name": "My theme",
  "mode": "dark",
  "palette": ["#101010", "#FF8800", "#FFB703", "#FFFFFF"],
  "ui": { "headerBg": "#0B0B0B", "sidebarBg": "#111111" },
  "components": { "sectionHeaderBg": "#1A1A1A" }
}
```

If a fill colour is overridden without its `on-*` pair, the readable label colour and container
tokens are recalculated. Component tokens that were not overridden are re-derived from the final
Material tokens. **Copy JSON** in the theme dialog exports the current draft as a full resolved
theme (all Material and component tokens), so it can be shared, checked into source control or
tweaked by hand and re-imported.

## How tokens become CSS

`themes.js` derives a full Material-style token set from the palette and roles, derives the
component token set from those Material tokens, applies any overrides, then writes every colour
(including component tokens) as an `R G B` custom property on `<html>`:

```
--color-primary: 211 218 217;
--color-on-primary: 0 0 0;
--color-surface-container-low: 62 60 69;
--color-header-bg: 62 60 69;
--color-section-header-bg: 62 60 69;
--color-copy-bg: 68 66 74;
```

`tailwind.config.js` maps every Tailwind colour to those variables, for example:

```js
primary: 'rgb(var(--color-primary) / <alpha-value>)',
'surface-container-low': 'rgb(var(--color-surface-container-low) / <alpha-value>)',
'header-bg': 'rgb(var(--color-header-bg) / <alpha-value>)',
'copy-bg': 'rgb(var(--color-copy-bg) / <alpha-value>)',
```

This means existing utility classes such as `bg-surface-container-low/40`, `text-primary`,
`border-divider` and `bg-copy-bg` automatically follow the active theme. Custom component CSS in
`styles/input.css` uses the same `rgb(var(...))` form; for example muted icons use
`rgb(var(--color-icon))`, scrollbars use `--color-scrollbar`, and selection uses
`--color-selection-bg` / `--color-selection-text`.

`theme-boot.js` runs in `<head>` and applies the cached theme before the app renders to avoid a
flash of the wrong palette. The cache is stored separately in `localStorage` under
`devpad.theme-cache` and is refreshed whenever a theme is applied.

## Shape language

The UI uses square corners. The Tailwind radius scale (`sm`, `md`, `lg`, …) is set to `0` and
custom components use `border-radius: 0`. The only exception is badges and tags, which use
`rounded-full` for a pill shape:

- section badges (`EXAMPLE`, `Verified`, `ADMIN`, …)
- status pills and request status labels
- colour + icon tags
- the app version, `Ctrl+K` hint, and theme `Use` / `Active` labels

## Adding a built-in theme

Append a spec to `THEME_SPECS` in `src/renderer/themes.js`:

```js
{
  id: 'my-theme',
  name: 'My Theme',
  mode: 'light',
  palette: ['#FCF8F8', '#FBEFEF', '#F9DFDF', '#F5AFAF'],
  roles: { background: '#FCF8F8', surface: '#FFFFFF', primary: '#B34F60', accent: '#F5AFAF', text: '#3D252A' },
}
```

Then run `npm run build:css` (the colour utilities themselves are CSS-variable based, so no
per-theme CSS is generated). The theme appears automatically in the Appearance picker.

## Contrast safeguards

`themes.js` derives tokens with WCAG helpers:

- primary/secondary/tertiary fills choose a readable label and are nudged until the pair reaches
  4.5:1;
- container labels are contrast-checked;
- body text and muted text target at least 7:1 and 4.5:1 respectively;
- outlines target 3:1 for non-text borders.

Custom palettes still vary in feel; use the live preview and the Appearance picker to verify a
theme before keeping it.
