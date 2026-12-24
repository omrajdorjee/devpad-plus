/* Applies the last selected theme before the app boots to avoid a theme flash. */
(function () {
  'use strict';
  const themes = window.DevPad?.themes;
  if (!themes) return;
  let cache = null;
  try {
    cache = JSON.parse(localStorage.getItem('devpad.theme-cache') || 'null');
  } catch {
    cache = null;
  }
  const theme = themes.resolveTheme(cache?.themeId, cache?.customThemes);
  themes.applyTheme(theme);

  const syntaxThemeId = cache?.syntaxThemeId;
  if (syntaxThemeId && syntaxThemeId !== 'auto' && themes.resolveSyntaxTheme && themes.applySyntaxTheme) {
    const syntaxTheme = themes.resolveSyntaxTheme(syntaxThemeId, cache?.customSyntaxThemes || []);
    themes.applySyntaxTheme(syntaxTheme, cache?.customSyntaxThemes || []);
  } else if (themes.resolveSyntaxTheme && themes.applySyntaxTheme) {
    const fallbackId = theme?.mode === 'light' ? 'editor-light-plus' : 'editor-dark-plus';
    const syntaxTheme = themes.resolveSyntaxTheme(fallbackId, cache?.customSyntaxThemes || []);
    themes.applySyntaxTheme(syntaxTheme, cache?.customSyntaxThemes || []);
  }
})();
