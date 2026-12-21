import { StreamLanguage } from '@codemirror/language'
import { json } from '@codemirror/lang-json'
import { yaml } from '@codemirror/lang-yaml'
import { javascript } from '@codemirror/lang-javascript'
import { html } from '@codemirror/lang-html'
import { css } from '@codemirror/lang-css'
import { xml } from '@codemirror/lang-xml'
import { markdown } from '@codemirror/lang-markdown'
import { python } from '@codemirror/lang-python'
import { sql } from '@codemirror/lang-sql'
import { go } from '@codemirror/lang-go'
import { rust } from '@codemirror/lang-rust'
import { php } from '@codemirror/lang-php'
import { java } from '@codemirror/lang-java'
import { cpp } from '@codemirror/lang-cpp'
import { csharp, kotlin } from '@codemirror/legacy-modes/mode/clike'
import { dockerFile } from '@codemirror/legacy-modes/mode/dockerfile'
import { properties } from '@codemirror/legacy-modes/mode/properties'
import { shell } from '@codemirror/legacy-modes/mode/shell'
import { powerShell } from '@codemirror/legacy-modes/mode/powershell'
import { nginx } from '@codemirror/legacy-modes/mode/nginx'
import { diff } from '@codemirror/legacy-modes/mode/diff'
import { ruby } from '@codemirror/legacy-modes/mode/ruby'
import { swift } from '@codemirror/legacy-modes/mode/swift'
import { lua } from '@codemirror/legacy-modes/mode/lua'
import { toml } from '@codemirror/legacy-modes/mode/toml'
const native = {
  JSON: json,
  JSONC: json,
  YAML: yaml,
  JavaScript: () => javascript({ jsx: true }),
  TypeScript: () => javascript({ typescript: true, jsx: true }),
  CSS: css,
  XML: xml,
  Markdown: markdown,
  HTML: html,
  Java: java,
  'C/C++': cpp,
  Python: python,
  SQL: sql,
  Go: go,
  PHP: php,
  Rust: rust,
}
const legacy = {
  INI: properties,
  Dockerfile: dockerFile,
  Nginx: nginx,
  Shell: shell,
  PowerShell: powerShell,
  Diff: diff,
  Ruby: ruby,
  Lua: lua,
  Swift: swift,
  TOML: toml,
  Kotlin: kotlin,
  'C#': csharp,
}
export function lang(id) {
  return native[id]?.() || (legacy[id] ? StreamLanguage.define(legacy[id]) : [])
}
