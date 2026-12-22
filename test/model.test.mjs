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
  assert.equal(parsed.length, 8);
  assert.ok(parsed.flatMap((section) => section.rows).some((row) => row.type === 'credential'));
  const release = parsed.find((section) => section.kind === 'release');
  assert.ok(release);
  assert.equal(release.controls, 'release');
  assert.equal(release.rows.length, 3);
  assert.equal(release.rows[0].service, 'FE');
  assert.equal(release.rows[0].image, 'ghcr.io/acme/web:2.14.0');
  assert.equal(release.rows[1].server, 'i-0a1b2c3d4e5f67890');
  assert.equal(release.rows[2].notes, 'Rolled back after SMTP timeouts');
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

test('command labels, shell tags and multi-line commands round-trip', () => {
  const D = loadModel();
  const tab = sampleTab(D);
  const section = tab.sections.find((entry) => entry.kind === 'command');
  section.rows.push({
    id: 'cmd-multi',
    type: 'command',
    label: 'Deploy',
    lang: 'powershell',
    command: 'npm run build\nnpm run deploy',
  });

  const raw = D.sectionsToMarkdown(tab);
  assert.match(raw, /```powershell\nnpm run build\nnpm run deploy\n```/);

  const parsed = D.parseRawNote(tab.title, raw);
  const command = parsed.flatMap((entry) => entry.rows).find((row) => row.id === 'cmd-multi');
  assert.equal(command.command, 'npm run build\nnpm run deploy');
  assert.equal(command.lang, 'powershell');
  assert.equal(command.label, 'Deploy');
});

test('section colour survives raw Markdown round-trips', () => {
  const D = loadModel();
  const tab = sampleTab(D);
  tab.sections[0].color = 'success';
  tab.sections[1].color = 'danger';

  const parsed = D.parseRawNote(tab.title, D.sectionsToMarkdown(tab));
  assert.equal(parsed[0].color, 'success');
  assert.equal(parsed[1].color, 'danger');
});

test('workspace normalization keeps known section colours only', () => {
  const D = loadModel();
  const workspace = D.createDefaultWorkspace();
  workspace.tabs[0].sections[0].color = 'warning';
  workspace.tabs[0].sections[1].color = 'not-a-colour';
  const normalized = D.normalizeWorkspace(workspace);
  assert.equal(normalized.tabs[0].sections[0].color, 'warning');
  assert.equal(normalized.tabs[0].sections[1].color, 'neutral');
});

test('API request bodies survive raw Markdown round-trips', () => {
  const D = loadModel();
  const tab = sampleTab(D);
  const api = tab.sections.find((entry) => entry.kind === 'api');
  api.requests[0].body = '{"name":"Ada","active":true}';
  api.requests[0].bodyType = 'json';

  const raw = D.sectionsToMarkdown(tab);
  assert.match(raw, /```json\n\{"name":"Ada","active":true\}\n```/);

  const parsed = D.parseRawNote(tab.title, raw);
  const parsedApi = parsed.find((entry) => entry.kind === 'api');
  assert.equal(parsedApi.requests[0].body, '{"name":"Ada","active":true}');
  assert.equal(parsedApi.requests[0].bodyType, 'json');
  assert.equal(parsedApi.requests[0].headers.length, 2);
});

test('API requests without bodies keep the old Markdown shape', () => {
  const D = loadModel();
  const tab = sampleTab(D);
  const raw = D.sectionsToMarkdown(tab);
  const apiPart = raw.slice(raw.lastIndexOf('## API Request Tester'), raw.indexOf('## Prod releases'));
  assert.doesNotMatch(apiPart, /```/);
  const parsed = D.parseRawNote(tab.title, raw);
  const api = parsed.find((entry) => entry.kind === 'api');
  assert.equal(api.requests[0].body, '');
});

test('release records round-trip through fenced release blocks', () => {
  const D = loadModel();
  const tab = sampleTab(D);
  const release = tab.sections.find((entry) => entry.kind === 'release');
  release.rows.push({
    id: 'rel-worker',
    type: 'release',
    service: 'WORKER',
    build: 'docker',
    env: 'STAGING',
    version: 'v3.0.0-rc.1',
    image: 'ghcr.io/acme/worker:3.0.0-rc.1',
    date: '2026-12-16',
    status: 'staged',
    url: 'https://worker.example.com',
    server: '',
    region: 'ap-south-1',
    commit: 'deadbee',
    by: 'ci',
    notes: 'Queue drain\nVerify retries',
    tags: [{ text: 'rc', color: 'primary', icon: 'rocket_launch' }],
  });

  const raw = D.sectionsToMarkdown(tab);
  assert.match(raw, /```release\nservice: WORKER\n/);
  assert.match(raw, /notes: Queue drain\nVerify retries/);

  const parsed = D.parseRawNote(tab.title, raw);
  const parsedRelease = parsed.find((entry) => entry.kind === 'release');
  const worker = parsedRelease.rows.find((row) => row.id === 'rel-worker');
  assert.equal(worker.service, 'WORKER');
  assert.equal(worker.build, 'docker');
  assert.equal(worker.env, 'STAGING');
  assert.equal(worker.version, 'v3.0.0-rc.1');
  assert.equal(worker.image, 'ghcr.io/acme/worker:3.0.0-rc.1');
  assert.equal(worker.date, '2026-12-16');
  assert.equal(worker.status, 'staged');
  assert.equal(worker.region, 'ap-south-1');
  assert.equal(worker.notes, 'Queue drain\nVerify retries');
  assert.deepEqual(worker.tags, [{ text: 'rc', color: 'primary', icon: 'rocket_launch' }]);
  assert.equal(parsedRelease.controls, 'release');
  assert.equal(parsedRelease.icon, 'rocket_launch');
  assert.equal(parsedRelease.meta, '3 releases');
});

test('release edits in the visible block win over metadata', () => {
  const D = loadModel();
  const tab = sampleTab(D);
  const raw = D
    .sectionsToMarkdown(tab)
    .split('\n')
    .map((line) => {
      if (line === 'version: v2.14.0') return 'version: v2.15.0';
      if (line === 'status: active') return 'status: inactive';
      return line;
    })
    .join('\n');

  const parsed = D.parseRawNote(tab.title, raw);
  const parsedRelease = parsed.find((entry) => entry.kind === 'release');
  assert.equal(parsedRelease.rows[0].id, 'rel-fe');
  assert.equal(parsedRelease.rows[0].version, 'v2.15.0');
  assert.equal(parsedRelease.rows[0].status, 'inactive');
  assert.equal(parsedRelease.rows[0].service, 'FE');
});

test('release blocks in plain raw notes detect a release section', () => {
  const D = loadModel();
  const raw = [
    '## Prod releases',
    '```release',
    'service: BE',
    'build: ec2',
    'version: v1.0.0',
    'date: 2026-12-01',
    'status: active',
    'server: 10.0.0.5',
    '```',
  ].join('\n');
  const parsed = D.parseRawNote('Deploys', raw);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].kind, 'release');
  assert.equal(parsed[0].controls, 'release');
  assert.equal(parsed[0].rows.length, 1);
  const row = parsed[0].rows[0];
  assert.equal(row.type, 'release');
  assert.equal(row.service, 'BE');
  assert.equal(row.build, 'ec2');
  assert.equal(row.env, 'PROD');
  assert.equal(row.version, 'v1.0.0');
  assert.equal(row.status, 'active');
  assert.equal(row.server, '10.0.0.5');
  assert.equal(row.image, '');
});

test('release counts and section metadata normalize', () => {
  const D = loadModel();
  const workspace = D.createDefaultWorkspace();
  const tab = workspace.tabs[0];
  const counts = D.countTokens(tab.sections);
  assert.equal(counts.release, 3);
  assert.equal(counts.all, 24);
  assert.equal(D.metaForKind('release', 1), '1 release');
  assert.equal(D.metaForKind('release', 3), '3 releases');

  // Release sections keep their controls even when older workspaces omit them.
  const release = tab.sections.find((entry) => entry.kind === 'release');
  release.controls = null;
  const normalized = D.normalizeWorkspace(workspace);
  const normalizedRelease = normalized.tabs[0].sections.find((entry) => entry.kind === 'release');
  assert.equal(normalizedRelease.icon, 'rocket_launch');
  assert.equal(normalizedRelease.controls, 'release');
  assert.equal(normalizedRelease.rows[0].image, 'ghcr.io/acme/web:2.14.0');
});

test('inline metadata is split onto its own line before parsing', () => {
  const D = loadModel();
  const raw = [
    '<!-- devpad:section {"v":1,"id":"sec-inline","kind":"link","title":"Inline"} -->## Inline section',
    '<!-- devpad:row {"v":1,"id":"link-one","type":"link"} -->Docs: https://example.com/docs',
    '<!-- devpad:row {"v":1,"id":"link-two","type":"link","tags":[{"text":"x"}]} -->API: https://example.com/api',
  ].join('\n');

  const split = D.splitMetaLines(raw);
  assert.equal(split.split('\n').length, 6);
  assert.ok(split.split('\n').every((line) => !/-->/.test(line) || /^\s*<!--/.test(line)));

  const parsed = D.parseRawNote('Inline note', raw);
  const section = parsed[0];
  assert.equal(section.id, 'sec-inline');
  assert.equal(section.title, 'Inline section');
  assert.equal(section.rows.length, 2);
  assert.equal(section.rows[0].id, 'link-one');
  assert.equal(section.rows[0].label, 'Docs');
  assert.equal(section.rows[1].id, 'link-two');
  assert.equal(section.rows[1].url, 'https://example.com/api');
});

test('splitMetaLines leaves ordinary text untouched', () => {
  const D = loadModel();
  const plain = '## Title\nnpm run dev\n<!-- a normal comment -->';
  assert.equal(D.splitMetaLines(plain), plain);
});

test('raw/GUI mode selections survive workspace normalization', () => {
  const D = loadModel();
  const workspace = D.createDefaultWorkspace();
  workspace.tabs[0].view = 'raw';
  workspace.tabs[0].sections[0].view = 'raw';
  workspace.tabs[0].sections[1].view = 'bogus';
  workspace.settings.hideRawMeta = true;

  const normalized = D.normalizeWorkspace(workspace);
  assert.equal(normalized.tabs[0].view, 'raw');
  assert.equal(normalized.tabs[0].sections[0].view, 'raw');
  assert.equal(normalized.tabs[0].sections[1].view, 'gui');
  assert.equal(normalized.settings.hideRawMeta, true);
});

test('section view mode survives the smart Markdown round trip', () => {
  const D = loadModel();
  const tab = sampleTab(D);
  tab.sections[2].view = 'raw';
  const parsed = D.parseRawNote(tab.title, D.sectionsToMarkdown(tab));
  assert.equal(parsed[2].view, 'raw');
  assert.equal(parsed[0].view, 'gui');
});

test('GET and HEAD requests do not carry a body', () => {
  const D = loadModel();
  assert.equal(D.methodAllowsBody('GET'), false);
  assert.equal(D.methodAllowsBody('head'), false);
  assert.equal(D.methodAllowsBody('POST'), true);
  assert.equal(D.methodAllowsBody('PATCH'), true);
  assert.equal(D.methodAllowsBody('DELETE'), true);
});

test('cURL paste parses method, URL, headers and JSON body', () => {
  const D = loadModel();
  const parsed = D.parseCurlCommand(
    `curl -X POST 'https://api.example.com/users' \\
  -H 'Content-Type: application/json' \\
  -H 'Authorization: Bearer $TOKEN' \\
  --data-raw '{"name":"Ada","active":true}' \\`
  );
  assert.ok(parsed);
  assert.equal(parsed.method, 'POST');
  assert.equal(parsed.url, 'https://api.example.com/users');
  assert.deepEqual(parsed.headers, [
    { key: 'Content-Type', value: 'application/json' },
    { key: 'Authorization', value: 'Bearer $TOKEN' },
  ]);
  assert.equal(parsed.body, '{"name":"Ada","active":true}');
  assert.equal(parsed.bodyType, 'json');
});

test('cURL paste handles simple GET and implicit POST bodies', () => {
  const D = loadModel();
  const get = D.parseCurlCommand('curl https://api.example.com/health');
  assert.equal(get.method, 'GET');
  assert.equal(get.url, 'https://api.example.com/health');
  assert.equal(get.body, '');
  assert.equal(get.headers.length, 0);

  const post = D.parseCurlCommand(`curl https://api.example.com/login -d 'username=ada&password=pw'`);
  assert.equal(post.method, 'POST');
  assert.equal(post.body, 'username=ada&password=pw');
  assert.equal(post.bodyType, 'text');
});

test('cURL paste supports double quotes, $ ansi-C quoting and PowerShell quoting', () => {
  const D = loadModel();
  const doubleQuoted = D.parseCurlCommand(
    'curl -X PUT "https://api.example.com/items/1" -H "Content-Type: application/json" -d "{\\"qty\\":2}"'
  );
  assert.equal(doubleQuoted.method, 'PUT');
  assert.equal(doubleQuoted.body, '{"qty":2}');
  assert.equal(doubleQuoted.bodyType, 'json');

  const ansiQuoted = D.parseCurlCommand(
    `curl 'https://api.example.com/items' --data-raw $'{"name":"O\\'Reilly"}' -H $'Content-Type: application/json'`
  );
  assert.equal(ansiQuoted.method, 'POST');
  assert.equal(ansiQuoted.body, '{"name":"O\'Reilly"}');
  assert.equal(ansiQuoted.headers[0].key, 'Content-Type');

  const powershell = D.parseCurlCommand(
    `curl -X PATCH https://api.example.com/items/2 \`
  -H "Content-Type: application/json" \`
  -d "{\\"done\\":true}"`
  );
  assert.equal(powershell.method, 'PATCH');
  assert.equal(powershell.body, '{"done":true}');
});

test('cURL paste ignores non-curl text and handles basic auth', () => {
  const D = loadModel();
  assert.equal(D.parseCurlCommand('just some url https://example.com'), null);
  const parsed = D.parseCurlCommand('curl -u ada:secret https://api.example.com/private');
  assert.equal(parsed.method, 'GET');
  const auth = parsed.headers.find((header) => header.key === 'Authorization');
  assert.ok(auth);
  assert.ok(auth.value.startsWith('Basic '));
});

test('markdown preview renders headings, inline formatting, lists and quotes', () => {
  const D = loadModel();
  const md = [
    '<!-- devpad:section {"v":1,"id":"sec-1","kind":"note"} -->',
    '## Getting started',
    '<!-- devpad:row {"v":1,"id":"row-1","type":"note"} -->',
    'Run **npm** *install* and `npm run dev`.',
    'Docs: https://example.com/docs.',
    '',
    '- [ ] smoke tests',
    '- [x] done item',
    '  - nested item',
    '1. first',
    '2. second',
    '',
    '> quoted **note**',
  ].join('\n');
  const html = D.renderMarkdown(md);
  assert.ok(!html.includes('devpad:'));
  assert.match(html, /<h2>Getting started<\/h2>/);
  assert.match(html, /<strong>npm<\/strong>/);
  assert.match(html, /<em>install<\/em>/);
  assert.match(html, /<code>npm run dev<\/code>/);
  assert.match(html, /<a href="https:\/\/example\.com\/docs"[^>]*>https:\/\/example\.com\/docs<\/a>\./);
  assert.equal((html.match(/md-task-item/g) || []).length, 2);
  assert.match(html, /aria-label="Open task"/);
  assert.match(html, /checked aria-label="Completed task"/);
  assert.match(html, /<ul><li>nested item<\/li><\/ul>/);
  assert.match(html, /<ol><li>first<\/li><li>second<\/li><\/ol>/);
  assert.match(html, /<blockquote><p>quoted <strong>note<\/strong><\/p><\/blockquote>/);
});

test('markdown preview renders fenced code, tables and horizontal rules', () => {
  const D = loadModel();
  const md = [
    '```json',
    '{"name":"Ada"}',
    '```',
    '',
    '| Service | Version |',
    '| --- | ---: |',
    '| FE | v2.14.0 |',
    '',
    '---',
  ].join('\n');
  const html = D.renderMarkdown(md, { renderCode: (code, lang) => `[${lang}]${code}` });
  assert.match(html, /<span class="md-code-lang">json<\/span>/);
  assert.match(html, /data-action="copy" data-copy="\{&quot;name&quot;:&quot;Ada&quot;\}"/);
  assert.match(html, /<pre class="md-code"><code>\[json\]\{"name":"Ada"\}<\/code><\/pre>/);
  assert.match(html, /<table class="md-table">/);
  assert.match(html, /<th>Service<\/th>/);
  assert.match(html, /style="text-align:right"/);
  assert.match(html, /<td>FE<\/td>/);
  assert.match(html, /<hr \/>/);
});

test('markdown preview escapes HTML, blocks unsafe links and keeps code literal', () => {
  const D = loadModel();
  const md = [
    '<script>alert("x")</script> [bad](javascript:alert(1)) [ok](https://ok.example.com/a_(b))',
    'Email: demo@example.com',
    '',
    '```',
    '<!-- devpad:section not-a-real-comment -->',
    'plain',
    '```',
  ].join('\n');
  const html = D.renderMarkdown(md);
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('javascript:'));
  assert.match(html, /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt;/);
  assert.match(html, /<a href="https:\/\/ok\.example\.com\/a_\(b\)"/);
  assert.match(html, /<a href="mailto:demo@example\.com"/);
  assert.match(html, /&lt;!-- devpad:section not-a-real-comment --&gt;/);
  assert.ok(!html.includes('not-a-real-comment -->plain'));
});

test('markdown preview removes metadata comments outside code and handles empty input', () => {
  const D = loadModel();
  const tab = sampleTab(D);
  const html = D.renderMarkdown(D.sectionsToMarkdown(tab));
  assert.ok(!html.includes('devpad:'));
  assert.match(html, /<h2>Getting started<\/h2>/);
  assert.match(html, /<h2>Prod releases<\/h2>/);
  assert.match(html, /md-code-block/);
  assert.equal(D.renderMarkdown(''), '');
});
