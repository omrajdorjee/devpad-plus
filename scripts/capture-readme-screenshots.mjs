// Captures README screenshots from the packaged renderer.
// Run after `npm run build:css`:  node scripts/capture-readme-screenshots.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docsDir = path.join(root, 'docs');
const rendererUrl = `file://${path.join(root, 'src/renderer/index.html').replace(/\\/g, '/')}`;

const envSample = [
  '# Example environment variables',
  'API_BASE_URL=https://api.example.com',
  'DATABASE_URL=postgres://demo:changeme@localhost:5432/example',
  'API_TOKEN=sk_test_example_token_123',
  'FEATURE_FLAG_DARK_MODE=true',
  '# Disabled mail relay (commented, kept for reference)',
  '# SMTP_HOST=smtp.example.com',
  '# SMTP_PORT=587',
  'export REDIS_URL=redis://localhost:6379/0',
  'LOG_LEVEL=debug',
  '',
].join('\n');

const rawSample = [
  '## Deploy notes',
  '- [x] Ship **fast** APIs',
  '- [ ] Review *docs* and `curl`',
  '> Tip: [docs](https://example.com)',
  '',
  '```typescript',
  'const total: number = 42; // answer',
  'function greet(name: string) {',
  '  return `hi ${name}`;',
  '}',
  '```',
  '',
  '| Service | Version |',
  '| --- | --- |',
  '',
].join('\n');

async function main() {
  const exeCandidates = [
    process.env.PLAYWRIGHT_CHROMIUM_PATH,
    path.join(process.env.LOCALAPPDATA || '', 'ms-playwright', 'chromium-1248', 'chrome-win64', 'chrome.exe'),
  ].filter(Boolean);
  const executablePath = exeCandidates.find((candidate) => fs.existsSync(candidate));
  const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
  await page.goto(rendererUrl);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(900);

  // 1) Smart workspace (default seed, Slate Mint + Dark+ editor)
  await page.screenshot({ path: path.join(docsDir, 'screenshot.png') });

  // 2) Raw notepad with syntax highlighting (Markdown forced)
  const rawBtn = page.locator('button', { hasText: 'Raw notepad' }).first();
  if ((await rawBtn.count()) > 0) {
    await rawBtn.click();
    await page.waitForTimeout(500);
    const langSelect = page.locator('[data-raw-language]').first();
    if ((await langSelect.count()) > 0) {
      await page.evaluate(async () => {
        const ta = document.querySelector('#raw-editor-textarea');
        if (!ta) return;
        ta.focus();
        ta.select();
        document.execCommand('insertText', false, '__RAW_SAMPLE__');
        ta.dispatchEvent(new Event('input', { bubbles: true }));
      }).catch(() => {});
      // Replace via value + input event (execCommand string is fragile in headless).
      await page.evaluate((code) => {
        const ta = document.querySelector('#raw-editor-textarea');
        if (!ta) return;
        ta.focus();
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
        setter.call(ta, code);
        ta.dispatchEvent(new Event('input', { bubbles: true }));
      }, rawSample);
      await langSelect.selectOption('markdown');
      await page.waitForTimeout(400);
    }
    await page.screenshot({ path: path.join(docsDir, 'raw-editor.png') });
  }

  // 3) Settings → Appearance (app themes + syntax themes)
  await page.evaluate(() => {
    const btn = document.querySelector('[data-action="open-settings"]');
    if (btn) btn.click();
  });
  await page.waitForTimeout(700);
  await page.evaluate(() => document.querySelector('#copy-toast')?.classList.add('hidden'));
  await page.screenshot({ path: path.join(docsDir, 'settings.png') });

  const syntaxSection = page.locator('#settings-syntax-appearance');
  if ((await syntaxSection.count()) > 0) {
    await syntaxSection.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await syntaxSection.screenshot({ path: path.join(docsDir, 'syntax-themes.png') });
  }

  // 4) Project .env manager with a loaded sample file
  await page.evaluate(async () => {
    const btn =
      document.querySelector('[data-action="open-env-file"]') ||
      [...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || b.textContent || '').includes('Environment file'));
    if (btn) btn.click();
  });
  await page.waitForTimeout(600);
  await page.evaluate(async (envText) => {
    const input = document.querySelector('#env-file-input');
    if (!input) return;
    const file = new File([envText], 'example.env', { type: 'text/plain' });
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, envSample);
  await page.waitForTimeout(900);
  await page.evaluate(() => document.querySelector('#copy-toast')?.classList.add('hidden'));
  await page.screenshot({ path: path.join(docsDir, 'env-manager.png') });

  await browser.close();
  console.log('wrote docs/screenshot.png, docs/raw-editor.png, docs/settings.png, docs/syntax-themes.png, docs/env-manager.png');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
