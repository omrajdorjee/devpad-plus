import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);

function loadThemes() {
  global.window = {};
  const themesPath = require.resolve('../src/renderer/themes.js');
  delete require.cache[themesPath];
  require(themesPath);
  return global.window.DevPad.themes;
}

const CANDY_CANE = {
  name: 'Candy Cane',
  mode: 'dark',
  palette: ['#1A1210', '#E53935', '#FFF5F5', '#43A047'],
  roles: {
    background: '#1A1210',
    surface: '#2A1E1A',
    primary: '#E53935',
    accent: '#FFF5F5',
    text: '#FFE8E0',
  },
  colors: {
    primary: '#E53935',
    onPrimary: '#FFFFFF',
    primaryContainer: '#8A1A1A',
    onPrimaryContainer: '#FFC2C2',
    secondary: '#FFF5F5',
    background: '#1A1210',
    onBackground: '#FFE8E0',
    surface: '#2A1E1A',
    surfaceContainerLowest: '#140C0A',
    surfaceContainerLow: '#2E221E',
    surfaceContainer: '#322622',
    surfaceContainerHigh: '#362A26',
    onSurface: '#FFE8E0',
  },
};

test('built-in themes derive component tokens from the Material tokens', () => {
  const T = loadThemes();
  assert.ok(T.UI_TOKEN_KEYS.length >= 50);
  const theme = T.THEMES[0];
  assert.equal(theme.colors.headerBg, theme.colors.surfaceContainerLow);
  assert.equal(theme.colors.tabActiveBg, theme.colors.surfaceContainerLowest);
  assert.equal(theme.colors.sidebarBg, theme.colors.surfaceContainerLow);
  assert.equal(theme.colors.menuActiveBg, theme.colors.surfaceContainerHigh);
  assert.equal(theme.colors.sectionBg, theme.colors.surfaceContainerLowest);
  assert.equal(theme.colors.sectionHeaderBg, theme.colors.surfaceContainerLow);
  assert.equal(theme.colors.divider, theme.colors.outlineVariant);
  assert.equal(theme.colors.copyBg, theme.colors.surfaceContainer);
  assert.equal(theme.colors.copyActiveBg, theme.colors.secondaryContainer);
  assert.equal(theme.colors.icon, theme.colors.onSurfaceVariant);
  assert.equal(theme.colors.iconActive, theme.colors.primary);
  for (const key of T.UI_TOKEN_KEYS) {
    assert.match(theme.colors[key], /^#[0-9A-F]{6}$/, `${key} should be a hex colour`);
  }
});

test('component tokens accept flat, kebab-case, ui and components overrides', () => {
  const T = loadThemes();
  const flat = T.buildTheme({
    ...CANDY_CANE,
    colors: {
      ...CANDY_CANE.colors,
      headerBg: '#111111',
      'copy-bg': '#222222',
      sectionHeaderBg: '#333333',
      divider: '#444444',
      icon: '#555555',
      unknownToken: '#ABCDEF',
      invalid: 'not-a-colour',
    },
  });
  assert.equal(flat.colors.headerBg, '#111111');
  assert.equal(flat.colors.copyBg, '#222222');
  assert.equal(flat.colors.sectionHeaderBg, '#333333');
  assert.equal(flat.colors.divider, '#444444');
  assert.equal(flat.colors.icon, '#555555');
  assert.equal(flat.colors.unknownToken, undefined);
  assert.equal(flat.colors.invalid, undefined);

  const grouped = T.buildTheme({
    ...CANDY_CANE,
    colors: undefined,
    ui: { 'tab-active-bg': '#101010', copyText: '#F0F0F0' },
    components: { sidebarBg: '#202020', menuActiveBg: '#303030' },
  });
  assert.equal(grouped.colors.tabActiveBg, '#101010');
  assert.equal(grouped.colors.copyText, '#F0F0F0');
  assert.equal(grouped.colors.sidebarBg, '#202020');
  assert.equal(grouped.colors.menuActiveBg, '#303030');
  // colors wins over ui/components for the same token.
  const precedence = T.buildTheme({
    palette: CANDY_CANE.palette,
    mode: 'dark',
    ui: { copyBg: '#111111' },
    colors: { copyBg: '#999999' },
  });
  assert.equal(precedence.colors.copyBg, '#999999');
});

test('palette-derived component colours follow overridden Material tokens', () => {
  const T = loadThemes();
  const theme = T.buildTheme({
    name: 'Derived',
    mode: 'dark',
    palette: ['#101010', '#202020', '#303030', '#404040'],
    colors: { primary: '#00AA00', surfaceContainerLow: '#123456' },
  });
  assert.equal(theme.colors.iconActive, '#00AA00');
  assert.equal(theme.colors.tabActiveBorder, '#00AA00');
  assert.equal(theme.colors.headerBg, '#123456');
  assert.equal(theme.colors.sectionHeaderBg, '#123456');
});

test('theme JSON import accepts component tokens flat or under ui/components', () => {
  const T = loadThemes();
  const imported = T.parseThemeJson(JSON.stringify(CANDY_CANE));
  const candy = T.buildTheme(imported);
  assert.equal(candy.colors.primary, '#E53935');
  assert.equal(candy.colors.surfaceContainerLow, '#2E221E');
  assert.equal(candy.colors.headerBg, '#2E221E');

  const withUi = T.parseThemeJson(
    JSON.stringify({
      ...CANDY_CANE,
      colors: { ...CANDY_CANE.colors, headerBg: '#0B0B0B' },
      ui: { 'copy-bg': '#FF00AA' },
      components: { sectionHeaderBg: '#0F0F0F' },
    })
  );
  assert.equal(withUi.ui['copy-bg'], '#FF00AA');
  assert.equal(withUi.ui.sectionHeaderBg, '#0F0F0F');
  const built = T.buildTheme({
    ...withUi,
    colors: { ...(withUi.ui || {}), ...(withUi.colors || {}) },
  });
  assert.equal(built.colors.headerBg, '#0B0B0B');
  assert.equal(built.colors.copyBg, '#FF00AA');
  assert.equal(built.colors.sectionHeaderBg, '#0F0F0F');
  assert.equal(T.parseThemeJson('{"name":"Broken"}'), null);
});

test('serializeTheme exports the full resolved token set including component tokens', () => {
  const T = loadThemes();
  const draft = {
    name: 'Candy Cane',
    mode: 'dark',
    palette: CANDY_CANE.palette,
    roles: CANDY_CANE.roles,
    colors: { ...CANDY_CANE.colors, headerBg: '#0B0B0B', copyBg: '#FF00AA' },
  };
  const exported = JSON.parse(T.serializeTheme(draft));
  assert.equal(exported.name, 'Candy Cane');
  assert.ok(exported.colors);
  assert.equal(exported.colors.headerBg, '#0B0B0B');
  assert.equal(exported.colors.copyBg, '#FF00AA');
  for (const key of T.UI_TOKEN_KEYS) {
    assert.match(exported.colors[key], /^#[0-9A-F]{6}$/, `${key} missing from exported colors`);
  }
  const rebuilt = T.buildTheme(T.parseThemeJson(JSON.stringify(exported)));
  assert.equal(rebuilt.colors.headerBg, '#0B0B0B');
  assert.equal(rebuilt.colors.copyBg, '#FF00AA');
  assert.equal(rebuilt.colors.primary, '#E53935');
});

test('isUiTokenKey recognises camelCase and kebab-case component tokens only', () => {
  const T = loadThemes();
  assert.equal(T.isUiTokenKey('headerBg'), true);
  assert.equal(T.isUiTokenKey('header-bg'), true);
  assert.equal(T.isUiTokenKey('copyActiveText'), true);
  assert.equal(T.isUiTokenKey('copy-active-text'), true);
  assert.equal(T.isUiTokenKey('primary'), false);
  assert.equal(T.isUiTokenKey('notAToken'), false);
});

test('syntax token group derives editor colours from the Material palette', () => {
  const T = loadThemes();
  const group = T.UI_TOKEN_GROUPS.find((entry) => entry.id === 'syntax');
  assert.ok(group);
  assert.ok(group.tokens.length >= 12);
  const theme = T.THEMES[0];
  for (const token of group.tokens) {
    assert.match(theme.colors[token.key], /^#[0-9A-F]{6}$/, `${token.key} should derive a hex colour`);
  }
  assert.equal(theme.colors.syntaxKeyword, theme.colors.primary);
  assert.equal(theme.colors.syntaxString, theme.colors.secondary);
  assert.equal(theme.colors.syntaxNumber, theme.colors.tertiary);
  assert.equal(theme.colors.syntaxComment, theme.colors.onSurfaceVariant);
  assert.equal(theme.colors.syntaxFunction, theme.colors.success);
  assert.equal(theme.colors.syntaxConstant, theme.colors.warning);
  assert.equal(theme.colors.syntaxTag, theme.colors.error);
  assert.equal(theme.colors.syntaxDiffAdd, theme.colors.success);
  assert.equal(theme.colors.syntaxDiffRemove, theme.colors.error);

  const custom = T.buildTheme({
    ...CANDY_CANE,
    colors: {
      ...CANDY_CANE.colors,
      syntaxKeyword: '#FF00AA',
      'syntax-string': '#00FFAA',
    },
  });
  assert.equal(custom.colors.syntaxKeyword, '#FF00AA');
  assert.equal(custom.colors.syntaxString, '#00FFAA');
  assert.equal(T.isUiTokenKey('syntaxKeyword'), true);
  assert.equal(T.isUiTokenKey('syntax-diff-add'), true);
});

test('independent syntax themes ship VS Code-style presets and resolve auto', () => {
  const T = loadThemes();
  assert.ok(T.SYNTAX_THEMES.length >= 5);
  const ids = T.SYNTAX_THEMES.map((theme) => theme.id);
  for (const expected of [
    'editor-dark-plus',
    'editor-light-plus',
    'editor-monokai',
    'editor-one-dark',
    'editor-github-light',
    'editor-solarized-dark',
    'editor-dracula',
  ]) {
    assert.ok(ids.includes(expected), `missing ${expected}`);
  }
  for (const theme of T.SYNTAX_THEMES) {
    for (const key of T.SYNTAX_TOKEN_KEYS) {
      assert.match(theme.colors[key], /^#[0-9A-F]{6}$/, `${theme.id}.${key} should be hex`);
    }
  }
  const darkPlus = T.resolveSyntaxTheme('editor-dark-plus', []);
  assert.equal(darkPlus.colors.keyword, '#569CD6');
  assert.equal(darkPlus.colors.string, '#CE9178');
  assert.equal(darkPlus.colors.comment, '#6A9955');
  assert.equal(darkPlus.colors.editorBackground, '#1E1E1E');
  assert.equal(T.resolveSyntaxTheme('auto', []).id, 'editor-dark-plus');
  assert.equal(T.DEFAULT_SYNTAX_THEME_ID, 'editor-dark-plus');

  const custom = T.buildSyntaxTheme({
    id: 'mine',
    name: 'Mine',
    mode: 'dark',
    colors: { keyword: '#FF0000', 'md-heading': '#00FF00' },
  });
  assert.equal(custom.colors.keyword, '#FF0000');
  assert.equal(custom.colors.mdHeading, '#00FF00');
  assert.equal(custom.colors.string, '#CE9178');

  const parsed = T.parseSyntaxThemeJson(
    JSON.stringify({ name: 'Imported', mode: 'light', colors: { keyword: '#123456' } })
  );
  assert.ok(parsed);
  assert.equal(parsed.mode, 'light');
  assert.equal(parsed.colors.keyword, '#123456');
  assert.equal(T.parseSyntaxThemeJson('{"name":"Nope"}'), null);
  assert.equal(T.parseSyntaxThemeJson('not json'), null);

  const exported = JSON.parse(T.serializeSyntaxTheme({ name: 'X', mode: 'dark', colors: { keyword: '#ABCDEF' } }));
  assert.equal(exported.colors.keyword, '#ABCDEF');
  for (const key of T.SYNTAX_TOKEN_KEYS) assert.match(exported.colors[key], /^#[0-9A-F]{6}$/);
});
