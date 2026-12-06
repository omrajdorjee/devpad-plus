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
