import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);

function loadModel() {
  global.window = {};
  const modelPath = require.resolve('../src/renderer/model.js');
  delete require.cache[modelPath];
  require(modelPath);
  return global.window.DevPad;
}

function sampleTab(D) {
  const workspace = D.createDefaultWorkspace();
  return workspace.tabs.find((tab) => tab.id === 'example');
}

test('smart Markdown round-trips GUI-only metadata', () => {
  const D = loadModel();
  const tab = sampleTab(D);
  const section = tab.sections[0];
  section.icon = 'shield';
  section.headingSize = 'md';
  section.meta = 'Custom meta';
  section.badge = { text: 'CUSTOM', tone: 'status' };
  section.tags = [{ text: 'quickstart', color: 'success', icon: 'bolt' }];
  section.rows[0].tags = [{ text: 'run', color: 'primary', icon: 'play_arrow' }];
  section.rows[1].done = true;

  const credential = tab.sections.flatMap((entry) => entry.rows).find((row) => row.type === 'credential');
  credential.tags = [{ text: 'prod', color: 'danger', icon: 'key' }];
  credential.badges = [...credential.badges, { text: 'MFA', tone: 'warning' }];

  const snippet = tab.sections.flatMap((entry) => entry.rows).find((row) => row.type === 'snippet');
  snippet.tags = [{ text: 'curl', color: 'tertiary', icon: 'bolt' }];

  const api = tab.sections.find((entry) => entry.kind === 'api');
  api.requests.push({
    id: 'api-create',
    name: 'Create user',
    method: 'POST',
    url: 'https://api.example.com/users',
    headers: [{ key: 'Content-Type', value: 'application/json' }],
  });
  api.activeRequestId = 'api-create';

  const raw = D.sectionsToMarkdown(tab);
  assert.match(raw, /^<!-- devpad:section \{/);

  const parsed = D.parseRawNote(tab.title, raw);
  const parsedSection = parsed[0];
  const parsedCredential = parsed.flatMap((entry) => entry.rows).find((row) => row.type === 'credential');
  const parsedSnippet = parsed.flatMap((entry) => entry.rows).find((row) => row.type === 'snippet');
  const parsedApi = parsed.find((entry) => entry.kind === 'api');

  assert.equal(parsedSection.id, section.id);
  assert.equal(parsedSection.kind, section.kind);
  assert.equal(parsedSection.icon, section.icon);
  assert.equal(parsedSection.headingSize, section.headingSize);
  assert.equal(parsedSection.meta, section.meta);
  assert.deepEqual(parsedSection.tags, section.tags);
  assert.deepEqual(parsedSection.rows[0].tags, section.rows[0].tags);
  assert.equal(parsedSection.rows[1].done, true);
  assert.equal(parsedCredential.id, credential.id);
  assert.deepEqual(parsedCredential.tags, credential.tags);
  assert.ok(parsedCredential.badges.some((badge) => badge.text === 'MFA'));
  assert.equal(parsedSnippet.id, snippet.id);
  assert.equal(parsedSnippet.title, snippet.title);
  assert.equal(parsedSnippet.code, snippet.code);
  assert.deepEqual(parsedSnippet.tags, snippet.tags);
  assert.equal(parsedApi.requests.length, api.requests.length);
  assert.equal(parsedApi.requests[1].name, 'Create user');
  assert.equal(parsedApi.requests[1].method, 'POST');
  assert.equal(parsedApi.activeRequestId, 'api-create');
});

test('visible raw edits win over metadata', () => {
  const D = loadModel();
  const tab = sampleTab(D);
  const raw = D.sectionsToMarkdown(tab)
    .split('\n')
    .map((line) => {
      if (line === 'npm run dev') return 'npm run start';
      if (line === '## Getting started') return '## Start here';
      if (line === 'GET https://api.example.com/health') return 'POST https://api.example.com/v2/health';
      return line;
    })
    .join('\n');

  const parsed = D.parseRawNote(tab.title, raw);
  const command = parsed[0].rows.find((row) => row.id === tab.sections[0].rows[0].id);
  const api = parsed.find((entry) => entry.kind === 'api');

  assert.equal(parsed[0].title, 'Start here');
  assert.equal(command.command, 'npm run start');
  assert.equal(api.requests[0].method, 'POST');
  assert.equal(api.requests[0].url, 'https://api.example.com/v2/health');
  assert.equal(api.requests[0].name, 'Health check');
});

test('legacy raw notes without metadata still parse', () => {
  const D = loadModel();
  const tab = sampleTab(D);
  const parsed = D.parseRawNote(tab.title, tab.rawText);
  assert.equal(parsed.length, 7);
  assert.ok(parsed.flatMap((section) => section.rows).some((row) => row.type === 'credential'));
});

test('deterministic formatter groups simple notes into typed sections', () => {
  const D = loadModel();
  const source = [
    'Project notes:',
    'Docs: https://example.com/docs',
    'admin@example.com',
    'Password - letmein',
    'API_BASE_URL=https://api.example.com',
    'npm run dev',
    'GET https://api.example.com/health',
    '- Authorization: Bearer $TOKEN',
    'After API: https://example.com/after',
    '- [ ] Ship it',
    'Example snippet:',
    '```js',
    'console.log("hello");',
    '```',
  ].join('\n');

  const formatted = D.formatPlainNote('Imported note', source);
  const parsed = D.parseRawNote('Imported note', formatted.text);
  const kinds = parsed.map((section) => section.kind);
  const rows = parsed.flatMap((section) => section.rows);

  assert.ok(parsed.length >= 5);
  assert.ok(kinds.includes('link'));
  assert.ok(kinds.includes('credential'));
  assert.ok(kinds.includes('env'));
  assert.ok(kinds.includes('command'));
  assert.ok(kinds.includes('api'));
  assert.ok(kinds.includes('snippet'));
  assert.ok(rows.some((row) => row.type === 'check' && row.text === 'Ship it'));
  assert.ok(rows.some((row) => row.type === 'link' && row.label === 'After API'));
  const apiSection = parsed.find((section) => section.kind === 'api');
  assert.equal(apiSection.requests[0].method, 'GET');
  assert.equal(apiSection.requests[0].headers.length, 1);
  assert.ok(formatted.text.includes('<!-- devpad:section {'));
});

test('Ollama prompt includes output contract and source', () => {
  const D = loadModel();
  const prompt = D.buildOllamaPrompt('My note', 'https://example.com');
  assert.match(prompt, /Return ONLY Markdown/);
  assert.match(prompt, /API requests/);
  assert.match(prompt, /My note/);
  assert.match(prompt, /https:\/\/example\.com/);
});

test('Ollama settings normalize and default safely', () => {
  const D = loadModel();
  const workspace = D.createDefaultWorkspace();
  workspace.settings.ollamaEnabled = true;
  workspace.settings.ollamaUrl = 'http://localhost:1234';
  workspace.settings.ollamaModel = 'qwen';
  const normalized = D.normalizeWorkspace(workspace);
  assert.equal(normalized.settings.ollamaEnabled, true);
  assert.equal(normalized.settings.ollamaUrl, 'http://localhost:1234');
  assert.equal(normalized.settings.ollamaModel, 'qwen');
});

test('formatter enriches AI-produced headings with section metadata', () => {
  const D = loadModel();
  const formatted = D.formatPlainNote(
    'Imported',
    '## Links\nDocs: https://example.com\n\n## API requests\nGET https://api.example.com/health\n- X-Test: yes'
  );
  const parsed = D.parseRawNote('Imported', formatted.text);
  const links = parsed.find((section) => section.kind === 'link');
  const api = parsed.find((section) => section.kind === 'api');
  assert.ok(links.tags.some((tag) => tag.text === 'links'));
  assert.ok(api.tags.some((tag) => tag.text === 'api'));
  assert.equal(api.requests[0].headers[0].key, 'X-Test');
});
