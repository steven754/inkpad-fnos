import { parseAllDocuments } from 'yaml'
import { parse, printParseErrorCode, format, applyEdits } from 'jsonc-parser'
export const languages = {
  Text: 'txt text log out',
  JSON: 'json ipynb geojson map',
  JSONC: 'jsonc code-workspace',
  YAML: 'yaml yml',
  Markdown: 'md markdown mdx',
  Shell: 'sh bash zsh bashrc zshrc profile',
  Dockerfile: 'dockerfile',
  INI: 'ini env properties cfg conf gitconfig gitignore editorconfig',
  TOML: 'toml',
  Nginx: 'nginx',
  XML: 'xml svg plist rss xsd',
  HTML: 'html htm vue svelte',
  CSS: 'css',
  JavaScript: 'js jsx mjs cjs',
  TypeScript: 'ts tsx mts cts',
  Python: 'py pyw',
  SQL: 'sql',
  Go: 'go',
  Java: 'java',
  Kotlin: 'kt kts',
  Rust: 'rs',
  PHP: 'php',
  Ruby: 'rb',
  Lua: 'lua',
  PowerShell: 'ps1 psm1',
  'C/C++': 'c h cpp hpp cc cxx',
  'C#': 'cs',
  Swift: 'swift',
  Diff: 'diff patch',
  CSV: 'csv tsv',
}
export function detect(path) {
  const n = path.split('/').pop().toLowerCase()
  if (/^dockerfile(\.|$)/.test(n)) return 'Dockerfile'
  if (/^\.env(\.|$)/.test(n)) return 'INI'
  if (n === 'nginx.conf') return 'Nginx'
  const ext = n.split('.').pop()
  return (
    Object.keys(languages).find((k) => languages[k].split(' ').includes(ext)) ||
    'Text'
  )
}
export function decode(s) {
  const bom = s.startsWith('\uFEFF')
  if (bom) s = s.slice(1)
  const eol = s.match(/\r\n|\n|\r/)?.[0] || '\n'
  return {
    bom,
    eol,
    text: s.replace(/\r\n?/g, '\n'),
    mixed: new Set(s.match(/\r\n|\r|\n/g) || []).size > 1,
  }
}
export function encode(t) {
  return (t.bom ? '\uFEFF' : '') + t.text.replaceAll('\n', t.eol)
}
export function problems(lang, text) {
  if (!text.trim()) return []
  if (lang === 'JSON' || lang === 'JSONC') {
    let errors = []
    parse(text, errors, {
      allowTrailingComma: lang === 'JSONC',
      disallowComments: lang === 'JSON',
    })
    return errors.map((x) => ({
      from: x.offset,
      to: Math.min(text.length, x.offset + Math.max(1, x.length)),
      message: printParseErrorCode(x.error),
      severity: 'error',
    }))
  }
  if (lang === 'YAML')
    return parseAllDocuments(text, { prettyErrors: false, logLevel: 'silent' })
      .flatMap((x) => x.errors)
      .map((e) => ({
        from: e.pos[0],
        to: Math.min(text.length, e.pos[1]),
        message: e.message,
        severity: 'error',
      }))
  return []
}
export async function pretty(lang, source, indent, compact = false) {
  if (problems(lang, source).length) throw Error('请先修复语法错误')
  if (lang === 'JSON' || lang === 'JSONC') {
    if (compact && lang === 'JSON')
      return source.replace(/"(?:[^"\\]|\\.)*"|\s+/g, (x) =>
        x.startsWith('"') ? x : '',
      )
    return applyEdits(
      source,
      format(source, undefined, {
        tabSize: indent,
        insertSpaces: true,
        eol: '\n',
      }),
    )
  }
  if (lang === 'YAML') {
    const { format } = await import('prettier/standalone')
    const yaml = await import('prettier/plugins/yaml')
    return format(source, {
      parser: 'yaml',
      plugins: [yaml.default || yaml],
      tabWidth: indent,
      proseWrap: 'preserve',
    })
  }
  throw Error('该语言暂不支持格式化')
}
export const samples = [
  ['空白文件', '', ''],
  [
    'Compose',
    'compose.yaml',
    'services:\n  app:\n    image: nginx:alpine\n    ports:\n      - "8080:80"\n    restart: unless-stopped\n',
  ],
  ['YAML', 'config.yaml', 'app:\n  name: demo\n  enabled: true\n'],
  ['JSON', 'config.json', '{\n  "name": "demo",\n  "enabled": true\n}\n'],
  ['Markdown', 'README.md', '# 标题\n\n## 待办\n\n- [ ] 第一项\n'],
  ['环境变量', '.env', 'APP_ENV=development\nPORT=8080\n'],
  ['Shell', 'script.sh', '#!/bin/sh\nset -eu\n'],
  ['纯文本', '笔记.txt', ''],
]
