/* Theme palettes, token generation and runtime theme application. */
(function () {
  'use strict';

  const DevPad = (window.DevPad = window.DevPad || {});

  const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));

  function normalizeHex(value) {
    const raw = String(value ?? '')
      .trim()
      .replace(/^#/, '');
    if (/^[0-9a-f]{3}$/i.test(raw)) {
      return `#${raw
        .split('')
        .map((part) => part + part)
        .join('')
        .toUpperCase()}`;
    }
    if (/^[0-9a-f]{6}$/i.test(raw)) return `#${raw.toUpperCase()}`;
    if (/^[0-9a-f]{8}$/i.test(raw)) return `#${raw.slice(0, 6).toUpperCase()}`;
    return '';
  }

  function hexToRgb(value) {
    const hex = normalizeHex(value) || '#000000';
    return {
      r: parseInt(hex.slice(1, 3), 16),
      g: parseInt(hex.slice(3, 5), 16),
      b: parseInt(hex.slice(5, 7), 16),
    };
  }

  function rgbToHex({ r, g, b }) {
    return `#${[r, g, b]
      .map((channel) => clamp(Math.round(channel), 0, 255).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()}`;
  }

  function mix(from, to, amount) {
    const a = hexToRgb(from);
    const b = hexToRgb(to);
    const t = clamp(Number(amount) || 0);
    return rgbToHex({
      r: a.r + (b.r - a.r) * t,
      g: a.g + (b.g - a.g) * t,
      b: a.b + (b.b - a.b) * t,
    });
  }

  const lighten = (value, amount) => mix(value, '#FFFFFF', amount);
  const darken = (value, amount) => mix(value, '#000000', amount);

  function srgbChannel(value) {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }

  function luminance(value) {
    const { r, g, b } = hexToRgb(value);
    return 0.2126 * srgbChannel(r) + 0.7152 * srgbChannel(g) + 0.0722 * srgbChannel(b);
  }

  function contrast(first, second) {
    const a = luminance(first);
    const b = luminance(second);
    const hi = Math.max(a, b);
    const lo = Math.min(a, b);
    return (hi + 0.05) / (lo + 0.05);
  }

  function readableOn(value) {
    return contrast(value, '#FFFFFF') >= contrast(value, '#000000') ? '#FFFFFF' : '#000000';
  }

  function ensureContrast(value, against, minimum = 4.5) {
    let color = normalizeHex(value) || '#000000';
    const target = luminance(against) > 0.45 ? '#000000' : '#FFFFFF';
    for (let step = 0; step <= 20; step += 1) {
      if (contrast(color, against) >= minimum) return color;
      color = mix(color, target, 0.05);
    }
    return target;
  }

  function ensureFill(value, mode) {
    let color = normalizeHex(value) || '#000000';
    const preferred = mode === 'light' ? '#FFFFFF' : '#000000';
    const alternate = mode === 'light' ? '#000000' : '#FFFFFF';
    if (contrast(color, preferred) >= 4.5) return { fill: color, on: preferred };
    if (contrast(color, alternate) >= 4.5) return { fill: color, on: alternate };
    for (let step = 0; step < 20; step += 1) {
      color = mode === 'light' ? darken(color, 0.06) : lighten(color, 0.06);
      const label = mode === 'light' ? '#FFFFFF' : '#000000';
      if (contrast(color, label) >= 4.5) return { fill: color, on: label };
    }
    return {
      fill: mode === 'light' ? darken(color, 0.6) : lighten(color, 0.6),
      on: mode === 'light' ? '#FFFFFF' : '#000000',
    };
  }

  function saturation(value) {
    const { r, g, b } = hexToRgb(value);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    return max === 0 ? 0 : (max - min) / max;
  }

  function normalizePalette(value) {
    const fallback = ['#37353E', '#44444E', '#715A5A', '#D3DAD9'];
    const list = Array.isArray(value) ? value : [];
    const colors = list.map(normalizeHex).filter(Boolean).slice(0, 4);
    while (colors.length < 4) colors.push(fallback[colors.length]);
    return colors;
  }

  function normalizeRoles(value) {
    if (!value || typeof value !== 'object') return null;
    const roles = {};
    for (const key of ['background', 'surface', 'primary', 'accent', 'text']) {
      const hex = normalizeHex(value[key]);
      if (hex) roles[key] = hex;
    }
    return Object.keys(roles).length ? roles : null;
  }

  function resolveRoles(spec) {
    const palette = normalizePalette(spec?.palette);
    const mode = spec?.mode === 'light' ? 'light' : 'dark';
    const provided = normalizeRoles(spec?.roles) || {};
    const byLuminance = palette.slice().sort((a, b) => luminance(a) - luminance(b));
    const darkest = byLuminance[0];
    const lightest = byLuminance[byLuminance.length - 1];

    let background = provided.background;
    if (!background) {
      background = mode === 'light' ? lightest : darkest;
      background =
        mode === 'light'
          ? luminance(background) < 0.82
            ? mix(background, '#FFFFFF', 0.55)
            : background
          : luminance(background) > 0.18
            ? mix(background, '#000000', 0.45)
            : background;
    }

    let surface = provided.surface;
    if (!surface) {
      surface = mode === 'light' ? mix(background, '#FFFFFF', 0.5) : mix(background, lightest, 0.07);
    }

    let text = provided.text;
    if (!text) {
      text = ensureContrast(mode === 'light' ? darkest : lightest, background, 7);
    }

    let primary = provided.primary;
    if (!primary) {
      const candidates = palette
        .filter((color) => color !== background && color !== text)
        .sort((a, b) => saturation(b) - saturation(a));
      primary = candidates[0] || (mode === 'light' ? darkest : lightest);
    }
    primary = ensureFill(primary, mode).fill;

    let accent = provided.accent;
    if (!accent) {
      const candidates = palette
        .filter((color) => color !== primary && color !== background && color !== text)
        .sort((a, b) => saturation(b) - saturation(a));
      accent = candidates[0] || mix(primary, text, 0.5);
    }
    accent = ensureContrast(accent, background, 3);

    return {
      background: normalizeHex(background) || '#000000',
      surface: normalizeHex(surface) || '#000000',
      primary,
      accent,
      text: normalizeHex(text) || readableOn(background),
    };
  }

  function createTokens(roles, mode) {
    const { background, surface, primary, accent, text } = roles;
    const light = mode === 'light';

    const primaryFill = ensureFill(primary, mode);
    const primaryValue = primaryFill.fill;
    const onPrimary = primaryFill.on;
    const primaryContainer = mix(primaryValue, background, light ? 0.84 : 0.72);
    const onPrimaryContainer = ensureContrast(
      light ? darken(primaryValue, 0.4) : lighten(primaryValue, 0.5),
      primaryContainer,
      4.5
    );

    const secondaryValue = ensureFill(ensureContrast(accent, background, 3), mode);
    const secondary = secondaryValue.fill;
    const onSecondary = secondaryValue.on;
    const secondaryContainer = mix(secondary, background, light ? 0.84 : 0.72);
    const onSecondaryContainer = ensureContrast(
      light ? darken(secondary, 0.4) : lighten(secondary, 0.5),
      secondaryContainer,
      4.5
    );

    const tertiaryValue = ensureFill(
      ensureContrast(mix(primaryValue, accent, 0.5), background, 3),
      mode
    );
    const tertiary = tertiaryValue.fill;
    const onTertiary = tertiaryValue.on;
    const tertiaryContainer = mix(tertiary, background, light ? 0.84 : 0.72);
    const onTertiaryContainer = ensureContrast(
      light ? darken(tertiary, 0.4) : lighten(tertiary, 0.5),
      tertiaryContainer,
      4.5
    );

    const surfaceDim = light ? mix(surface, text, 0.12) : mix(surface, '#000000', 0.3);
    const surfaceBright = light ? mix(surface, '#FFFFFF', 0.55) : mix(surface, text, 0.15);
    const surfaceContainerLowest = light ? mix(surface, '#FFFFFF', 0.75) : mix(surface, '#000000', 0.25);
    const surfaceContainerLow = light ? mix(surface, '#FFFFFF', 0.4) : mix(surface, text, 0.04);
    const surfaceContainer = light ? mix(surface, text, 0.04) : mix(surface, text, 0.07);
    const surfaceContainerHigh = light ? mix(surface, text, 0.07) : mix(surface, text, 0.1);
    const surfaceContainerHighest = light ? mix(surface, text, 0.1) : mix(surface, text, 0.14);

    const onSurfaceVariant = ensureContrast(
      mix(text, surface, light ? 0.22 : 0.28),
      surfaceContainer,
      4.5
    );
    const outline = ensureContrast(mix(text, surface, 0.55), surface, 3);
    const outlineVariant = mix(text, surface, light ? 0.82 : 0.78);

    const fixed = light
      ? {
          error: '#BA1A1A',
          onError: '#FFFFFF',
          errorContainer: '#FFDAD6',
          onErrorContainer: '#410002',
          success: '#1B6E3A',
          onSuccess: '#FFFFFF',
          successContainer: '#D7F5DF',
          onSuccessContainer: '#052B14',
          warning: '#8A5A00',
          onWarning: '#FFFFFF',
          warningContainer: '#FFEFC7',
          onWarningContainer: '#2B1A00',
        }
      : {
          error: '#FFB4AB',
          onError: '#690005',
          errorContainer: '#93000A',
          onErrorContainer: '#FFDAD6',
          success: '#8FDDA5',
          onSuccess: '#063A19',
          successContainer: '#0F5130',
          onSuccessContainer: '#B7F7C8',
          warning: '#FFD27A',
          onWarning: '#3D2A00',
          warningContainer: '#5C4300',
          onWarningContainer: '#FFE6AE',
        };

    return {
      primary: primaryValue,
      onPrimary,
      primaryContainer,
      onPrimaryContainer,
      secondary,
      onSecondary,
      secondaryContainer,
      onSecondaryContainer,
      tertiary,
      onTertiary,
      tertiaryContainer,
      onTertiaryContainer,
      ...fixed,
      background,
      onBackground: text,
      surface,
      surfaceDim,
      surfaceBright,
      surfaceContainerLowest,
      surfaceContainerLow,
      surfaceContainer,
      surfaceContainerHigh,
      surfaceContainerHighest,
      onSurface: text,
      surfaceVariant: surfaceContainerHighest,
      onSurfaceVariant,
      outline,
      outlineVariant,
      inverseSurface: text,
      inverseOnSurface: background,
      inversePrimary: light ? primaryContainer : lighten(primaryValue, 0.2),
    };
  }

  // Component-level UI tokens derived from the Material tokens above. Themes can
  // override any of them (flat `colors` keys or grouped under `ui`/`components`)
  // to recolour the app chrome independently from the base palette.
  const UI_TOKEN_GROUPS = [
    {
      id: 'chrome',
      label: 'Header, tabs & chrome',
      tokens: [
        { key: 'headerBg', label: 'Header background' },
        { key: 'headerText', label: 'Header text' },
        { key: 'headerMuted', label: 'Header muted text & icons' },
        { key: 'headerBorder', label: 'Header border' },
        { key: 'headerHover', label: 'Header button hover' },
        { key: 'tabBarBg', label: 'Tab bar background' },
        { key: 'tabBarBorder', label: 'Tab bar border' },
        { key: 'tabBg', label: 'Tab background' },
        { key: 'tabText', label: 'Tab text' },
        { key: 'tabHoverBg', label: 'Tab hover background' },
        { key: 'tabActiveBg', label: 'Active tab background' },
        { key: 'tabActiveText', label: 'Active tab text' },
        { key: 'tabActiveBorder', label: 'Active tab accent border' },
        { key: 'toolbarBg', label: 'Subtoolbar background' },
        { key: 'toolbarText', label: 'Subtoolbar text' },
        { key: 'toolbarBorder', label: 'Subtoolbar border' },
        { key: 'statusBarBg', label: 'Status bar background' },
        { key: 'statusBarText', label: 'Status bar text' },
        { key: 'statusBarBorder', label: 'Status bar border' },
        { key: 'editorBg', label: 'Editor canvas background' },
        { key: 'editorText', label: 'Editor canvas text' },
      ],
    },
    {
      id: 'sidebar',
      label: 'Sidebar & menus',
      tokens: [
        { key: 'sidebarBg', label: 'Sidebar background' },
        { key: 'sidebarBorder', label: 'Sidebar border' },
        { key: 'sidebarText', label: 'Sidebar text' },
        { key: 'sidebarMuted', label: 'Sidebar muted text & icons' },
        { key: 'menuBg', label: 'Menu background' },
        { key: 'menuText', label: 'Menu item text' },
        { key: 'menuHoverBg', label: 'Menu item hover background' },
        { key: 'menuHoverText', label: 'Menu item hover text' },
        { key: 'menuActiveBg', label: 'Menu item active background' },
        { key: 'menuActiveText', label: 'Menu item active text' },
        { key: 'menuBorder', label: 'Menu border' },
      ],
    },
    {
      id: 'sections',
      label: 'Sections, rows & borders',
      tokens: [
        { key: 'sectionBg', label: 'Section background' },
        { key: 'sectionHeaderBg', label: 'Section title background' },
        { key: 'sectionHeaderText', label: 'Section title text' },
        { key: 'sectionBorder', label: 'Section border' },
        { key: 'rowHoverBg', label: 'Row hover background' },
        { key: 'divider', label: 'Border separators' },
      ],
    },
    {
      id: 'copy',
      label: 'Copy buttons',
      tokens: [
        { key: 'copyBg', label: 'Copy button background' },
        { key: 'copyText', label: 'Copy button text & icon' },
        { key: 'copyBorder', label: 'Copy button border' },
        { key: 'copyHoverBg', label: 'Copy button hover background' },
        { key: 'copyHoverText', label: 'Copy button hover text' },
        { key: 'copyActiveBg', label: 'Copied state background' },
        { key: 'copyActiveText', label: 'Copied state text' },
      ],
    },
    {
      id: 'details',
      label: 'Icons, inputs & highlights',
      tokens: [
        { key: 'icon', label: 'Icons (muted)' },
        { key: 'iconActive', label: 'Icons (accent)' },
        { key: 'inputBg', label: 'Input background' },
        { key: 'inputText', label: 'Input text' },
        { key: 'inputBorder', label: 'Input border' },
        { key: 'scrollbar', label: 'Scrollbar thumb' },
        { key: 'scrollbarHover', label: 'Scrollbar thumb hover' },
        { key: 'selectionBg', label: 'Text selection background' },
        { key: 'selectionText', label: 'Text selection text' },
        { key: 'codeBg', label: 'Code block background' },
        { key: 'codeText', label: 'Code block text' },
      ],
    },
    {
      id: 'syntax',
      label: 'Syntax highlighting (legacy fallback)',
      tokens: [
        { key: 'syntaxKeyword', label: 'Syntax: keywords' },
        { key: 'syntaxString', label: 'Syntax: strings' },
        { key: 'syntaxNumber', label: 'Syntax: numbers' },
        { key: 'syntaxComment', label: 'Syntax: comments' },
        { key: 'syntaxType', label: 'Syntax: types & classes' },
        { key: 'syntaxProperty', label: 'Syntax: properties & keys' },
        { key: 'syntaxOperator', label: 'Syntax: operators' },
        { key: 'syntaxFunction', label: 'Syntax: functions & built-ins' },
        { key: 'syntaxVariable', label: 'Syntax: variables' },
        { key: 'syntaxConstant', label: 'Syntax: constants' },
        { key: 'syntaxTag', label: 'Syntax: HTML tags' },
        { key: 'syntaxRegexp', label: 'Syntax: regex literals' },
        { key: 'syntaxMeta', label: 'Syntax: directives & headings' },
        { key: 'syntaxDiffAdd', label: 'Syntax: diff additions' },
        { key: 'syntaxDiffRemove', label: 'Syntax: diff removals' },
      ],
    },
    {
      id: 'markdown',
      label: 'Markdown (editor)',
      tokens: [
        { key: 'mdHeading', label: 'MD: headings' },
        { key: 'mdHeadingMarker', label: 'MD: heading markers (#)' },
        { key: 'mdBold', label: 'MD: bold text' },
        { key: 'mdEmphasis', label: 'MD: italic text' },
        { key: 'mdStrongMarker', label: 'MD: bold markers (**)' },
        { key: 'mdEmphasisMarker', label: 'MD: italic markers (* _)' },
        { key: 'mdCode', label: 'MD: inline code' },
        { key: 'mdCodeFence', label: 'MD: code fence & language' },
        { key: 'mdLink', label: 'MD: link text' },
        { key: 'mdLinkUrl', label: 'MD: link URL' },
        { key: 'mdListMarker', label: 'MD: list markers' },
        { key: 'mdBlockquote', label: 'MD: blockquote marker' },
        { key: 'mdTable', label: 'MD: table separators' },
        { key: 'mdTaskDone', label: 'MD: completed task check' },
        { key: 'mdTaskOpen', label: 'MD: open task box' },
        { key: 'mdSeparator', label: 'MD: horizontal rules' },
      ],
    },
  ];

  const UI_TOKEN_KEYS = UI_TOKEN_GROUPS.flatMap((group) => group.tokens.map((token) => token.key));
  const UI_TOKEN_KEY_SET = new Set(UI_TOKEN_KEYS);

  function createUiTokens(colors) {
    return {
      headerBg: colors.surfaceContainerLow,
      headerText: colors.onSurface,
      headerMuted: colors.onSurfaceVariant,
      headerBorder: colors.outlineVariant,
      headerHover: colors.surfaceContainer,
      tabBarBg: colors.surfaceContainerLow,
      tabBarBorder: colors.outlineVariant,
      tabBg: colors.surfaceContainerLow,
      tabText: colors.onSurfaceVariant,
      tabHoverBg: colors.surfaceContainer,
      tabActiveBg: colors.surfaceContainerLowest,
      tabActiveText: colors.onSurface,
      tabActiveBorder: colors.primary,
      toolbarBg: colors.surfaceContainerLowest,
      toolbarText: colors.onSurfaceVariant,
      toolbarBorder: colors.outlineVariant,
      statusBarBg: colors.surfaceContainerLow,
      statusBarText: colors.onSurfaceVariant,
      statusBarBorder: colors.outlineVariant,
      editorBg: colors.surfaceContainerLowest,
      editorText: colors.onSurface,
      sidebarBg: colors.surfaceContainerLow,
      sidebarBorder: colors.outlineVariant,
      sidebarText: colors.onSurface,
      sidebarMuted: colors.onSurfaceVariant,
      menuBg: colors.surfaceContainerLowest,
      menuText: colors.onSurface,
      menuHoverBg: colors.surfaceContainer,
      menuHoverText: colors.onSurface,
      menuActiveBg: colors.surfaceContainerHigh,
      menuActiveText: colors.onSurface,
      menuBorder: colors.outlineVariant,
      sectionBg: colors.surfaceContainerLowest,
      sectionHeaderBg: colors.surfaceContainerLow,
      sectionHeaderText: colors.onSurface,
      sectionBorder: colors.outlineVariant,
      rowHoverBg: colors.surfaceContainerLow,
      divider: colors.outlineVariant,
      copyBg: colors.surfaceContainer,
      copyText: colors.onSurface,
      copyBorder: colors.outlineVariant,
      copyHoverBg: colors.surfaceContainerHigh,
      copyHoverText: colors.onSurface,
      copyActiveBg: colors.secondaryContainer,
      copyActiveText: colors.onSecondaryContainer,
      icon: colors.onSurfaceVariant,
      iconActive: colors.primary,
      inputBg: colors.surfaceContainerLowest,
      inputText: colors.onSurface,
      inputBorder: colors.outlineVariant,
      scrollbar: colors.outlineVariant,
      scrollbarHover: colors.outline,
      selectionBg: colors.primary,
      selectionText: colors.onPrimary,
      codeBg: colors.surfaceContainerLow,
      codeText: colors.onSurface,
      syntaxKeyword: colors.primary,
      syntaxString: colors.secondary,
      syntaxNumber: colors.tertiary,
      syntaxComment: colors.onSurfaceVariant,
      syntaxType: colors.tertiary,
      syntaxProperty: colors.primary,
      syntaxOperator: colors.onSurfaceVariant,
      syntaxFunction: colors.success,
      syntaxVariable: colors.onSurface,
      syntaxConstant: colors.warning,
      syntaxTag: colors.error,
      syntaxRegexp: colors.success,
      syntaxMeta: colors.secondary,
      syntaxDiffAdd: colors.success,
      syntaxDiffRemove: colors.error,
      mdHeading: colors.primary,
      mdHeadingMarker: colors.primary,
      mdBold: colors.onSurface,
      mdEmphasis: colors.onSurface,
      mdStrongMarker: colors.onSurfaceVariant,
      mdEmphasisMarker: colors.onSurfaceVariant,
      mdCode: colors.secondary,
      mdCodeFence: colors.secondary,
      mdLink: colors.tertiary,
      mdLinkUrl: colors.secondary,
      mdListMarker: colors.primary,
      mdBlockquote: colors.primary,
      mdTable: colors.onSurfaceVariant,
      mdTaskDone: colors.success,
      mdTaskOpen: colors.warning,
      mdSeparator: colors.onSurfaceVariant,
    };
  }

  function buildTheme(spec) {
    const palette = normalizePalette(spec?.palette);
    const mode = spec?.mode === 'light' ? 'light' : 'dark';
    const roles = resolveRoles({ ...spec, palette, mode });
    const colors = createTokens(roles, mode);

    const overrideSources = [];
    if (spec?.ui && typeof spec.ui === 'object') overrideSources.push(spec.ui);
    if (spec?.components && typeof spec.components === 'object') overrideSources.push(spec.components);
    if (spec?.colors && typeof spec.colors === 'object') overrideSources.push(spec.colors);

    const overrides = new Set();
    const uiOverrides = new Map();
    for (const source of overrideSources) {
      for (const [key, value] of Object.entries(source)) {
        const normalizedKey = key.replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
        const hex = normalizeHex(value);
        if (!hex) continue;
        if (Object.prototype.hasOwnProperty.call(colors, normalizedKey)) {
          colors[normalizedKey] = hex;
          overrides.add(normalizedKey);
        } else if (UI_TOKEN_KEY_SET.has(normalizedKey)) {
          uiOverrides.set(normalizedKey, hex);
        }
      }
    }

    const lightMode = mode === 'light';
    const syncFill = (fillName, containerName, onName, onContainerName) => {
      if (!overrides.has(fillName)) return;
      const fill = colors[fillName];
      if (!overrides.has(onName)) colors[onName] = readableOn(fill);
      if (!overrides.has(containerName)) {
        colors[containerName] = mix(fill, colors.background, lightMode ? 0.84 : 0.72);
      }
      if (!overrides.has(onContainerName)) {
        colors[onContainerName] = ensureContrast(
          lightMode ? darken(fill, 0.4) : lighten(fill, 0.5),
          colors[containerName],
          4.5
        );
      }
    };
    syncFill('primary', 'primaryContainer', 'onPrimary', 'onPrimaryContainer');
    syncFill('secondary', 'secondaryContainer', 'onSecondary', 'onSecondaryContainer');
    syncFill('tertiary', 'tertiaryContainer', 'onTertiary', 'onTertiaryContainer');
    syncFill('error', 'errorContainer', 'onError', 'onErrorContainer');
    syncFill('success', 'successContainer', 'onSuccess', 'onSuccessContainer');
    syncFill('warning', 'warningContainer', 'onWarning', 'onWarningContainer');

    const uiTokens = createUiTokens(colors);
    for (const [key, hex] of uiOverrides) uiTokens[key] = hex;
    Object.assign(colors, uiTokens);

    return {
      id: String(spec?.id || ''),
      name: String(spec?.name || 'Custom theme').slice(0, 80),
      mode,
      palette,
      roles,
      colors,
    };
  }

  function themeVariableName(key) {
    return `--color-${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
  }

  /* ------------------------------------------------------------------ */
  /* Editor (syntax) themes — independent of the app theme.              */
  /* ------------------------------------------------------------------ */

  const EDITOR_DEFAULT_COLORS = {
    dark: {
      editorBackground: '#1E1E1E',
      editorForeground: '#D4D4D4',
      editorLineHighlight: '#2A2D2E',
      editorCursor: '#AEAFAD',
      editorSelectionBackground: '#264F78',
      editorIndentGuide: '#404040',
      editorActiveIndentGuide: '#707070',
      editorWhitespace: '#3B3B3B',
      minimapBackground: '#252526',
      keyword: '#569CD6',
      storage: '#569CD6',
      string: '#CE9178',
      number: '#B5CEA8',
      constant: '#569CD6',
      comment: '#6A9955',
      type: '#4EC9B0',
      className: '#4EC9B0',
      function: '#DCDCAA',
      supportFunction: '#DCDCAA',
      builtin: '#DCDCAA',
      variable: '#9CDCFE',
      parameter: '#9CDCFE',
      property: '#9CDCFE',
      operator: '#D4D4D4',
      punctuation: '#D4D4D4',
      tag: '#569CD6',
      attributeName: '#9CDCFE',
      attributeValue: '#CE9178',
      regexp: '#D16969',
      meta: '#C586C0',
      diffAdded: '#357135',
      diffRemoved: '#A1260D',
      diffModified: '#0E639C',
      mdHeading: '#569CD6',
      mdHeadingMarker: '#569CD6',
      mdBold: '#D4D4D4',
      mdEmphasis: '#D4D4D4',
      mdStrongMarker: '#808080',
      mdEmphasisMarker: '#808080',
      mdCode: '#CE9178',
      mdCodeFence: '#CE9178',
      mdLink: '#4EC9B0',
      mdLinkUrl: '#3794FF',
      mdListMarker: '#569CD6',
      mdBlockquote: '#569CD6',
      mdTable: '#808080',
      mdTaskDone: '#6A9955',
      mdTaskOpen: '#DCDCAA',
      mdSeparator: '#808080',
    },
    light: {
      editorBackground: '#FFFFFF',
      editorForeground: '#000000',
      editorLineHighlight: '#F0F0F0',
      editorCursor: '#000000',
      editorSelectionBackground: '#ADD6FF',
      editorIndentGuide: '#D3D3D3',
      editorActiveIndentGuide: '#939393',
      editorWhitespace: '#BFBFBF',
      minimapBackground: '#F3F3F3',
      keyword: '#0000FF',
      storage: '#0000FF',
      string: '#A31515',
      number: '#098658',
      constant: '#0000FF',
      comment: '#008000',
      type: '#267F99',
      className: '#267F99',
      function: '#795E26',
      supportFunction: '#795E26',
      builtin: '#795E26',
      variable: '#001080',
      parameter: '#001080',
      property: '#001080',
      operator: '#000000',
      punctuation: '#000000',
      tag: '#800000',
      attributeName: '#F00F0F',
      attributeValue: '#0451A5',
      regexp: '#0451A5',
      meta: '#AF00DB',
      diffAdded: '#388A34',
      diffRemoved: '#EE0000',
      diffModified: '#0366B3',
      mdHeading: '#0451A5',
      mdHeadingMarker: '#0451A5',
      mdBold: '#000000',
      mdEmphasis: '#000000',
      mdStrongMarker: '#8A8A8A',
      mdEmphasisMarker: '#8A8A8A',
      mdCode: '#A31515',
      mdCodeFence: '#A31515',
      mdLink: '#267F99',
      mdLinkUrl: '#0451A5',
      mdListMarker: '#0000FF',
      mdBlockquote: '#0000FF',
      mdTable: '#8A8A8A',
      mdTaskDone: '#008000',
      mdTaskOpen: '#795E26',
      mdSeparator: '#8A8A8A',
    },
  };

  const SYNTAX_THEME_SPECS = [
    {
      id: 'editor-dark-plus',
      name: 'Dark+ (VS Code)',
      mode: 'dark',
      colors: { ...EDITOR_DEFAULT_COLORS.dark },
    },
    {
      id: 'editor-light-plus',
      name: 'Light+ (VS Code)',
      mode: 'light',
      colors: { ...EDITOR_DEFAULT_COLORS.light },
    },
    {
      id: 'editor-monokai',
      name: 'Monokai',
      mode: 'dark',
      colors: {
        editorBackground: '#272822',
        editorForeground: '#F8F8F2',
        editorLineHighlight: '#3E3D32',
        editorCursor: '#F8F8F0',
        editorSelectionBackground: '#49483E',
        editorIndentGuide: '#3B3A32',
        editorActiveIndentGuide: '#75715E',
        editorWhitespace: '#3B3A32',
        minimapBackground: '#272822',
        keyword: '#F92672',
        storage: '#F92672',
        string: '#E6DB74',
        number: '#AE81FF',
        constant: '#AE81FF',
        comment: '#75715E',
        type: '#66D9EF',
        className: '#A6E22E',
        function: '#A6E22E',
        supportFunction: '#66D9EF',
        builtin: '#66D9EF',
        variable: '#F8F8F2',
        parameter: '#FD971F',
        property: '#F8F8F2',
        operator: '#F92672',
        punctuation: '#F8F8F2',
        tag: '#F92672',
        attributeName: '#A6E22E',
        attributeValue: '#E6DB74',
        regexp: '#E6DB74',
        meta: '#FD971F',
        diffAdded: '#A6E22E',
        diffRemoved: '#F92672',
        diffModified: '#66D9EF',
        mdHeading: '#66D9EF',
        mdHeadingMarker: '#F92672',
        mdBold: '#F8F8F2',
        mdEmphasis: '#F8F8F2',
        mdStrongMarker: '#75715E',
        mdEmphasisMarker: '#75715E',
        mdCode: '#E6DB74',
        mdCodeFence: '#E6DB74',
        mdLink: '#A6E22E',
        mdLinkUrl: '#66D9EF',
        mdListMarker: '#F92672',
        mdBlockquote: '#FD971F',
        mdTable: '#75715E',
        mdTaskDone: '#A6E22E',
        mdTaskOpen: '#FD971F',
        mdSeparator: '#75715E',
      },
    },
    {
      id: 'editor-one-dark',
      name: 'One Dark',
      mode: 'dark',
      colors: {
        editorBackground: '#282C34',
        editorForeground: '#ABB2BF',
        editorLineHighlight: '#2C313C',
        editorCursor: '#528BFF',
        editorSelectionBackground: '#3E4451',
        editorIndentGuide: '#3A3F4B',
        editorActiveIndentGuide: '#528BFF',
        editorWhitespace: '#3A3F4B',
        minimapBackground: '#21252B',
        keyword: '#C678DD',
        storage: '#C678DD',
        string: '#98C379',
        number: '#D19A66',
        constant: '#D19A66',
        comment: '#7F848E',
        type: '#E5C07B',
        className: '#E5C07B',
        function: '#61AFEF',
        supportFunction: '#56B6C2',
        builtin: '#56B6C2',
        variable: '#E06C75',
        parameter: '#ABB2BF',
        property: '#56B6C2',
        operator: '#56B6C2',
        punctuation: '#ABB2BF',
        tag: '#E06C75',
        attributeName: '#D19A66',
        attributeValue: '#98C379',
        regexp: '#56B6C2',
        meta: '#C678DD',
        diffAdded: '#98C379',
        diffRemoved: '#E06C75',
        diffModified: '#61AFEF',
        mdHeading: '#E5C07B',
        mdHeadingMarker: '#C678DD',
        mdBold: '#ABB2BF',
        mdEmphasis: '#ABB2BF',
        mdStrongMarker: '#7F848E',
        mdEmphasisMarker: '#7F848E',
        mdCode: '#98C379',
        mdCodeFence: '#98C379',
        mdLink: '#56B6C2',
        mdLinkUrl: '#61AFEF',
        mdListMarker: '#C678DD',
        mdBlockquote: '#56B6C2',
        mdTable: '#7F848E',
        mdTaskDone: '#98C379',
        mdTaskOpen: '#D19A66',
        mdSeparator: '#7F848E',
      },
    },
    {
      id: 'editor-github-light',
      name: 'GitHub Light',
      mode: 'light',
      colors: {
        editorBackground: '#FFFFFF',
        editorForeground: '#1F2328',
        editorLineHighlight: '#F6F8FA',
        editorCursor: '#1F2328',
        editorSelectionBackground: '#B6E3FF',
        editorIndentGuide: '#D8DEE4',
        editorActiveIndentGuide: '#AFB8C1',
        editorWhitespace: '#D8DEE4',
        minimapBackground: '#F6F8FA',
        keyword: '#CF222E',
        storage: '#CF222E',
        string: '#0A3069',
        number: '#0550AE',
        constant: '#0550AE',
        comment: '#59636E',
        type: '#953800',
        className: '#953800',
        function: '#8250DF',
        supportFunction: '#8250DF',
        builtin: '#8250DF',
        variable: '#0550AE',
        parameter: '#1F2328',
        property: '#0550AE',
        operator: '#CF222E',
        punctuation: '#1F2328',
        tag: '#116329',
        attributeName: '#0550AE',
        attributeValue: '#0A3069',
        regexp: '#116329',
        meta: '#8250DF',
        diffAdded: '#116329',
        diffRemoved: '#CF222E',
        diffModified: '#0550AE',
        mdHeading: '#0550AE',
        mdHeadingMarker: '#CF222E',
        mdBold: '#1F2328',
        mdEmphasis: '#1F2328',
        mdStrongMarker: '#59636E',
        mdEmphasisMarker: '#59636E',
        mdCode: '#0A3069',
        mdCodeFence: '#0A3069',
        mdLink: '#0550AE',
        mdLinkUrl: '#0969DA',
        mdListMarker: '#CF222E',
        mdBlockquote: '#8250DF',
        mdTable: '#59636E',
        mdTaskDone: '#116329',
        mdTaskOpen: '#953800',
        mdSeparator: '#59636E',
      },
    },
    {
      id: 'editor-solarized-dark',
      name: 'Solarized Dark',
      mode: 'dark',
      colors: {
        editorBackground: '#002B36',
        editorForeground: '#839496',
        editorLineHighlight: '#073642',
        editorCursor: '#93A1A1',
        editorSelectionBackground: '#073642',
        editorIndentGuide: '#073642',
        editorActiveIndentGuide: '#586E75',
        editorWhitespace: '#073642',
        minimapBackground: '#00212B',
        keyword: '#859900',
        storage: '#859900',
        string: '#2AA198',
        number: '#D33682',
        constant: '#D33682',
        comment: '#586E75',
        type: '#B58900',
        className: '#B58900',
        function: '#268BD2',
        supportFunction: '#268BD2',
        builtin: '#268BD2',
        variable: '#839496',
        parameter: '#839496',
        property: '#268BD2',
        operator: '#859900',
        punctuation: '#839496',
        tag: '#268BD2',
        attributeName: '#268BD2',
        attributeValue: '#2AA198',
        regexp: '#2AA198',
        meta: '#859900',
        diffAdded: '#859900',
        diffRemoved: '#DC322F',
        diffModified: '#268BD2',
        mdHeading: '#268BD2',
        mdHeadingMarker: '#859900',
        mdBold: '#839496',
        mdEmphasis: '#839496',
        mdStrongMarker: '#586E75',
        mdEmphasisMarker: '#586E75',
        mdCode: '#2AA198',
        mdCodeFence: '#2AA198',
        mdLink: '#B58900',
        mdLinkUrl: '#268BD2',
        mdListMarker: '#859900',
        mdBlockquote: '#D33682',
        mdTable: '#586E75',
        mdTaskDone: '#859900',
        mdTaskOpen: '#B58900',
        mdSeparator: '#586E75',
      },
    },
    {
      id: 'editor-dracula',
      name: 'Dracula',
      mode: 'dark',
      colors: {
        editorBackground: '#282A36',
        editorForeground: '#F8F8F2',
        editorLineHighlight: '#44475A',
        editorCursor: '#F8F8F2',
        editorSelectionBackground: '#44475A',
        editorIndentGuide: '#343746',
        editorActiveIndentGuide: '#6272A4',
        editorWhitespace: '#343746',
        minimapBackground: '#21222C',
        keyword: '#FF79C6',
        storage: '#FF79C6',
        string: '#F1FA8C',
        number: '#BD93F9',
        constant: '#BD93F9',
        comment: '#6272A4',
        type: '#8BE9FD',
        className: '#8BE9FD',
        function: '#50FA7B',
        supportFunction: '#8BE9FD',
        builtin: '#8BE9FD',
        variable: '#F8F8F2',
        parameter: '#FFB86C',
        property: '#F8F8F2',
        operator: '#FF79C6',
        punctuation: '#F8F8F2',
        tag: '#FF79C6',
        attributeName: '#50FA7B',
        attributeValue: '#F1FA8C',
        regexp: '#F1FA8C',
        meta: '#FFB86C',
        diffAdded: '#50FA7B',
        diffRemoved: '#FF5555',
        diffModified: '#8BE9FD',
        mdHeading: '#FF79C6',
        mdHeadingMarker: '#8BE9FD',
        mdBold: '#F8F8F2',
        mdEmphasis: '#F8F8F2',
        mdStrongMarker: '#6272A4',
        mdEmphasisMarker: '#6272A4',
        mdCode: '#F1FA8C',
        mdCodeFence: '#F1FA8C',
        mdLink: '#8BE9FD',
        mdLinkUrl: '#FF79C6',
        mdListMarker: '#FF79C6',
        mdBlockquote: '#FFB86C',
        mdTable: '#6272A4',
        mdTaskDone: '#50FA7B',
        mdTaskOpen: '#FFB86C',
        mdSeparator: '#6272A4',
      },
    },
  ];

  const SYNTAX_TOKEN_GROUPS = [
    {
      id: 'editor',
      label: 'Editor canvas',
      tokens: [
        { key: 'editorBackground', label: 'Editor background' },
        { key: 'editorForeground', label: 'Editor text' },
        { key: 'editorLineHighlight', label: 'Current line highlight' },
        { key: 'editorCursor', label: 'Text cursor' },
        { key: 'editorSelectionBackground', label: 'Text selection' },
        { key: 'editorIndentGuide', label: 'Indent guides' },
        { key: 'editorActiveIndentGuide', label: 'Active indent guide' },
        { key: 'editorWhitespace', label: 'Whitespace dots' },
        { key: 'minimapBackground', label: 'Minimap background' },
      ],
    },
    {
      id: 'syntax',
      label: 'Syntax tokens',
      tokens: [
        { key: 'keyword', label: 'Keywords' },
        { key: 'storage', label: 'Storage / declarations' },
        { key: 'string', label: 'Strings' },
        { key: 'number', label: 'Numbers' },
        { key: 'constant', label: 'Constants' },
        { key: 'comment', label: 'Comments' },
        { key: 'type', label: 'Types' },
        { key: 'className', label: 'Classes' },
        { key: 'function', label: 'Functions' },
        { key: 'supportFunction', label: 'Built-in functions' },
        { key: 'builtin', label: 'Built-ins' },
        { key: 'variable', label: 'Variables' },
        { key: 'parameter', label: 'Parameters' },
        { key: 'property', label: 'Properties & keys' },
        { key: 'operator', label: 'Operators' },
        { key: 'punctuation', label: 'Punctuation' },
        { key: 'tag', label: 'HTML/XML tags' },
        { key: 'attributeName', label: 'Attributes' },
        { key: 'attributeValue', label: 'Attribute values' },
        { key: 'regexp', label: 'Regular expressions' },
        { key: 'meta', label: 'Directives & annotations' },
        { key: 'diffAdded', label: 'Diff additions' },
        { key: 'diffRemoved', label: 'Diff removals' },
        { key: 'diffModified', label: 'Diff modifications' },
      ],
    },
    {
      id: 'markdownSyntax',
      label: 'Markdown syntax',
      tokens: [
        { key: 'mdHeading', label: 'Headings' },
        { key: 'mdHeadingMarker', label: 'Heading markers (#)' },
        { key: 'mdBold', label: 'Bold text' },
        { key: 'mdEmphasis', label: 'Italic text' },
        { key: 'mdStrongMarker', label: 'Bold markers (**)' },
        { key: 'mdEmphasisMarker', label: 'Italic markers (* _)' },
        { key: 'mdCode', label: 'Inline code' },
        { key: 'mdCodeFence', label: 'Code fences & language' },
        { key: 'mdLink', label: 'Link text' },
        { key: 'mdLinkUrl', label: 'Link URLs' },
        { key: 'mdListMarker', label: 'List markers' },
        { key: 'mdBlockquote', label: 'Blockquote markers' },
        { key: 'mdTable', label: 'Table pipes & separators' },
        { key: 'mdTaskDone', label: 'Completed task check' },
        { key: 'mdTaskOpen', label: 'Open task box' },
        { key: 'mdSeparator', label: 'Horizontal rules' },
      ],
    },
  ];

  const SYNTAX_TOKEN_KEYS = SYNTAX_TOKEN_GROUPS.flatMap((group) => group.tokens.map((token) => token.key));
  const SYNTAX_TOKEN_KEY_SET = new Set(SYNTAX_TOKEN_KEYS);
  const SYNTAX_COLOR_KEYS = [...SYNTAX_TOKEN_KEYS];

  function normalizeSyntaxColorMap(source) {
    const out = {};
    if (!source || typeof source !== 'object') return out;
    for (const [key, value] of Object.entries(source)) {
      const normalizedKey = String(key).replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
      const hex = normalizeHex(value);
      if (hex && SYNTAX_TOKEN_KEY_SET.has(normalizedKey)) out[normalizedKey] = hex;
    }
    return out;
  }

  function normalizeSyntaxThemeSpec(spec) {
    if (!spec || typeof spec !== 'object') return null;
    const id = String(spec.id || '').trim();
    const name = String(spec.name || '').trim().slice(0, 80);
    if (!id || !name) return null;
    const mode = spec.mode === 'light' ? 'light' : 'dark';
    const colors = normalizeSyntaxColorMap(spec.colors);

    const nested =
      spec.syntax && typeof spec.syntax === 'object' ? normalizeSyntaxColorMap(spec.syntax) : {};
    const editor =
      spec.editor && typeof spec.editor === 'object' ? normalizeSyntaxColorMap(spec.editor) : {};
    const markdown =
      spec.markdown && typeof spec.markdown === 'object' ? normalizeSyntaxColorMap(spec.markdown) : {};
    for (const [key, value] of Object.entries(nested)) if (!colors[key]) colors[key] = value;
    for (const [key, value] of Object.entries(editor)) if (!colors[key]) colors[key] = value;
    for (const [key, value] of Object.entries(markdown)) if (!colors[key]) colors[key] = value;

    if (!Object.keys(colors).length) return null;
    return { id, name, mode, colors };
  }

  function buildSyntaxTheme(spec) {
    const normalized = normalizeSyntaxThemeSpec({
      id: spec?.id || 'syntax-theme',
      name: spec?.name || 'Custom syntax theme',
      mode: spec?.mode === 'light' ? 'light' : 'dark',
      colors: spec?.colors,
      syntax: spec?.syntax,
      editor: spec?.editor,
      markdown: spec?.markdown,
    });
    const mode = spec?.mode === 'light' ? 'light' : 'dark';
    const base = { ...(mode === 'light' ? EDITOR_DEFAULT_COLORS.light : EDITOR_DEFAULT_COLORS.dark) };
    const colors = { ...base, ...(normalized?.colors || {}) };
    return {
      id: String(spec?.id || normalized?.id || 'syntax-theme'),
      name: String(spec?.name || normalized?.name || 'Custom syntax theme').slice(0, 80),
      mode,
      colors,
    };
  }

  const SYNTAX_THEMES = SYNTAX_THEME_SPECS.map(buildSyntaxTheme);
  const DEFAULT_SYNTAX_THEME_ID = SYNTAX_THEMES[0].id;

  function customSyntaxThemes(specs) {
    return (Array.isArray(specs) ? specs : [])
      .map(normalizeSyntaxThemeSpec)
      .filter(Boolean)
      .map((spec) => buildSyntaxTheme(spec));
  }

  function resolveSyntaxTheme(id, specs) {
    const custom = customSyntaxThemes(specs);
    return [...SYNTAX_THEMES, ...custom].find((theme) => theme.id === id) || SYNTAX_THEMES[0];
  }

  function parseSyntaxThemeJson(text) {
    let data;
    try {
      data = JSON.parse(String(text || ''));
    } catch {
      return null;
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;

    const isSyntaxTheme = (value) => {
      if (!value || typeof value !== 'object') return false;
      const direct = normalizeSyntaxColorMap(value.colors);
      const nested = normalizeSyntaxColorMap(value.syntax);
      const editor = normalizeSyntaxColorMap(value.editor);
      const markdown = normalizeSyntaxColorMap(value.markdown);
      return Object.keys(direct).length + Object.keys(nested).length + Object.keys(editor).length + Object.keys(markdown).length > 0;
    };

    const spec = normalizeSyntaxThemeSpec({
      id: String(data.id || 'syntax-import'),
      name: String(data.name || 'Imported syntax theme').slice(0, 80),
      mode: data.mode === 'light' ? 'light' : 'dark',
      colors: data.colors,
      syntax: data.syntax,
      editor: data.editor,
      markdown: data.markdown,
    });
    if (!spec) return null;
    if (!isSyntaxTheme(data)) return null;
    return spec;
  }

  function serializeSyntaxTheme(themeOrSpec) {
    const built = buildSyntaxTheme(themeOrSpec || {});
    return JSON.stringify(
      {
        id: built.id,
        name: built.name,
        mode: built.mode,
        colors: built.colors,
      },
      null,
      2
    );
  }

  function syntaxVariableName(key) {
    return `--syntax-${String(key).replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
  }

  function applySyntaxTheme(theme, customSpecs = []) {
    const root = document.documentElement;
    const resolved =
      theme && theme.colors && theme.name
        ? theme
        : resolveSyntaxTheme(theme?.id || theme, customSpecs);
    const colors = resolved.colors || {};
    for (const key of SYNTAX_COLOR_KEYS) {
      const value = colors[key];
      if (!value) continue;
      const { r, g, b } = hexToRgb(value);
      root.style.setProperty(syntaxVariableName(key), `${r} ${g} ${b}`);
    }
    root.dataset.syntaxThemeId = resolved.id || '';
    root.dataset.syntaxThemeMode = resolved.mode;
    return resolved;
  }

  function themeVariableName(key) {
    return `--color-${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
  }

  function applyTheme(theme) {
    const root = document.documentElement;
    const resolved = theme && theme.colors ? theme : buildTheme(theme || {});
    for (const [key, value] of Object.entries(resolved.colors)) {
      const { r, g, b } = hexToRgb(value);
      root.style.setProperty(themeVariableName(key), `${r} ${g} ${b}`);
    }
    root.dataset.themeMode = resolved.mode;
    root.dataset.themeId = resolved.id || '';
    root.style.colorScheme = resolved.mode;
  }

  const THEME_SPECS = [
    {
      id: 'slate-mint',
      name: 'Slate Mint',
      mode: 'dark',
      palette: ['#37353E', '#44444E', '#715A5A', '#D3DAD9'],
      roles: {
        background: '#2A282F',
        surface: '#37353E',
        primary: '#D3DAD9',
        accent: '#715A5A',
        text: '#ECEBF0',
      },
    },
    {
      id: 'indigo-sky',
      name: 'Indigo Sky',
      mode: 'light',
      palette: ['#091540', '#1B2CC1', '#7692FF', '#ABD2FA'],
      roles: {
        background: '#EEF4FF',
        surface: '#F8FBFF',
        primary: '#1B2CC1',
        accent: '#7692FF',
        text: '#091540',
      },
    },
    {
      id: 'rose-blush',
      name: 'Rose Blush',
      mode: 'light',
      palette: ['#FCF8F8', '#FBEFEF', '#F9DFDF', '#F5AFAF'],
      roles: {
        background: '#FCF8F8',
        surface: '#FFFDFD',
        primary: '#B34F60',
        accent: '#F5AFAF',
        text: '#3D252A',
      },
    },
    {
      id: 'rosewood-cream',
      name: 'Rosewood Cream',
      mode: 'light',
      palette: ['#CB7087', '#EDBECA', '#FFD6DC', '#FFF1E4'],
      roles: {
        background: '#FFF1E4',
        surface: '#FFFAF5',
        primary: '#A94761',
        accent: '#CB7087',
        text: '#3D2028',
      },
    },
    {
      id: 'meadow-navy',
      name: 'Meadow Navy',
      mode: 'light',
      palette: ['#B5E18B', '#F0FFC2', '#EAE6BC', '#28396C'],
      roles: {
        background: '#F0FFC2',
        surface: '#FAFFE8',
        primary: '#28396C',
        accent: '#5F8B3A',
        text: '#1B2547',
      },
    },
    {
      id: 'burgundy-ivory',
      name: 'Burgundy Ivory',
      mode: 'light',
      palette: ['#800020', '#F3E6D5', '#FFF9F2', '#D45060'],
      roles: {
        background: '#FFF9F2',
        surface: '#FDF2E6',
        primary: '#800020',
        accent: '#D45060',
        text: '#3A0A14',
      },
    },
    {
      id: 'amber-sand',
      name: 'Amber Sand',
      mode: 'light',
      palette: ['#FEF3E2', '#F4AE52', '#D4621A', '#2A1A0E'],
      roles: {
        background: '#FEF3E2',
        surface: '#FFFAF1',
        primary: '#B34A12',
        accent: '#F4AE52',
        text: '#2A1A0E',
      },
    },
    {
      id: 'lagoon-mist',
      name: 'Lagoon Mist',
      mode: 'light',
      palette: ['#071B2B', '#167D8D', '#B9E4E8', '#EEEEEE'],
      roles: {
        background: '#EEEEEE',
        surface: '#F8FCFC',
        primary: '#167D8D',
        accent: '#B9E4E8',
        text: '#071B2B',
      },
    },
    {
      id: 'ember-navy',
      name: 'Ember Navy',
      mode: 'dark',
      palette: ['#FF6500', '#1E3E62', '#0B192C', '#000000'],
      roles: {
        background: '#060D17',
        surface: '#0B192C',
        primary: '#FF6500',
        accent: '#1E3E62',
        text: '#F0F4F8',
      },
    },
    {
      id: 'forest-sage',
      name: 'Forest Sage',
      mode: 'dark',
      palette: ['#092328', '#12544F', '#2A835F', '#8BBB92'],
      roles: {
        background: '#06191C',
        surface: '#092328',
        primary: '#8BBB92',
        accent: '#2A835F',
        text: '#E7F3E9',
      },
    },
    {
      id: 'ultraviolet',
      name: 'Ultraviolet',
      mode: 'dark',
      palette: ['#2F2FE4', '#162E93', '#1A1953', '#080616'],
      roles: {
        background: '#080616',
        surface: '#11102A',
        primary: '#9A9AFF',
        accent: '#2F2FE4',
        text: '#E9E7FF',
      },
    },
  ];

  const THEMES = THEME_SPECS.map(buildTheme);
  const DEFAULT_THEME_ID = THEMES[0].id;

  function customThemes(specs) {
    return (Array.isArray(specs) ? specs : [])
      .filter((spec) => spec && typeof spec === 'object')
      .map((spec) => buildTheme({ ...spec, id: spec.id || `theme-${spec.name || 'custom'}` }));
  }

  function resolveTheme(id, specs) {
    const custom = customThemes(specs);
    return [...THEMES, ...custom].find((theme) => theme.id === id) || THEMES[0];
  }

  function parseThemeJson(text) {
    let data;
    try {
      data = JSON.parse(String(text || ''));
    } catch {
      return null;
    }

    if (Array.isArray(data)) {
      if (data.filter((color) => normalizeHex(color)).length < 1) return null;
      data = { palette: data, mode: 'dark', name: 'Imported theme' };
    }
    if (!data || typeof data !== 'object') return null;

    const sourcePalette = Array.isArray(data.palette)
      ? data.palette
      : Array.isArray(data.paletteColors)
        ? data.paletteColors
        : [];
    const palette = sourcePalette.map(normalizeHex).filter(Boolean);
    if (!palette.length && data.colors && typeof data.colors === 'object') {
      const getColor = (key) =>
        normalizeHex(data.colors[key] || data.colors[key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)]);
      for (const key of ['background', 'surface', 'primary', 'accent']) {
        const color = getColor(key);
        if (color) palette.push(color);
      }
    }
    if (!palette.length) return null;
    while (palette.length < 4) palette.push(palette[palette.length - 1]);

    const roles = normalizeRoles(data.roles);
    const colors = data.colors && typeof data.colors === 'object' ? data.colors : undefined;
    const ui = {};
    for (const source of [data.ui, data.components]) {
      if (!source || typeof source !== 'object') continue;
      for (const [key, value] of Object.entries(source)) {
        if (normalizeHex(value)) ui[key] = value;
      }
    }
    return {
      name: String(data.name || 'Imported theme').slice(0, 80),
      mode: data.mode === 'light' ? 'light' : 'dark',
      palette: palette.slice(0, 4),
      ...(roles ? { roles } : {}),
      ...(colors ? { colors } : {}),
      ...(Object.keys(ui).length ? { ui } : {}),
    };
  }

  function serializeTheme(themeOrSpec) {
    const built = buildTheme(themeOrSpec || {});
    return JSON.stringify(
      {
        name: built.name,
        mode: built.mode,
        palette: built.palette,
        ...(built.roles ? { roles: built.roles } : {}),
        colors: built.colors,
      },
      null,
      2
    );
  }

  function isUiTokenKey(key) {
    const normalized = String(key || '').replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
    return UI_TOKEN_KEY_SET.has(normalized);
  }

  DevPad.themes = {
    THEMES,
    DEFAULT_THEME_ID,
    UI_TOKEN_GROUPS,
    UI_TOKEN_KEYS,
    isUiTokenKey,
    createUiTokens,
    buildTheme,
    customThemes,
    resolveTheme,
    applyTheme,
    parseThemeJson,
    serializeTheme,
    SYNTAX_THEMES,
    SYNTAX_TOKEN_GROUPS,
    SYNTAX_TOKEN_KEYS,
    SYNTAX_COLOR_KEYS,
    DEFAULT_SYNTAX_THEME_ID,
    buildSyntaxTheme,
    customSyntaxThemes,
    resolveSyntaxTheme,
    parseSyntaxThemeJson,
    serializeSyntaxTheme,
    applySyntaxTheme,
    normalizeSyntaxColorMap,
    normalizeHex,
    contrast,
  };
})();
