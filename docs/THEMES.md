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
4. Review the live preview and save.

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
        "roles": { "primary": "#FF6B35" },   // optional
        "colors": { "onPrimary": "#1A1200" } // optional full-token overrides
      }
    ]
  }
}
```

Use **Edit** / **Delete** on a custom theme card to manage it. Deleting the active theme falls
back to the default theme.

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

Optional token overrides (camelCase or kebab-case keys):

```json
{
  "name": "My theme",
  "mode": "dark",
  "colors": {
    "background": "#101010",
    "surface": "#181818",
    "primary": "#FF8800",
    "onPrimary": "#1A1200"
  }
}
```

If a fill colour is overridden without its `on-*` pair, the readable label colour and container
tokens are recalculated. **Copy JSON** in the theme dialog exports the current draft so it can be
shared or checked into source control.

## How tokens become CSS

`themes.js` derives a full Material-style token set from the palette and roles, then writes each
colour as an `R G B` custom property on `<html>`:

```
--color-primary: 211 218 217;
--color-on-primary: 0 0 0;
--color-surface-container-low: 62 60 69;
```

`tailwind.config.js` maps every Tailwind colour to those variables, for example:

```js
primary: 'rgb(var(--color-primary) / <alpha-value>)',
'surface-container-low': 'rgb(var(--color-surface-container-low) / <alpha-value>)',
```

This means existing utility classes such as `bg-surface-container-low/40`, `text-primary` and
`border-outline-variant/60` automatically follow the active theme. Custom component CSS in
`styles/input.css` uses the same `rgb(var(...))` form.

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
