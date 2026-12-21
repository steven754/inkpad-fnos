import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  drawSelection,
} from '@codemirror/view'
import { EditorState, Compartment } from '@codemirror/state'
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from '@codemirror/commands'
import {
  searchKeymap,
  highlightSelectionMatches,
  openSearchPanel,
  gotoLine,
} from '@codemirror/search'
import {
  foldGutter,
  foldKeymap,
  syntaxHighlighting,
  defaultHighlightStyle,
  bracketMatching,
  indentOnInput,
  indentUnit,
} from '@codemirror/language'
import {
  closeBrackets,
  closeBracketsKeymap,
  autocompletion,
  completionKeymap,
} from '@codemirror/autocomplete'
import { linter, lintGutter, lintKeymap } from '@codemirror/lint'
import { oneDark } from '@codemirror/theme-one-dark'
import { lang } from './syntax'
import { problems } from './formats'
const settings = new Compartment()
function options(tab, theme, wrap, size) {
  let ex = [
    EditorState.tabSize.of(tab.indent),
    indentUnit.of(' '.repeat(tab.indent)),
    EditorState.readOnly.of(!tab.writable),
    EditorView.editable.of(tab.writable),
    EditorView.theme({
      '&': { fontSize: size + 'px' },
      '.cm-content': {
        fontFamily: tab.plain ? 'inherit' : 'Menlo,Consolas,monospace',
      },
    }),
  ]
  if (theme) ex.push(oneDark)
  if (wrap || tab.plain) ex.push(EditorView.lineWrapping)
  if (!tab.plain) {
    ex.push(
      lineNumbers(),
      foldGutter(),
      drawSelection(),
      highlightActiveLineGutter(),
      highlightActiveLine(),
      highlightSelectionMatches(),
      lang(tab.lang),
      syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
      indentOnInput(),
      bracketMatching(),
      closeBrackets(),
      autocompletion(),
      keymap.of([
        ...closeBracketsKeymap,
        ...completionKeymap,
        ...foldKeymap,
        ...lintKeymap,
        indentWithTab,
      ]),
    )
    const id = tab.lang
    if (['JSON', 'YAML', 'JSONC'].includes(id))
      ex.push(
        lintGutter(),
        linter(
          (v) =>
            v.state.doc.length < 1000000
              ? problems(id, v.state.doc.toString())
              : [],
          { delay: 360 },
        ),
      )
  }
  return ex
}
export function build(tab, parent, update) {
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: tab.text,
      extensions: [
        history(),
        settings.of([]),
        keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap]),
        EditorView.updateListener.of((u) => {
          if (u.docChanged || u.selectionSet) update(u.view, u.docChanged)
        }),
        EditorState.phrases.of({
          Find: '查找',
          Replace: '替换',
          next: '下一个',
          previous: '上一个',
          all: '全部',
          replace: '替换',
          'replace all': '替换全部',
          'match case': '区分大小写',
          regexp: '正则',
          'by word': '全词',
          'Go to line': '跳转到行',
          go: '跳转',
          close: '关闭',
          literal: '字面量',
        }),
      ],
    }),
  })
  return view
}
export function configure(view, ...p) {
  view.dispatch({ effects: settings.reconfigure(options(...p)) })
}
export function search(view) {
  openSearchPanel(view)
}
export function jump(view) {
  gotoLine(view)
}
