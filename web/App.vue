<script setup>
import {
  computed,
  ref,
  reactive,
  watch,
  onMounted,
  nextTick,
  onBeforeUnmount,
} from 'vue';
import {
  FilePlus2,
  Puzzle,
  FolderOpen,
  FolderPlus,
  Folder,
  FileText,
  FileCode2,
  FileJson,
  FileCog,
  ChevronRight,
  ChevronDown,
  RefreshCw,
  ArrowUp,
  Search,
  Save,
  PanelLeft,
  Sun,
  Moon,
  X,
  WrapText,
  Braces,
  Code2,
  AlignLeft,
  Columns2,
  Copy,
  Plus,
  Check,
  AlertTriangle,
  Settings2,
  ArrowRight,
  FileDown,
  Undo2,
  Redo2,
  ChevronsLeftRight,
  SaveAll,
  NotebookPen,
  LetterText,
  Keyboard,
  Ellipsis,
} from 'lucide-vue-next';
import { undo, redo } from '@codemirror/commands';
import { build, configure, search, jump } from './editor';
import { fileAPI, pick, requestAccess } from './bridge';
import { targetPath, covered, authorizeTarget, readWithGrant } from './target';
import {
  decode,
  encode,
  pretty,
  detect,
  languages,
  problems,
  samples,
} from './formats';
import { marked } from 'marked';
import DOMPurify from 'dompurify';

const roots = ref([]),
  folder = ref(''),
  entries = ref([]),
  filter = ref(''),
  side = ref(innerWidth > 740),
  busy = ref(0),
  err = ref(''),
  toast = ref(''),
  dialog = ref(''),
  form = reactive({}),
  ctx = ref(null),
  filename = ref(),
  area = ref(),
  more = ref(false),
  saving = ref(false);
const tabs = ref([]),
  id = ref(0),
  active = computed(() => tabs.value.find((t) => t.id === id.value)),
  views = new Map(),
  view = () => views.get(id.value);
const dark = ref(
    localStorage.getItem('ink-theme')
      ? localStorage.getItem('ink-theme') === 'dark'
      : matchMedia('(prefers-color-scheme: dark)').matches,
  ),
  wrap = ref(true),
  size = ref(14);
const base = (p) => p.split('/').pop(),
  parent = (p) => p.slice(0, p.lastIndexOf('/'));
const icon = (p) =>
  ({
    JSON: FileJson,
    JSONC: FileJson,
    YAML: FileCog,
    INI: FileCog,
    Text: FileText,
    Markdown: NotebookPen,
  })[detect(p)] || FileCode2;
const kind = (p) => (detect(p) === 'Text' ? '文本' : detect(p));
const list = computed(() =>
  entries.value
    .filter((e) => e.name.toLowerCase().includes(filter.value.toLowerCase()))
    .sort(
      (a, b) =>
        Number(b.dir) - Number(a.dir) ||
        a.name.localeCompare(b.name, 'zh', { numeric: true }),
    ),
);
const root = computed(
  () =>
    roots.value
      .filter((r) => folder.value === r || folder.value.startsWith(r + '/'))
      .sort((a, b) => b.length - a.length)[0],
);
const preview = computed(() => {
  const t = active.value;
  if (!t?.preview) return '';
  return DOMPurify.sanitize(marked.parse(t.text), {
    FORBID_TAGS: [
      'img',
      'video',
      'audio',
      'iframe',
      'form',
      'style',
      'input',
      'object',
      'svg',
      'math',
    ],
    FORBID_ATTR: ['style', 'href', 'src', 'srcset'],
  });
});
let serial = 0,
  timer,
  gen = 0;
function notice(s) {
  toast.value = s;
  clearTimeout(timer);
  timer = setTimeout(() => (toast.value = ''), 2500);
}
async function guard(fn) {
  busy.value++;
  err.value = '';
  try {
    return await fn();
  } catch (e) {
    err.value = e.message || '操作失败';
  } finally {
    busy.value--;
  }
}
function closeMenu() {
  ctx.value = null;
  more.value = false;
}
function menu(e, target = folder.value, file = '') {
  e.preventDefault();
  e.stopPropagation();
  ctx.value = {
    x: Math.max(0, Math.min(e.clientX, innerWidth - 194)),
    y: Math.max(0, Math.min(e.clientY, innerHeight - 212)),
    target,
    file,
  };
}
async function browse(p) {
  const n = ++gen;
  if (!p) {
    folder.value = '';
    entries.value = [];
    filter.value = '';
    return;
  }
  await guard(async () => {
    const l = await fileAPI('list', p);
    if (n !== gen) return;
    entries.value = l;
    folder.value = p;
    filter.value = '';
  });
}
async function reload() {
  await guard(async () => {
    roots.value = await fileAPI('roots');
    if (
      folder.value &&
      !roots.value.some(
        (r) => folder.value === r || folder.value.startsWith(r + '/'),
      )
    )
      await browse('');
    if (!folder.value && roots.value.length === 1) await browse(roots.value[0]);
  });
}
async function choose(dir) {
  return guard(async () => {
    const p = await pick(dir);
    if (!p) return;
    if (dir) {
      await reload();
      await browse(p);
      return p;
    }
    await openFile(p);
  });
}
function switchTab(t) {
  id.value = t.id;
  for (let [k, v] of views) v.dom.parentElement.hidden = k !== t.id;
  applySettings();
  nextTick(() => {
    view()?.requestMeasure();
    view()?.focus();
  });
}
function applySettings() {
  const t = active.value;
  if (t && view()) configure(view(), t, dark.value, wrap.value, size.value);
}
watch(
  () => [
    active.value?.lang,
    active.value?.plain,
    active.value?.indent,
    dark.value,
    wrap.value,
    size.value,
  ],
  applySettings,
);
watch(dark, (x) => localStorage.setItem('ink-theme', x ? 'dark' : 'light'));
function addTab(path, payload, plain) {
  const name = base(path),
    doc = decode(payload.content);
  const t = reactive({
    id: ++serial,
    name,
    path,
    lang: detect(name),
    plain: plain ?? detect(name) === 'Text',
    indent: 2,
    ...doc,
    version: payload.version,
    writable: payload.writable !== false,
    preview: false,
    saved: doc.text,
    dirty: false,
    line: 1,
    col: 1,
    checks: [],
    bytes: new TextEncoder().encode(payload.content).length,
  });
  tabs.value.push(t);
  let wait;
  function validate() {
    t.checks = t.text.length < 1000000 ? problems(t.lang, t.text) : [];
    t.bytes = new TextEncoder().encode(encode(t)).length;
  }
  const pane = document.createElement('div');
  pane.className = 'editor-pane';
  area.value.appendChild(pane);
  const v = build(t, pane, (v, changed) => {
    let pos = v.state.selection.main.head,
      l = v.state.doc.lineAt(pos);
    t.line = l.number;
    t.col = pos - l.from + 1;
    if (changed) {
      t.text = v.state.doc.toString();
      t.dirty = t.text !== t.saved;
      clearTimeout(wait);
      wait = setTimeout(validate, 410);
    }
  });
  const stop = watch(() => t.lang, validate);
  validate();
  t.dispose = () => {
    stop();
    clearTimeout(wait);
    v.destroy();
    pane.remove();
  };
  views.set(t.id, v);
  switchTab(t);
}
async function openFile(path, plain) {
  const t = tabs.value.find((t) => t.path === path);
  if (t) {
    if (plain !== undefined) t.plain = plain;
    switchTab(t);
    return;
  }
  await guard(async () => {
    const r = await readWithGrant(
      path,
      (p) => fileAPI('read', p),
      requestAccess,
    );
    if (!tabs.value.some((t) => t.path === path)) addTab(path, r, plain);
  });
}
function removeTab(t, force = false) {
  if (t.dirty && !force && !confirm('关闭「' + t.name + '」并放弃未保存内容？'))
    return;
  const i = tabs.value.indexOf(t);
  t.dispose();
  views.delete(t.id);
  tabs.value.splice(i, 1);
  if (id.value === t.id && tabs.value.length)
    switchTab(tabs.value[Math.min(i, tabs.value.length - 1)]);
  if (!tabs.value.length) id.value = 0;
}
function promptFile(dir = folder.value, copy = false, index = 0) {
  closeMenu();
  err.value = '';
  Object.assign(form, {
    name: copy ? active.value.name : samples[index][1],
    dir,
    copy,
    index,
    source: copy ? encode(active.value) : '',
    external: false,
  });
  dialog.value = 'new';
  nextTick(() => {
    filename.value?.focus();
    filename.value?.select();
  });
}
const needsGrant = computed(
  () => !!form.dir && !covered(roots.value, form.dir),
);
async function create() {
  if (saving.value) return;
  if (!form.dir) {
    err.value = '请先选择新文件的保存目录';
    return;
  }
  if (
    !form.name.trim() ||
    form.name === '.' ||
    form.name === '..' ||
    /[\/\x00-\x1F]/.test(form.name) ||
    new TextEncoder().encode(form.name).length > 255
  ) {
    err.value = '请填写有效的文件名，不能包含斜杠或控制字符';
    return;
  }
  const p = form.dir + '/' + form.name,
    content = form.copy ? form.source : samples[form.index][2];
  saving.value = true;
  await guard(async () => {
    if (needsGrant.value) {
      roots.value = await authorizeTarget(parent(p), requestAccess, () =>
        fileAPI('roots'),
      );
      if (dialog.value !== 'new' || form.dir + '/' + form.name !== p) return;
    }
    const r = await fileAPI('create', p, { content });
    dialog.value = '';
    addTab(p, { ...r, content });
    notice('已创建 ' + base(p));
    await browse(parent(p));
  });
  saving.value = false;
}
async function save(t = active.value) {
  if (!t || saving.value) return;
  if (!t.writable) return promptFile(folder.value, true);
  if (!t.dirty) return notice('已是最新版本');
  if (
    t.mixed &&
    !confirm('文件混用了换行符。保存将按首行格式统一换行，是否继续？')
  )
    return;
  if (
    !t.plain &&
    problems(t.lang, t.text).length &&
    !confirm('文件有语法错误，仍然保存？')
  )
    return;
  saving.value = true;
  const saved = t.text;
  await guard(async () => {
    const r = await fileAPI('save', t.path, {
      version: t.version,
      content: encode(t),
    });
    t.version = r.version;
    t.saved = saved;
    t.dirty = t.text !== saved;
    t.mixed = false;
    notice('已保存 ' + t.name);
  });
  saving.value = false;
}
async function format(compact = false) {
  const t = active.value,
    v = view(),
    src = t.text;
  if (!t.writable) return;
  await guard(async () => {
    const text = await pretty(t.lang, src, t.indent, compact);
    if (active.value !== t || t.text !== src) return;
    if (text !== src)
      v.dispatch({
        changes: { from: 0, to: v.state.doc.length, insert: text },
      });
    v.focus();
  });
}
function plain(on) {
  active.value.plain = on;
  active.value.preview = false;
}
function shortcut(e) {
  if (e.key === 'Escape') {
    closeMenu();
    dialog.value = '';
    err.value = '';
    return;
  }
  if (dialog.value || !(e.metaKey || e.ctrlKey)) return;
  const key = e.key.toLowerCase();
  if (key === 's') {
    e.preventDefault();
    if (active.value) e.shiftKey ? promptFile(folder.value, true) : save();
  }
  if (key === 'o') {
    e.preventDefault();
    choose(false);
  }
  if (key === 'n') {
    e.preventDefault();
    promptFile();
  }
  if (key === 'f' && view()) {
    e.preventDefault();
    search(view());
  }
}
function external(e) {
  if (
    e.origin !== location.origin ||
    e.source !== parentWindow ||
    e.data?.type !== 'inkpad:new'
  )
    return;
  if (saving.value) return;
  promptFile(targetPath(e.data.folder));
  form.external = true;
}
const parentWindow = window.parent;
window.addEventListener('message', external);
function unload(e) {
  if (tabs.value.some((t) => t.dirty)) {
    e.preventDefault();
    e.returnValue = '';
  }
}
onMounted(async () => {
  window.addEventListener('keydown', shortcut);
  window.addEventListener('beforeunload', unload);
  const p = new URLSearchParams(location.search).get('path');
  await reload();
  if (p) await openFile(p.startsWith('/') ? p : '/' + p);
  if (window.parent !== window)
    window.parent.postMessage({ type: 'inkpad:ready' }, location.origin);
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', shortcut);
  window.removeEventListener('beforeunload', unload);
  window.removeEventListener('message', external);
  for (const t of tabs.value) t.dispose();
});
</script>
<template>
  <div class="shell" :class="{ dark, collapsed: !side }" @click="closeMenu">
    <header>
      <div class="brand">
        <span class="logo"><NotebookPen :size="19" /></span>墨页
      </div>
      <button title="切换侧栏" @click="side = !side"><PanelLeft /></button>
      <button @click="promptFile()"><FilePlus2 /><span>新建</span></button>
      <button @click="choose(false)"><FolderOpen /><span>打开</span></button>
      <div class="grow"></div>
      <span v-if="busy" class="hint">处理中…</span>
      <button title="主题" @click="dark = !dark">
        <Sun v-if="dark" /><Moon v-else />
      </button>
      <button title="快捷键" @click="dialog = 'keys'"><Keyboard /></button>
      <button class="primary" :disabled="!active || saving" @click="save()">
        <Save />{{ active && !active.writable ? '另存为' : '保存' }}
      </button>
    </header>
    <div class="workspace">
      <aside v-show="side" @contextmenu="menu($event)">
        <div class="sidehead">
          <b>文件</b>
          <div class="grow"></div>
          <button title="授权目录" @click="choose(true)"><FolderPlus /></button
          ><button title="刷新" @click="folder ? browse(folder) : reload()">
            <RefreshCw />
          </button>
        </div>
        <div class="location">
          <button @click="browse('')" title="所有授权目录">
            <FolderOpen /></button
          ><button class="truncate" :title="folder" @click="browse('')">
            {{ folder ? base(folder) : '已授权目录' }}
          </button>
          <div class="grow"></div>
          <button
            v-if="folder"
            title="返回上级"
            @click="browse(root === folder ? '' : parent(folder))"
          >
            <ArrowUp />
          </button>
        </div>
        <div class="filter">
          <Search /><input v-model="filter" placeholder="筛选文件" />
        </div>
        <div class="files">
          <template v-if="!folder"
            ><button
              v-for="p in roots.filter((x) => x.includes(filter))"
              class="item"
              @click="browse(p)"
              @contextmenu="menu($event, p)"
              :title="p"
            >
              <Folder class="folder" /><span>{{ base(p) }}</span
              ><ChevronRight /></button
          ></template>
          <template v-else
            ><button
              v-for="r in list"
              :key="r.name"
              class="item"
              :class="{ selected: active?.path === folder + '/' + r.name }"
              @click="
                r.dir
                  ? browse(folder + '/' + r.name)
                  : openFile(folder + '/' + r.name)
              "
              @contextmenu="
                menu(
                  $event,
                  r.dir ? folder + '/' + r.name : folder,
                  r.dir ? '' : folder + '/' + r.name,
                )
              "
              :title="r.name"
            >
              <Folder v-if="r.dir" class="folder" /><component
                v-else
                :is="icon(r.name)"
                :class="detect(r.name)"
              /><span>{{ r.name }}</span>
            </button></template
          >
          <p v-if="!folder && !roots.length" class="empty">
            选择一个文件夹，即可在这里浏览和新建文件。
          </p>
          <p v-if="folder && !list.length && !busy" class="empty">
            {{ filter ? '没有匹配的文件' : '文件夹为空，右键新建文件' }}
          </p>
        </div>
        <button class="adddir" @click="choose(true)">
          <FolderPlus />选择目录
        </button>
      </aside>
      <main>
        <div class="tabs" v-if="tabs.length">
          <button
            v-for="t in tabs"
            :key="t.id"
            :title="t.path"
            :class="{ active: t === active }"
            @click="switchTab(t)"
          >
            <component :is="icon(t.name)" :class="detect(t.name)" />{{ t.name
            }}<span v-if="t.dirty" class="dot"></span
            ><X @click.stop="removeTab(t)" /></button
          ><button title="新标签" @click="promptFile()"><Plus /></button>
        </div>
        <div v-if="active" class="tools">
          <div class="segments">
            <button :class="{ on: !active.plain }" @click="plain(false)">
              <Code2 />代码</button
            ><button :class="{ on: active.plain }" @click="plain(true)">
              <AlignLeft />纯文本
            </button>
          </div>
          <select v-if="!active.plain" v-model="active.lang" aria-label="语言">
            <option v-for="(_, k) in languages" :value="k">
              {{ k === 'Text' ? '无高亮' : k }}
            </option>
          </select>
          <div class="grow"></div>
          <button
            v-if="
              !active.plain && ['JSON', 'YAML', 'JSONC'].includes(active.lang)
            "
            @click="format()"
            title="格式化"
          >
            <Braces /><span>格式化</span>
          </button>
          <button
            v-if="!active.plain && active.lang === 'Markdown'"
            @click="active.preview = !active.preview"
            :class="{ on: active.preview }"
          >
            <Columns2 />预览
          </button>
          <button title="查找和替换" @click="search(view())"><Search /></button>
          <button title="自动换行" @click="wrap = !wrap" :class="{ on: wrap }">
            <WrapText />
          </button>
          <button title="更多" @click.stop="more = !more"><Ellipsis /></button>
          <div class="popup options" v-if="more" @click.stop>
            <button @click="promptFile(folder, true)"><SaveAll />另存为</button>
            <button
              @click="
                undo(view());
                closeMenu();
              "
            >
              <Undo2 />撤销</button
            ><button
              @click="
                redo(view());
                closeMenu();
              "
            >
              <Redo2 />重做
            </button>
            <button
              @click="
                jump(view());
                closeMenu();
              "
            >
              <ArrowRight />跳转到行
            </button>
            <button
              v-if="active.lang === 'JSON'"
              @click="
                format(true);
                closeMenu();
              "
            >
              <ChevronsLeftRight />压缩 JSON
            </button>
            <label
              >字号<input
                type="range"
                v-model.number="size"
                min="11"
                max="24"
              />{{ size }}</label
            >
            <label
              >缩进<select v-model.number="active.indent">
                <option :value="2">2 空格</option>
                <option :value="4">4 空格</option>
              </select></label
            >
          </div>
        </div>
        <div class="writing" v-show="active">
          <div
            ref="area"
            class="editor"
            :class="{ plain: active?.plain }"
          ></div>
          <article v-if="active?.preview" v-html="preview"></article>
        </div>
        <div class="welcome" v-if="!active" @contextmenu="menu($event)">
          <div class="intro">
            <div class="eyebrow">
              <span></span> INKPAD &nbsp; / &nbsp; fnOS
              <a href="https://github.com/steven754/inkpad-fnos"
                 target="_blank" rel="noopener noreferrer">开发者 steven754 ↗</a>
            </div>
            <h1>从一个文件开始</h1>
            <p>打开 NAS 中的文本，或选择模板在授权目录内新建。</p>
            <div class="actions">
              <button class="primary" @click="promptFile()">
                <Plus />新建文件</button
              ><button class="outline" @click="choose(false)">
                <FolderOpen />打开文件
              </button>
            </div>
            <section class="extension" aria-label="文件管理器右键扩展">
              <Puzzle aria-hidden="true" />
              <div>
                <strong>在飞牛文件管理器里右键新建文件</strong>
                <p>电脑端 Chrome 需安装扩展。只在墨页内新建或编辑文件可跳过。</p>
                <details>
                  <summary>安装说明</summary>
                  <ol>
                    <li>将 ZIP 解压到固定文件夹，保留解压后的文件。</li>
                    <li>在 Chrome 地址栏输入 <code>chrome://extensions/</code>，开启「开发者模式」。</li>
                    <li>点「加载已解压的扩展程序」，选择含 <code>manifest.json</code> 的文件夹。</li>
                    <li>扩展会申请所有网站访问权限，以支持不同的飞牛地址。确认权限后刷新飞牛网页，在文件夹空白处右键，选择「新建文件」。</li>
                  </ol>
                </details>
              </div>
              <a
                href="https://github.com/steven754/inkpad-fnos/releases/download/v1.1.0/inkpad-menu-1.1.5.zip"
                target="_blank"
                rel="noopener noreferrer"
                title="从 GitHub 下载 inkpad-menu-1.1.5.zip"
              ><FileDown aria-hidden="true" />下载扩展 1.1.5</a>
            </section>
            <h4>常用模板</h4>
            <div class="templates">
              <button
                v-for="(s, i) in samples.slice(1, 7)"
                @click="promptFile(folder, false, i + 1)"
              >
                <component :is="icon(s[1])" :class="detect(s[1])" />
                <div>
                  <b>{{ s[0] }}</b><small>{{ s[1] }}</small>
                </div>
                <ChevronRight class="chev" />
              </button>
            </div>
          </div>
        </div>
        <footer v-if="active">
          <button
            v-if="!active.plain && active.checks.length"
            class="warning"
            :title="active.checks[0].message"
            @click="
              view().dispatch({
                selection: {
                  anchor: Math.min(active.text.length, active.checks[0].from),
                },
                scrollIntoView: true,
              });
              view().focus();
            "
          >
            <AlertTriangle />{{ active.checks.length }} 处错误
          </button>
          <span v-else>{{
            active.writable ? (active.dirty ? '未保存' : '已保存') : '只读'
          }}</span>
          <span class="truncate" :title="active.path">{{ active.path }}</span>
          <div class="grow"></div>
          <button @click="jump(view())">
            行 {{ active.line }}，列 {{ active.col }}
          </button>
          <span>UTF-8{{ active.bom ? ' BOM' : '' }}</span>
          <span>{{
            active.eol === '\r\n' ? 'CRLF' : active.eol === '\r' ? 'CR' : 'LF'
          }}</span><span>{{ active.bytes }} B</span>
        </footer>
      </main>
    </div>
    <div
      v-if="ctx"
      class="popup context"
      :style="{ left: ctx.x + 'px', top: ctx.y + 'px' }"
    >
      <button v-if="ctx.file" @click="openFile(ctx.file)">
        <FileText />打开文件
      </button>
      <button @click="promptFile(ctx.target)"><FilePlus2 />新建文件</button>
      <button @click="promptFile(ctx.target, false, 2)">
        <FileCog />新建 YAML
      </button>
      <button @click="promptFile(ctx.target, false, 3)">
        <FileJson />新建 JSON
      </button>
    </div>
    <div class="shade" v-if="dialog" @click.self="dialog = ''">
      <div class="modal" v-if="dialog === 'keys'">
        <h2>快捷键</h2>
        <p
          v-for="s in [
            '保存　⌘ / Ctrl + S',
            '另存为　⌘ / Ctrl + Shift + S',
            '查找与替换　⌘ / Ctrl + F',
            '撤销　⌘ / Ctrl + Z',
            '代码缩进　Tab / Shift + Tab',
          ]"
        >
          {{ s }}
        </p>
        <button class="primary" @click="dialog = ''">关闭</button>
      </div>
      <form class="modal" v-else @submit.prevent="create">
        <div class="row">
          <h2>{{ form.copy ? '另存为' : '新建文件' }}</h2>
          <div class="grow"></div>
          <button type="button" @click="dialog = ''"><X /></button>
        </div>
        <label>保存位置</label>
        <div class="row">
          <span
            v-if="form.external && form.dir"
            class="destination"
            :title="form.dir"
            >{{ form.dir }}</span
          >
          <select v-else v-model="form.dir" :disabled="saving">
            <option value="" disabled>选择已授权目录</option>
            <option
              v-for="p in new Set([...roots, ...(form.dir ? [form.dir] : [])])"
            >
              {{ p }}
            </option>
          </select>
          <button
            class="outline"
            type="button"
            @click="
              async () => {
                const p = await choose(true);
                if (p) form.dir = p;
              }
            "
          >
            <FolderOpen />{{ form.external && form.dir ? '更改' : '浏览' }}
          </button>
        </div>
        <p v-if="needsGrant" class="hint">
          首次写入时，飞牛会请你确认此目录的权限。
        </p>
        <p v-else-if="form.external && !form.dir" class="hint">
          未能识别唯一的目录，请点浏览选择保存位置。
        </p>
        <label>文件名</label
        ><input
          ref="filename"
          v-model="form.name"
          placeholder="例如 docker-compose.yml 或 .env"
          autocomplete="off"
          required
        />
        <p class="hint">允许任意后缀或无后缀 · {{ kind(form.name) }}模式</p>
        <template v-if="!form.copy"
          ><label>初始内容</label>
          <select
            v-model.number="form.index"
            @change="form.name = form.name || samples[form.index][1]"
          >
            <option v-for="(s, i) in samples" :value="i">{{ s[0] }}</option>
          </select></template
        >
        <div class="row end">
          <button type="button" @click="dialog = ''">取消</button
          ><button class="primary" :disabled="saving">
            {{
              needsGrant ? '授权并创建' : form.copy ? '保存副本' : '创建并打开'
            }}
          </button>
        </div>
      </form>
    </div>
    <div
      v-if="err || toast"
      role="status"
      class="notice"
      :class="{ error: err }"
      @click="err = toast = ''"
    >
      <AlertTriangle v-if="err" /><Check v-else />{{ err || toast }}<X />
    </div>
  </div>
</template>
