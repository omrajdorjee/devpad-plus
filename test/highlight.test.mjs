import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);

function loadHighlight() {
  global.window = {};
  const highlightPath = require.resolve('../src/renderer/highlighter.js');
  delete require.cache[highlightPath];
  require(highlightPath);
  return global.window.DevPad.highlight;
}

function decodeHtml(html) {
  return html
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

function strippedText(html) {
  return decodeHtml(html.replace(/<[^>]+>/g, ''));
}

test('highlighter tokenizes TypeScript with VS Code-style scopes', () => {
  const H = loadHighlight();
  const code = 'const answer: number = 42; // greeting\nfunction greet(name: string) { return `hi ${name}`; }';
  const html = H.highlightCode(code, 'typescript');
  assert.equal(strippedText(html), code);
  assert.match(html, /tok-keyword">const</);
  assert.match(html, /tok-number">42</);
  assert.match(html, /tok-comment">\/\/ greeting</);
  assert.match(html, /tok-string">`hi \$\{name\}`</);
});

test('highlighter distinguishes JSON keys from values', () => {
  const H = loadHighlight();
  const code = '{"name": "Ada", "count": 3, "ok": true}';
  const html = H.highlightCode(code, 'json');
  assert.equal(strippedText(html), code);
  assert.match(html, /tok-property">&quot;name&quot;/);
  assert.match(html, /tok-string">&quot;Ada&quot;/);
  assert.match(html, /tok-constant">true</);
});

test('highlighter covers Python, SQL, shell, YAML and HTML basics', () => {
  const H = loadHighlight();

  const python = 'def greet(name):\n    return f"hi {name}" # comment';
  const pythonHtml = H.highlightCode(python, 'python');
  assert.equal(strippedText(pythonHtml), python);
  assert.match(pythonHtml, /tok-keyword">def</);
  assert.match(pythonHtml, /tok-string">&quot;hi \{name\}&quot;/);
  assert.match(pythonHtml, /tok-comment"># comment</);

  const sql = "SELECT id, name FROM users WHERE status = 'active' -- tail";
  const sqlHtml = H.highlightCode(sql, 'sql');
  assert.equal(strippedText(sqlHtml), sql);
  assert.match(sqlHtml, /tok-keyword">SELECT</);
  assert.match(sqlHtml, /tok-string">&#39;active&#39;/);
  assert.match(sqlHtml, /tok-comment">-- tail</);

  const shell = 'curl -X GET https://api.example.com/health -H "Authorization: Bearer $TOKEN" # check\necho $USER_HOME';
  const shellHtml = H.highlightCode(shell, 'shell');
  assert.equal(strippedText(shellHtml), shell);
  assert.match(shellHtml, /tok-builtin">curl</);
  assert.match(shellHtml, /tok-variable">\$USER_HOME</);
  assert.match(shellHtml, /tok-comment"># check</);

  const yaml = 'name: ada # person\nports:\n  - 8080\n  - 9090';
  const yamlHtml = H.highlightCode(yaml, 'yaml');
  assert.equal(strippedText(yamlHtml), yaml);
  assert.match(yamlHtml, /tok-property">name</);
  assert.match(yamlHtml, /tok-number">8080</);

  const html = '<div class="card">\n  <span>Hello</span> <!-- note -->\n</div>';
  const htmlOut = H.highlightCode(html, 'html');
  assert.equal(strippedText(htmlOut), html);
  assert.match(htmlOut, /tok-tag">/);
  assert.match(htmlOut, /tok-comment">&lt;!-- note --&gt;/);
});

test('markdown highlighting delegates fenced code to its language', () => {
  const H = loadHighlight();
  const code = '# Title\n\n- [ ] Ship **fast**\n\n```typescript\nconst ratio = 1.5;\n```';
  const html = H.highlightCode(code, 'markdown');
  assert.equal(strippedText(html), code);
  assert.match(html, /tok-md-heading-marker">#<\/span> Title/);
  assert.match(html, /tok-md-task-open"> <\/span>/);
  assert.match(html, /tok-keyword">const</);
  assert.match(html, /tok-meta">typescript/);
  assert.equal(H.normalizeLang('ts'), 'typescript');
  assert.equal(H.normalizeLang('PYTHON3'), 'python');
  assert.equal(H.normalizeLang('postgresql'), 'sql');
});

test('language detection handles common snippets', () => {
  const H = loadHighlight();
  assert.equal(H.detectLanguage('# Title\n\n- item'), 'markdown');
  assert.equal(H.detectLanguage('{"a": 1}'), 'json');
  assert.equal(H.detectLanguage('def f():\n    pass'), 'python');
  assert.equal(H.detectLanguage('SELECT 1 FROM t'), 'sql');
  assert.equal(H.detectLanguage('docker compose up -d'), 'shell');
  assert.equal(H.detectLanguage('const x: number = 1;'), 'typescript');
  assert.equal(H.languageLabel('typescript'), 'TypeScript');
  assert.ok(H.supportedLanguages().some((entry) => entry.id === 'json' && entry.label === 'JSON'));
});

test('highlighter escapes raw HTML in code samples', () => {
  const H = loadHighlight();
  const code = '<script>alert("x")</script>';
  const html = H.highlightCode(code, 'text');
  assert.ok(!html.includes('<script>'));
  assert.equal(strippedText(html), code);
});
