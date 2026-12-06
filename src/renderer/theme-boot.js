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
})();
