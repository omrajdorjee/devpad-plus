/* Dependency-free syntax highlighting for the raw editor and code blocks.
   Tokenizes JavaScript/TypeScript, Python, JSON, SQL, shell, YAML, HTML/XML,
   CSS, Java, C/C++, C#, Go, Rust, PHP, INI/env, diff and Markdown, and paints
   tokens with themeable syntax-token classes (see themes.js + input.css).
   Escaping is owned here: emit() escapes every plain-text run and every token
   payload before wrapping it in a <span>. */
(function () {
  'use strict';

  const DevPad = (window.DevPad = window.DevPad || {});

  function escHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => {
      switch (ch) {
        case '&':
          return '&amp;';
        case '<':
          return '&lt;';
        case '>':
          return '&gt;';
        case '"':
          return '&quot;';
        default:
          return '&#39;';
      }
    });
  }

  function normalizeLang(value) {
    const raw = String(value || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_+.-]/g, '');
    if (!raw) return 'text';
    const aliases = {
      js: 'javascript',
      mjs: 'javascript',
      cjs: 'javascript',
      jsx: 'javascript',
      ts: 'typescript',
      tsx: 'typescript',
      py: 'python',
      python3: 'python',
      rb: 'ruby',
      sh: 'shell',
      bash: 'shell',
      zsh: 'shell',
      fish: 'shell',
      pwsh: 'powershell',
      ps1: 'powershell',
      yml: 'yaml',
      toml: 'ini',
      dotenv: 'ini',
      env: 'ini',
      conf: 'ini',
      cfg: 'ini',
      properties: 'ini',
      htm: 'html',
      xhtml: 'html',
      xml: 'html',
      svg: 'html',
      vue: 'html',
      svelte: 'html',
      scss: 'css',
      less: 'css',
      h: 'cpp',
      cxx: 'cpp',
      cc: 'cpp',
      hpp: 'cpp',
      golang: 'go',
      rs: 'rust',
      cs: 'csharp',
      'c++': 'cpp',
      cpp: 'cpp',
      c: 'c',
      sh2: 'shell',
      ksh: 'shell',
      bat: 'shell',
      cmd: 'shell',
      'text/plain': 'text',
      plaintext: 'text',
      txt: 'text',
      plain: 'text',
      md: 'markdown',
      markdown: 'markdown',
      postgres: 'sql',
      postgresql: 'sql',
      mysql: 'sql',
      sqlite: 'sql',
      jsonc: 'json',
      json5: 'json',
    };
    if (aliases[raw]) return aliases[raw];
    return raw;
  }

  const LANGUAGE_DEFINITIONS = {
    javascript: {
      label: 'JavaScript',
      keywords:
        'break case catch class const continue debugger default delete do else export extends false finally for function if import in instanceof let new null return super switch this throw true try typeof var void while with yield async await static get set of from as',
      types:
        'Array Boolean Date Error Map Number Object Promise RegExp Set String Symbol BigInt JSON Math Reflect console window document process module require',
      constants: 'true false null undefined NaN Infinity',
      builtins:
        'Array Boolean Date Error Map Number Object Promise RegExp Set String Symbol BigInt JSON Math Reflect console window document process module require parseInt parseFloat isNaN isFinite encodeURIComponent decodeURIComponent setTimeout setInterval clearTimeout fetch alert',
      lineComment: '//',
      blockComment: ['/*', '*/'],
      strings: ['"', "'", '`'],
      numbers: true,
      operators: true,
      regex: true,
    },
    typescript: {
      label: 'TypeScript',
      keywords:
        'break case catch class const continue debugger default delete do else enum export extends false finally for function if implements import in instanceof interface let new null return super switch this throw true try type typeof var void while with yield async await static get set abstract as declare readonly public private protected override satisfies infer is keyof namespace module never unknown any string number boolean object symbol undefined',
      types:
        'Array Boolean Date Error Map Number Object Promise RegExp Set String Symbol BigInt JSON Math Reflect Record Partial Required Pick Omit Exclude Extract PromiseLike Iterable Iterator',
      constants: 'true false null undefined NaN Infinity',
      builtins:
        'console window document process module require parseInt parseFloat isNaN encodeURIComponent decodeURIComponent setTimeout setInterval fetch alert',
      lineComment: '//',
      blockComment: ['/*', '*/'],
      strings: ['"', "'", '`'],
      numbers: true,
      operators: true,
      regex: true,
    },
    python: {
      label: 'Python',
      keywords:
        'def return import from as if elif else for in while with class True False None lambda try except finally raise pass break continue global nonlocal assert del yield async await is not and or',
      types: 'int float str bool list dict set tuple bytes object type Exception ValueError TypeError KeyError',
      constants: 'True False None',
      builtins:
        'print len range repr str int float bool list dict set tuple abs min max sum enumerate zip map filter open isinstance type id object super self cls',
      lineComment: '#',
      strings: ['"""', "'''", '"', "'"],
      numbers: true,
      operators: true,
    },
    ruby: {
      label: 'Ruby',
      keywords:
        'def end class module if elsif else unless case when while until for in do begin rescue ensure raise return yield break next redo retry self nil true false and or not then',
      types: 'String Array Hash Integer Float Boolean Object Class Module',
      constants: 'nil true false',
      builtins: 'puts print p require attr_accessor attr_reader attr_writer lambda proc',
      lineComment: '#',
      strings: ['"', "'"],
      numbers: true,
      operators: true,
    },
    java: {
      label: 'Java',
      keywords:
        'abstract assert break case catch class const continue default do else enum extends final finally for goto if implements import instanceof interface native new package private protected public return static super switch synchronized this throw throws transient try void volatile while true false null var record sealed permits',
      types:
        'String System Object Integer Long Double Float Boolean Byte Short Character Void StringBuilder StringBuffer List Map Set Collection Optional',
      constants: 'true false null',
      builtins: 'System.out println print',
      lineComment: '//',
      blockComment: ['/*', '*/'],
      strings: ['"', "'"],
      numbers: true,
      operators: true,
    },
    c: {
      label: 'C',
      keywords:
        'auto break case char const continue default do double else enum extern float for goto if inline int long register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while _Bool _Complex _Imaginary bool true false NULL',
      types: 'size_t ssize_t uint8_t uint16_t uint32_t uint64_t int8_t int16_t int32_t int64_t FILE printf scanf',
      constants: 'true false NULL',
      builtins: 'printf scanf fprintf sprintf malloc free calloc realloc memcpy memset strlen strcpy',
      lineComment: '//',
      blockComment: ['/*', '*/'],
      strings: ['"', "'"],
      numbers: true,
      operators: true,
      preprocessor: true,
    },
    cpp: {
      label: 'C++',
      keywords:
        'alignas alignof and and_eq asm auto bitand bitor bool break case catch char char8_t char16_t char32_t class compl concept const consteval constexpr constinit const_cast continue co_await co_return co_yield default delete do double dynamic_cast else enum explicit export extern false float for friend goto if inline int long mutable namespace new noexcept not not_eq nullptr operator or or_eq private protected public reflexpr register reinterpret_cast requires return short signed sizeof static static_assert static_cast struct switch template this thread_local throw true try typedef typeid typename union unsigned using virtual void volatile wchar_t while xor xor_eq',
      types:
        'std string vector map unordered_map set unordered_set shared_ptr unique_ptr weak_ptr optional variant tuple pair size_t int8_t uint32_t FILE cout cin cerr endl',
      constants: 'true false nullptr NULL',
      builtins: 'printf scanf malloc free std cout cin',
      lineComment: '//',
      blockComment: ['/*', '*/'],
      strings: ['"', "'"],
      numbers: true,
      operators: true,
      preprocessor: true,
    },
    csharp: {
      label: 'C#',
      keywords:
        'abstract as base bool break byte case catch char checked class const continue decimal default delegate do double else enum event explicit extern false finally fixed float for foreach goto if implicit in int interface internal is lock long namespace new null object operator out override params private protected public readonly ref return sbyte sealed short sizeof stackalloc static string struct switch this throw true try typeof uint ulong unchecked unsafe ushort using var virtual void volatile while async await partial get set value',
      types:
        'String Int32 Int64 Double Single Boolean Decimal Object Array List Dictionary Task Console Math Convert',
      constants: 'true false null',
      builtins: 'Console WriteLine Write Parse ToString',
      lineComment: '//',
      blockComment: ['/*', '*/'],
      strings: ['"', "'"],
      numbers: true,
      operators: true,
    },
    go: {
      label: 'Go',
      keywords:
        'break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var',
      types: 'bool byte complex64 complex128 error float32 float64 int int8 int16 int32 int64 rune string uint uint8 uint16 uint32 uint64 uintptr',
      constants: 'true false nil iota',
      builtins: 'append cap close complex copy delete imag len make new panic print println real recover',
      lineComment: '//',
      blockComment: ['/*', '*/'],
      strings: ['"', '`', "'"],
      numbers: true,
      operators: true,
    },
    rust: {
      label: 'Rust',
      keywords:
        'as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while',
      types: 'bool char i8 i16 i32 i64 i128 isize u8 u16 u32 u64 u128 usize f32 f64 str String Vec Option Result Some None Ok Err',
      constants: 'true false',
      builtins: 'println print vec format assert assert_eq panic todo unimplemented dbg',
      lineComment: '//',
      blockComment: ['/*', '*/'],
      strings: ['"', "'"],
      numbers: true,
      operators: true,
    },
    php: {
      label: 'PHP',
      keywords:
        'abstract and array as break callable case catch class clone const continue declare default do echo else elseif empty enddeclare endfor endforeach endif endswitch endwhile eval exit extends final finally fn for foreach function global goto if implements include include_once instanceof insteadof interface isset list match namespace new or print private protected public require require_once return static switch throw trait try unset use var while xor yield true false null',
      types: 'string int float bool array object iterable mixed void null',
      constants: 'true false null',
      builtins: 'echo print_r var_dump isset empty count strlen explode implode json_encode json_decode',
      lineComment: '//',
      blockComment: ['/*', '*/'],
      strings: ['"', "'"],
      numbers: true,
      operators: true,
      variables: true,
    },
    sql: {
      label: 'SQL',
      keywords:
        'SELECT FROM WHERE AND OR NOT NULL IN AS ON JOIN LEFT RIGHT INNER OUTER FULL CROSS GROUP BY ORDER LIMIT OFFSET INSERT INTO VALUES UPDATE SET DELETE CREATE TABLE ALTER DROP ADD COLUMN PRIMARY KEY FOREIGN REFERENCES UNIQUE CHECK DEFAULT INDEX VIEW DISTINCT COUNT SUM AVG MIN MAX CASE WHEN THEN ELSE END IS LIKE EXISTS BETWEEN HAVING UNION ALL EXCEPT INTERSECT ASC DESC TOP PERCENT WITH RECURSIVE WINDOW OVER PARTITION ROWS RANGE UNBOUNDED PRECEDING FOLLOWING CURRENT ROW BEGIN COMMIT ROLLBACK TRANSACTION TRUNCATE GRANT REVOKE',
      types: 'INT INTEGER BIGINT SMALLINT TINYINT DECIMAL NUMERIC FLOAT REAL DOUBLE VARCHAR NVARCHAR CHAR NCHAR TEXT DATE TIME DATETIME TIMESTAMP BOOLEAN BOOL BLOB JSON JSONB UUID SERIAL',
      constants: 'TRUE FALSE NULL',
      lineComment: '--',
      blockComment: ['/*', '*/'],
      strings: ["'", '"'],
      numbers: true,
      operators: true,
      caseInsensitive: true,
    },
    shell: {
      label: 'Shell',
      keywords:
        'if then else elif fi for while until do done case esac function in select time coproc',
      types: 'export local readonly declare typeset set unset echo printf cd pwd ls cat grep sed awk curl wget ssh scp rsync docker kubectl npm node python3 git make systemctl journalctl',
      constants: 'true false',
      builtins: 'echo printf cd pwd ls cat grep sed awk curl wget ssh scp rsync docker kubectl npm node python3 git make systemctl journalctl source exec eval test',
      lineComment: '#',
      strings: ['"', "'"],
      numbers: true,
      operators: true,
      shellVariables: true,
    },
    powershell: {
      label: 'PowerShell',
      keywords:
        'function param begin process end if elseif else switch foreach for while do until try catch finally throw return break continue in data dynamicparam',
      types: 'string int double bool switch array hashtable',
      constants: '$true $false $null $args $input $_ $PSItem',
      builtins:
        'Write-Host Write-Output Get-ChildItem Get-Content Set-Content Get-Item Set-Location Invoke-Expression Start-Process Get-Command Select-Object Where-Object ForEach-Object',
      lineComment: '#',
      strings: ['"', "'"],
      numbers: true,
      operators: true,
      variables: true,
    },
    json: {
      label: 'JSON',
      keywords: '',
      types: '',
      constants: 'true false null',
      strings: ['"'],
      numbers: true,
      operators: false,
      jsonKeys: true,
    },
    yaml: {
      label: 'YAML',
      keywords: 'true false null yes no on off',
      types: '',
      constants: 'true false null yes no on off ~',
      lineComment: '#',
      strings: ['"', "'"],
      numbers: true,
      operators: false,
      yamlKeys: true,
    },
    ini: {
      label: 'INI / env',
      keywords: '',
      types: '',
      constants: 'true false',
      lineComment: '#',
      strings: ['"', "'"],
      numbers: true,
      operators: false,
      iniKeys: true,
    },
    css: {
      label: 'CSS',
      keywords:
        'import media supports keyframes font-face page charset namespace layer container scope',
      types: '',
      constants: '',
      blockComment: ['/*', '*/'],
      strings: ['"', "'"],
      numbers: true,
      operators: false,
      css: true,
    },
    html: {
      label: 'HTML',
      keywords: '',
      types: '',
      constants: '',
      blockComment: ['<!--', '-->'],
      strings: ['"', "'"],
      numbers: true,
      operators: false,
      htmlTags: true,
    },
    diff: {
      label: 'Diff',
      keywords: '',
      types: '',
      constants: '',
      strings: [],
      numbers: false,
      operators: false,
      diffLines: true,
    },
    text: {
      label: 'Plain text',
      keywords: '',
      types: '',
      constants: '',
      strings: [],
      numbers: false,
      operators: false,
    },
  };

  LANGUAGE_DEFINITIONS.markdown = {
    label: 'Markdown',
    keywords: '',
    types: '',
    constants: '',
    strings: [],
    numbers: false,
    operators: false,
    markdown: true,
  };
  LANGUAGE_DEFINITIONS.javascript.label = 'JavaScript';
  LANGUAGE_DEFINITIONS.typescript.label = 'TypeScript';

  function wordSet(words) {
    return new Set(String(words || '').split(/\s+/).filter(Boolean));
  }

  function lookupCaseInsensitive(set, word, caseInsensitive) {
    return caseInsensitive ? set.has(word.toUpperCase()) : set.has(word);
  }

  function isKeyword(def, word) {
    return lookupCaseInsensitive(def._keywords, word, def.caseInsensitive);
  }

  function isTypeWord(def, word) {
    return lookupCaseInsensitive(def._types, word, def.caseInsensitive);
  }

  function isBuiltinWord(def, word) {
    return lookupCaseInsensitive(def._builtins, word, def.caseInsensitive);
  }

  function isConstantWord(def, word) {
    return lookupCaseInsensitive(def._constants, word, def.caseInsensitive);
  }

  for (const def of Object.values(LANGUAGE_DEFINITIONS)) {
    def._keywords = wordSet(def.keywords);
    def._types = wordSet(def.types);
    def._builtins = wordSet(def.builtins);
    def._constants = wordSet(def.constants);
  }

  const MARKDOWN_FENCE_RE = /^(\s*)(`{3,}|~{3,})(.*)$/;
  const MARKDOWN_HEADING_RE = /^\s{0,3}#{1,6}(?:\s|$)/;
  const MARKDOWN_TABLE_SEPARATOR_RE = /^\s*\|?[\s:|-]+\|?\s*$/;
  const MARKDOWN_BLOCKQUOTE_RE = /^\s{0,3}>/;
  const MARKDOWN_TASK_RE = /^(\s*(?:[-*+]|\d+[.)])\s+)\[([ xX])\](\s+.*)$/;
  const MARKDOWN_LIST_RE = /^(\s*(?:[-*+]|\d+[.)])\s+)(.*)$/;
  const MARKDOWN_HR_RE = /^\s{0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/;

  function emit(out, kind, text) {
    if (!text) return;
    if (kind === 'plain') out.push(escHtml(text));
    else out.push(`<span class="tok-${kind}">${escHtml(text)}</span>`);
  }

  function findStringEnd(code, start, quote) {
    let i = start;
    const n = code.length;
    const triple = quote.length === 3;
    while (i < n) {
      if (code[i] === '\\') {
        i += 2;
        continue;
      }
      if (triple) {
        if (code.startsWith(quote, i)) return i + quote.length;
      } else if (code[i] === quote) {
        return i + 1;
      } else if (code[i] === '\n' && quote !== '`') {
        return i;
      }
      i += 1;
    }
    return n;
  }

  function readNumber(code, start) {
    let i = start;
    const n = code.length;
    if (code[i] === '0' && (code[i + 1] === 'x' || code[i + 1] === 'X')) {
      i += 2;
      while (i < n && /[0-9a-fA-F_]/.test(code[i])) i += 1;
      return i;
    }
    if (code[i] === '0' && (code[i + 1] === 'b' || code[i + 1] === 'B' || code[i + 1] === 'o' || code[i + 1] === 'O')) {
      i += 2;
      while (i < n && /[0-9a-fA-F_]/.test(code[i])) i += 1;
      return i;
    }
    while (i < n && /[0-9_]/.test(code[i])) i += 1;
    if (code[i] === '.' && /[0-9]/.test(code[i + 1] || '')) {
      i += 1;
      while (i < n && /[0-9_]/.test(code[i])) i += 1;
    }
    if (code[i] === 'e' || code[i] === 'E') {
      let j = i + 1;
      if (code[j] === '+' || code[j] === '-') j += 1;
      if (/[0-9]/.test(code[j] || '')) {
        i = j;
        while (i < n && /[0-9_]/.test(code[i])) i += 1;
      }
    }
    if (code[i] === 'n' && (i + 1 >= n || !/[A-Za-z0-9_$]/.test(code[i + 1]))) i += 1;
    return i;
  }

  function readRegexEnd(code, start) {
    // start points at the opening '/'. A regex literal ends at an
    // unescaped '/' followed by optional flags, never across a newline.
    let i = start + 1;
    const n = code.length;
    let inClass = false;
    while (i < n) {
      const ch = code[i];
      if (ch === '\n') return -1;
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === '[') inClass = true;
      else if (ch === ']') inClass = false;
      else if (ch === '/' && !inClass) {
        i += 1;
        while (i < n && /[dgimsuvy]/.test(code[i])) i += 1;
        return i;
      }
      i += 1;
    }
    return -1;
  }

  function previousSignificantChar(code, upto) {
    for (let i = upto - 1; i >= 0; i -= 1) {
      if (!/\s/.test(code[i])) return code[i];
    }
    return '';
  }

  function highlightGenericCode(code, def, options = {}) {
    const out = [];
    let plainStart = 0;
    let i = 0;
    const n = code.length;
    const flushPlain = (end) => {
      if (end > plainStart) emit(out, 'plain', code.slice(plainStart, end));
    };
    const spans = [...(def.strings || [])].sort((a, b) => b.length - a.length);

    while (i < n) {
      const ch = code[i];

      if (def.lineComment && code.startsWith(def.lineComment, i)) {
        const end = code.indexOf('\n', i);
        const stop = end === -1 ? n : end;
        flushPlain(i);
        emit(out, 'comment', code.slice(i, stop));
        i = stop;
        plainStart = i;
        continue;
      }

      if (def.blockComment && code.startsWith(def.blockComment[0], i)) {
        const closeAt = code.indexOf(def.blockComment[1], i + def.blockComment[0].length);
        const stop = closeAt === -1 ? n : closeAt + def.blockComment[1].length;
        flushPlain(i);
        emit(out, 'comment', code.slice(i, stop));
        i = stop;
        plainStart = i;
        continue;
      }

      if (def.preprocessor && (i === 0 || code[i - 1] === '\n') && ch === '#') {
        let end = code.indexOf('\n', i);
        if (end === -1) end = n;
        flushPlain(i);
        emit(out, 'meta', code.slice(i, end));
        i = end;
        plainStart = i;
        continue;
      }

      const quote = spans.find((q) => code.startsWith(q, i));
      if (quote) {
        const stop = findStringEnd(code, i + quote.length, quote);
        let kind = 'string';
        if (def.jsonKeys && quote === '"') {
          let k = stop;
          while (k < n && /\s/.test(code[k])) k += 1;
          if (code[k] === ':') kind = 'property';
        }
        flushPlain(i);
        emit(out, kind, code.slice(i, stop));
        i = stop;
        plainStart = i;
        continue;
      }

      if (def.regex && ch === '/' && code[i + 1] !== '/' && code[i + 1] !== '*') {
        const prev = previousSignificantChar(code, i);
        const regexAllowed = !prev || '([{,;:?!=<>+-*/%&|^~'.includes(prev) || /return|case|typeof|instanceof/.test(code.slice(Math.max(0, i - 16), i));
        if (regexAllowed) {
          const stop = readRegexEnd(code, i);
          if (stop > i) {
            flushPlain(i);
            emit(out, 'regexp', code.slice(i, stop));
            i = stop;
            plainStart = i;
            continue;
          }
        }
      }

      if (/[0-9]/.test(ch)) {
        const stop = readNumber(code, i);
        flushPlain(i);
        emit(out, 'number', code.slice(i, stop));
        i = stop;
        plainStart = i;
        continue;
      }

      if (def.css && ch === '@') {
        let j = i + 1;
        while (j < n && /[A-Za-z-]/.test(code[j])) j += 1;
        if (j > i + 1) {
          flushPlain(i);
          emit(out, 'meta', code.slice(i, j));
          i = j;
          plainStart = i;
          continue;
        }
      }

      if (def.variables && ch === '$') {
        let j = i + 1;
        if (code[j] === '{') {
          const close = code.indexOf('}', j + 1);
          j = close === -1 ? n : close + 1;
        } else {
          while (j < n && /[A-Za-z_][A-Za-z0-9_]*/.test(code[j])) j += 1;
          if (j === i + 1) j += 1;
        }
        flushPlain(i);
        emit(out, 'variable', code.slice(i, j));
        i = j;
        plainStart = i;
        continue;
      }

      if (def.shellVariables && ch === '$') {
        let j = i + 1;
        if (code[j] === '{') {
          const close = code.indexOf('}', j + 1);
          j = close === -1 ? n : close + 1;
        } else {
          while (j < n && /[A-Za-z_][A-Za-z0-9_]*/.test(code[j])) j += 1;
          if (j === i + 1) j += 1;
        }
        flushPlain(i);
        emit(out, 'variable', code.slice(i, j));
        i = j;
        plainStart = i;
        continue;
      }

      if (def.htmlTags && ch === '<') {
        const match = code.slice(i).match(/^<\/?[A-Za-z][^>\n]*>/);
        if (match) {
          flushPlain(i);
          emit(out, 'tag', match[0]);
          i += match[0].length;
          plainStart = i;
          continue;
        }
      }

      if (/[A-Za-z_$]/.test(ch)) {
        let j = i + 1;
        while (j < n && /[A-Za-z0-9_$]/.test(code[j])) j += 1;
        const word = code.slice(i, j);

        if (def.jsonKeys) {
          let k = j;
          while (k < n && /\s/.test(code[k])) k += 1;
          if (code[k] === ':') {
            flushPlain(i);
            emit(out, 'property', word);
            i = j;
            plainStart = i;
            continue;
          }
        }
        if (def.iniKeys) {
          let k = j;
          while (k < n && /\s/.test(code[k])) k += 1;
          if (code[k] === '=' || code[k] === ':') {
            flushPlain(i);
            emit(out, 'property', word);
            i = j;
            plainStart = i;
            continue;
          }
        }
        if (def.yamlKeys) {
          let k = j;
          while (k < n && code[k] === ' ') k += 1;
          if (code[k] === ':' && (k + 1 >= n || /\s/.test(code[k + 1]))) {
            const isKeyContext = (() => {
              const lineStart = code.lastIndexOf('\n', i - 1) + 1;
              const before = code.slice(lineStart, i);
              return /^\s*-?\s*$/.test(before);
            })();
            if (isKeyContext) {
              flushPlain(i);
              emit(out, 'property', word);
              i = j;
              plainStart = i;
              continue;
            }
          }
        }
        if (def.css) {
          let k = j;
          while (k < n && /\s/.test(code[k])) k += 1;
          if ((code[k] === ':' || code[k] === '{') && !/^\s*@/.test(code.slice(Math.max(0, i - 1), i + 1))) {
            const kind = code[k] === ':' ? 'property' : 'tag';
            flushPlain(i);
            emit(out, kind, word);
            i = j;
            plainStart = i;
            continue;
          }
        }

        let kind = 'plain';
        if (isConstantWord(def, word)) kind = 'constant';
        else if (isKeyword(def, word)) kind = 'keyword';
        else if (isBuiltinWord(def, word)) kind = 'builtin';
        else if (isTypeWord(def, word) || (code[j] === '(' && /^[A-Z]/.test(word))) kind = 'type';
        else if (def.caseInsensitive === undefined && /^[A-Z]/.test(word) && /class|interface|type|enum/.test(previousSignificantChar(code, i) ? code.slice(Math.max(0, i - 24), i) : '')) kind = 'type';

        flushPlain(i);
        emit(out, kind, word);
        i = j;
        plainStart = i;
        continue;
      }

      if (def.operators && /[+\-*/%=<>!&|^~?:]/.test(ch)) {
        let j = i + 1;
        while (j < n && /[+\-*/%=<>!&|^~?:]/.test(code[j])) j += 1;
        flushPlain(i);
        emit(out, 'operator', code.slice(i, j));
        i = j;
        plainStart = i;
        continue;
      }

      i += 1;
    }

    flushPlain(n);
    return out.join('');
  }

  function highlightInlineMarkdown(text, out, context = 'body') {
    const contextPrefix = context === 'heading' ? 'md-heading' : 'md';
    let plainStart = 0;
    let i = 0;
    const n = text.length;
    const flush = (end) => {
      if (end > plainStart) emit(out, 'plain', text.slice(plainStart, end));
    };
    const emitInline = (kind, value) => {
      const mappedKind = kind === 'strong' ? `${contextPrefix}-strong` : kind === 'emphasis' ? `${contextPrefix}-emphasis` : kind;
      emit(out, mappedKind, value);
    };

    while (i < n) {
      const ch = text[i];

      if (ch === '`') {
        const close = text.indexOf('`', i + 1);
        if (close !== -1) {
          flush(i);
          emit(out, 'punctuation', '`');
          if (close > i + 1) emit(out, 'string', text.slice(i + 1, close));
          emit(out, 'punctuation', '`');
          i = close + 1;
          plainStart = i;
          continue;
        }
      }

      if (ch === '!' && text[i + 1] === '[') {
        const closeBracket = text.indexOf(']', i + 2);
        if (closeBracket !== -1 && text[closeBracket + 1] === '(') {
          const closeParen = text.indexOf(')', closeBracket + 2);
          if (closeParen !== -1) {
            flush(i);
            emit(out, 'md-image-marker', '!');
            emit(out, 'punctuation', '[');
            emitInline('emphasis', text.slice(i + 2, closeBracket));
            emit(out, 'punctuation', '](');
            emit(out, 'string', text.slice(closeBracket + 2, closeParen));
            emit(out, 'punctuation', ')');
            i = closeParen + 1;
            plainStart = i;
            continue;
          }
        }
      }

      if (ch === '[') {
        const closeBracket = text.indexOf(']', i + 1);
        if (closeBracket !== -1 && text[closeBracket + 1] === '(') {
          const closeParen = text.indexOf(')', closeBracket + 2);
          if (closeParen !== -1) {
            flush(i);
            emit(out, 'punctuation', '[');
            emitInline('emphasis', text.slice(i + 1, closeBracket));
            emit(out, 'punctuation', '](');
            emit(out, 'string', text.slice(closeBracket + 2, closeParen));
            emit(out, 'punctuation', ')');
            i = closeParen + 1;
            plainStart = i;
            continue;
          }
        }
        if (closeBracket !== -1 && text[closeBracket + 1] === '[') {
          const closeRef = text.indexOf(']', closeBracket + 2);
          if (closeRef !== -1) {
            flush(i);
            emit(out, 'punctuation', '[');
            emitInline('emphasis', text.slice(i + 1, closeBracket));
            emit(out, 'punctuation', '][');
            emit(out, 'string', text.slice(closeBracket + 2, closeRef));
            emit(out, 'punctuation', ']');
            i = closeRef + 1;
            plainStart = i;
            continue;
          }
        }
      }

      if (ch === '<') {
        const autolink = text.slice(i).match(/^<((?:https?:\/\/|mailto:)[^>\s]+)>/);
        if (autolink) {
          flush(i);
          emit(out, 'punctuation', '<');
          emit(out, 'string', autolink[1]);
          emit(out, 'punctuation', '>');
          i += autolink[0].length;
          plainStart = i;
          continue;
        }
        const htmlTag = text.slice(i).match(/^<\/?[A-Za-z][^>\n]*>/);
        if (htmlTag) {
          flush(i);
          emit(out, 'tag', htmlTag[0]);
          i += htmlTag[0].length;
          plainStart = i;
          continue;
        }
      }

      if (ch === '!' && text[i + 1] === '[') {
        // handled above; fall through just in case
      }

      if ((ch === '*' && text[i + 1] === '*') || (ch === '_' && text[i + 1] === '_')) {
        const marker = `${ch}${ch}`;
        const close = text.indexOf(marker, i + 2);
        if (close !== -1) {
          flush(i);
          emit(out, 'md-strong-marker', marker);
          emitInline('strong', text.slice(i + 2, close));
          emit(out, 'md-strong-marker', marker);
          i = close + 2;
          plainStart = i;
          continue;
        }
      }

      if (ch === '~' && text[i + 1] === '~') {
        const close = text.indexOf('~~', i + 2);
        if (close !== -1) {
          flush(i);
          emit(out, 'operator', '~~');
          emitInline('emphasis', text.slice(i + 2, close));
          emit(out, 'operator', '~~');
          i = close + 2;
          plainStart = i;
          continue;
        }
      }

      if (ch === '*' || ch === '_') {
        const close = text.indexOf(ch, i + 1);
        if (close !== -1 && close > i + 1) {
          flush(i);
          emit(out, 'md-emphasis-marker', ch);
          emitInline('emphasis', text.slice(i + 1, close));
          emit(out, 'md-emphasis-marker', ch);
          i = close + 1;
          plainStart = i;
          continue;
        }
      }

      if (text.startsWith('http://', i) || text.startsWith('https://', i)) {
        const match = text.slice(i).match(/^https?:\/\/[^\s<'")\]]+/);
        if (match) {
          flush(i);
          emit(out, 'string', match[0]);
          i += match[0].length;
          plainStart = i;
          continue;
        }
      }

      i += 1;
    }
    flush(n);
  }

  function highlightMarkdown(code) {
    const lines = String(code ?? '').split('\n');
    const out = [];
    let inFence = false;
    let fenceChar = '';
    let fenceLen = 0;
    let fenceLang = '';
    let previousLine = '';

    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      const fence = line.includes('```') || line.trimStart().startsWith('~~~') ? line.match(MARKDOWN_FENCE_RE) : null;

      if (!inFence && fence) {
        emit(out, 'punctuation', fence[2]);
        if (fence[3]) emit(out, 'meta', fence[3]);
        if (index < lines.length - 1) out.push('\n');
        inFence = true;
        fenceChar = fence[2][0];
        fenceLen = fence[2].length;
        fenceLang = normalizeLang(fence[3] || '').trim();
        previousLine = line;
        continue;
      }
      if (inFence) {
        const closing = line.match(MARKDOWN_FENCE_RE);
        const isClosing = closing && closing[2][0] === fenceChar && closing[2].length >= fenceLen;
        if (isClosing) {
          emit(out, 'punctuation', closing[2]);
          if (closing[3]) emit(out, 'meta', closing[3]);
          inFence = false;
          fenceChar = '';
          fenceLen = 0;
          fenceLang = '';
        } else {
          out.push(highlightCode(line, fenceLang === 'markdown' ? 'text' : fenceLang));
        }
        if (index < lines.length - 1) out.push('\n');
        previousLine = line;
        continue;
      }

      const heading = line.match(/^(\s{0,3})(#{1,6})(\s+)(.*)$/) || line.match(/^(\s{0,3})(#{1,6})\s*$/);
      if (heading) {
        if (heading[1]) emit(out, 'plain', heading[1]);
        emit(out, 'md-heading-marker', heading[2]);
        if (heading[3]) emit(out, 'plain', heading[3]);
        if (heading[4]) {
          const inner = [];
          highlightInlineMarkdown(heading[4], inner, 'heading');
          out.push(inner.join(''));
        }
        if (index < lines.length - 1) out.push('\n');
        previousLine = line;
        continue;
      }

      if (MARKDOWN_HR_RE.test(line)) {
        emit(out, 'md-separator', line);
        if (index < lines.length - 1) out.push('\n');
        previousLine = line;
        continue;
      }

      if (previousLine.trim() && line.trim() && /^=+$/.test(line.trim())) {
        emit(out, 'md-heading-marker', line.trim());
        if (index < lines.length - 1) out.push('\n');
        previousLine = line;
        continue;
      }
      if (previousLine.trim() && line.trim() && /^-+$/.test(line.trim()) && !/^\s*[-*+]/.test(line)) {
        emit(out, 'md-heading-marker', line.trim());
        if (index < lines.length - 1) out.push('\n');
        previousLine = line;
        continue;
      }

      const task = line.match(MARKDOWN_TASK_RE);
      if (task) {
        emit(out, 'md-list-marker', task[1]);
        emit(out, 'punctuation', '[');
        emit(out, task[2].toLowerCase() === 'x' ? 'md-task-done' : 'md-task-open', task[2]);
        emit(out, 'punctuation', ']');
        highlightInlineMarkdown(task[3], out);
        if (index < lines.length - 1) out.push('\n');
        previousLine = line;
        continue;
      }

      const list = line.match(MARKDOWN_LIST_RE);
      if (list) {
        emit(out, 'md-list-marker', list[1]);
        highlightInlineMarkdown(list[2], out);
        if (index < lines.length - 1) out.push('\n');
        previousLine = line;
        continue;
      }

      if (MARKDOWN_BLOCKQUOTE_RE.test(line)) {
        const quoteAt = line.indexOf('>');
        emit(out, 'md-blockquote', line.slice(0, quoteAt + 1));
        highlightInlineMarkdown(line.slice(quoteAt + 1), out);
        if (index < lines.length - 1) out.push('\n');
        previousLine = line;
        continue;
      }

      if (line.includes('|')) {
        let plainStart = 0;
        let i = 0;
        const n = line.length;
        const flush = (end) => {
          if (end > plainStart) emit(out, 'plain', line.slice(plainStart, end));
        };
        while (i < n) {
          if (line[i] === '|' && line[i - 1] !== '\\') {
            flush(i);
            emit(out, 'md-table', '|');
            i += 1;
            plainStart = i;
            continue;
          }
          i += 1;
        }
        flush(n);
        if (index < lines.length - 1) out.push('\n');
        previousLine = line;
        continue;
      }

      highlightInlineMarkdown(line, out);
      if (index < lines.length - 1) out.push('\n');
      previousLine = line;
    }
    return out.join('');
  }

  function highlightDiff(code) {
    const lines = String(code ?? '').split('\n');
    const out = [];
    lines.forEach((line, index) => {
      const first = line[0];
      if (first === '+') emit(out, 'diff-add', line);
      else if (first === '-') emit(out, 'diff-remove', line);
      else if (line.startsWith('@@')) emit(out, 'meta', line);
      else if (line.trim() === '') emit(out, 'plain', line);
      else emit(out, 'plain', line);
      if (index < lines.length - 1) out.push('\n');
    });
    return out.join('');
  }

  function highlightCode(code, lang) {
    const text = String(code ?? '');
    const normalized = normalizeLang(lang);
    if (normalized === 'markdown') return highlightMarkdown(text);
    if (normalized === 'diff') return highlightDiff(text);
    const def = LANGUAGE_DEFINITIONS[normalized] || LANGUAGE_DEFINITIONS.text;
    if (normalized === 'text') return escHtml(text);
    return highlightGenericCode(text, def);
  }

  function detectLanguage(code, hint = '') {
    const text = String(code ?? '');
    const hinted = normalizeLang(hint);
    if (hinted !== 'text') return hinted;
    const trimmed = text.trim();
    if (!trimmed) return 'text';
    const lines = trimmed.split('\n').slice(0, 24);

    let fenceLang = '';
    for (const line of lines) {
      const fence = line.match(MARKDOWN_FENCE_RE);
      if (fence) {
        fenceLang = normalizeLang(fence[3] || '');
        break;
      }
    }
    if (fenceLang && fenceLang !== 'text') return fenceLang;

    const firstLine = lines[0] || '';
    const hasMarkdownStructure =
      /^#{1,6}\s/.test(trimmed.slice(0, 200)) ||
      /^\s*\[[^\]]+\]\(\s*https?:/m.test(trimmed) ||
      /^\s*[-*+>]\s+/m.test(trimmed) ||
      /^\s*\|.*\|\s*$/.test(firstLine) ||
      /^\s*(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+https?:\/\//m.test(trimmed);
    if (hasMarkdownStructure) return 'markdown';
    if (/^#{1,6}\s/.test(firstLine) || /^\s*[-*+>]\s+/.test(firstLine)) return 'markdown';
    if (/^---\s*$/.test(firstLine) || (/(^|\n)\s*[A-Za-z_-]+\s*:\s+\S/.test(trimmed) && /^\s*-\s+/m.test(trimmed))) {
      return 'yaml';
    }
    if (/^\s*[\[{]/.test(trimmed)) {
      try {
        JSON.parse(trimmed);
        return 'json';
      } catch {
        /* fall through */
      }
    }
    if (/^(diff --git|--- a\/|\+\+\+ b\/|@@\s)/m.test(trimmed)) return 'diff';
    if (/\b(function|const|let|var|class|import|export|return)\b/.test(trimmed) && /=>|\(\)\s*\{|;\s*$/.test(trimmed)) {
      return /\b(interface|type\s+\w+\s*=|:\s*(string|number|boolean)\b)/.test(trimmed) ? 'typescript' : 'javascript';
    }
    if (/^\s*def\s+\w+\s*\(/.test(trimmed) || /^\s*(from|import)\s+\w+/.test(trimmed) && /\b(def|print|self)\b/.test(trimmed)) {
      return 'python';
    }
    if (/^\s*(SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|WITH)\b/i.test(trimmed)) return 'sql';
    if (/^[\s\S]*\b(curl|npm|docker|git|ssh|kubectl|systemctl)\b/.test(trimmed)) return 'shell';
    if (/^\s*\$[A-Za-z_]/.test(trimmed) || /(Get-|Set-|Write-Host|Invoke-)/.test(trimmed)) return 'powershell';
    if (/^(public\s+class|private\s+|package\s+[\w.]+;)/.test(trimmed)) return 'java';
    if (/^\s*fn\s+\w+\s*\(/.test(trimmed) || /\b(let|mut|impl|trait)\b/.test(trimmed) && /fn\s/.test(trimmed)) return 'rust';
    if (/^\s*func\s+\w+\s*\(/.test(trimmed)) return 'go';
    if (/<\/?[A-Za-z][^>]*>/.test(trimmed)) return 'html';
    if (/[.#][A-Za-z-]+\s*\{/.test(trimmed) && /:/.test(trimmed)) return 'css';
    return 'text';
  }

  function languageLabel(lang) {
    const normalized = normalizeLang(lang);
    return LANGUAGE_DEFINITIONS[normalized]?.label || normalized;
  }

  function supportedLanguages() {
    return Object.keys(LANGUAGE_DEFINITIONS)
      .filter((key) => key !== 'text')
      .sort((a, b) => languageLabel(a).localeCompare(languageLabel(b)))
      .map((key) => ({ id: key, label: languageLabel(key) }));
  }

  DevPad.highlight = {
    highlightCode,
    highlightMarkdown,
    normalizeLang,
    detectLanguage,
    languageLabel,
    supportedLanguages,
    LANGUAGE_DEFINITIONS,
    escHtml,
  };
})();
