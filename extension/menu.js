;(() => {
  if (window.top !== window) return
  const visible = (e) => !!e.getClientRects().length
  const findText = (s, root = document) =>
    [...root.querySelectorAll('span,div,p,button,li')].find(
      (e) => !e.childElementCount && visible(e) && e.textContent.trim() === s,
    )
  const templates = [
    ['空白文件', '', ''],
    ['YAML', 'config.yaml', 'app:\n  name: demo\n  enabled: true\n'],
    ['JSON', 'config.json', '{\n  "name": "demo",\n  "enabled": true\n}\n'],
    [
      'Docker Compose',
      'compose.yaml',
      'services:\n  web:\n    image: nginx:alpine\n',
    ],
    ['Markdown', 'README.md', '# 标题\n'],
    ['环境变量', '.env', 'APP_ENV=development\n'],
    ['Shell', 'script.sh', '#!/bin/sh\nset -eu\n'],
  ]
  const covered = (roots, p) =>
    roots.some((r) => p === r || p.startsWith(r + '/'))
  async function api(op, extra = {}) {
    const res = await fetch('/app/inkpad/api', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Inkpad': '1' },
      body: JSON.stringify({ op, ...extra }),
    })
    const data = await res.json().catch(() => null)
    if (!res.ok || !data)
      throw Error(data?.error || '请确认墨页已启动并重新登录飞牛')
    return data
  }
  // Use the same standalone authorization route as the fnOS web SDK.
  // Never take a grant from URL parameters or messages. Recheck the server's user ACL list.
  async function grant(folder, pick = false) {
    const state = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('')
    const url = new URL(
      '/app-auth/' + (pick ? 'pick-user-file' : 'authorize-user-file'),
      location.origin,
    )
    url.search = new URLSearchParams({
      appName: 'inkpad',
      state,
      ...(pick ? { directory: 'true' } : { path: folder }),
    })
    const popup = window.open(url.href, '_blank', 'popup,width=750,height=630')
    if (!popup) throw Error('授权窗口被浏览器拦截，请允许本站弹窗后重试')
    try {
      for (let n = 0; n < 120; n++) {
        await new Promise((r) => setTimeout(r, 1000))
        const roots = await api('roots')
        if (!pick && covered(roots, folder)) return roots
        if (popup.closed) return roots
      }
      throw Error('等待授权超时，请重试')
    } finally {
      if (!popup.closed) popup.close()
    }
  }
  function element(tag, props = {}, text) {
    const el = document.createElement(tag)
    Object.assign(el, props)
    if (text) el.textContent = text
    return el
  }
  function open(folder) {
    if (document.querySelector('[data-inkpad-dialog]')) return
    const host = element('div')
    host.dataset.inkpadDialog = '1'
    const shadow = host.attachShadow({ mode: 'open' })
    const css = element(
      'style',
      {},
      `
      *{box-sizing:border-box}dialog{--accent:#265fdb;--line:#d9e0eb;--sub:#64758f;--field:#f7f9fc;
        font:14px/1.5 system-ui,sans-serif;color:#1e2f47; background:white;border:1px solid var(--line);
        padding:22px 24px;width:min(446px,94vw);max-height:92vh;border-radius:16px;margin:auto;
        box-shadow:0 20px 60px #16203a38;text-align:left}
      dialog::backdrop{background:#15243b42}
      header,footer{display:flex;align-items:center;gap:10px}
      header{justify-content:space-between;font-size:18px;font-weight:650;margin-bottom:16px}
      footer{justify-content:flex-end;margin-top:22px}
      button,input,select{font:inherit;border:0;border-radius:7px;color:inherit}
      button{cursor:pointer;background:none;padding:7px 13px}
      button:hover{background:var(--field)}button:disabled{opacity:.55;cursor:wait}
      header button{font-size:21px;line-height:1;padding:4px 8px}
      button.primary{color:#fff;background:var(--accent);font-weight:550}
      input,select{display:block;border:1px solid var(--line);padding:9px 11px;width:100%;margin-top:6px;background:var(--field)}
      input:focus,select:focus{outline:2px solid var(--accent);outline-offset:1px}
      label{display:block;margin:14px 0 0;font-weight:500}
      small,.path{display:block;font-size:13px;color:var(--sub);overflow-wrap:anywhere;margin-top:6px}
      .path{margin-bottom:12px;max-height:5em;overflow:auto}
      .error{color:#dd4a43}
      @media(prefers-color-scheme:dark){dialog{background:#222a37;color:#ebf1fb;--sub:#b2bfd4;--field:#19212d;--line:#445067}option{color:inherit}}
    `,
    )
    const dialog = element('dialog')
    dialog.setAttribute('aria-label', '新建文件')
    const form = element('form')
    const header = element('header', {}, '新建文件')
    const x = element('button', { type: 'button', title: '关闭' }, '×')
    header.append(x)
    const path = element(
      'div',
      { className: 'path' },
      folder ? '保存到　' + folder : '未识别到唯一目录，请选择保存位置',
    )
    const choices = element('select', { hidden: !!folder })
    choices.style.display = folder ? 'none' : 'block'
    const name = element('input', {
      required: true,
      autocomplete: 'off',
      placeholder: '例如 docker-compose.yml 或 .env',
    })
    const label = element('label', {}, '文件名')
    label.append(name)
    const help = element('small', {}, '支持任意后缀或无后缀')
    const type = element('label', {}, '初始内容')
    const template = element('select')
    templates.forEach(([title], i) =>
      template.add(new Option(title, String(i))),
    )
    type.append(template)
    let previous = ''
    template.onchange = () => {
      const example = templates[template.selectedIndex][1]
      if (!name.value || name.value === previous) name.value = example
      previous = example
      name.focus()
    }
    const status = element('small')
    status.setAttribute('role', 'status')
    const footer = element('footer')
    const cancel = element('button', { type: 'button' }, '取消')
    const create = element(
      'button',
      { type: 'submit', className: 'primary', disabled: true },
      '创建',
    )
    footer.append(cancel, create)
    form.append(header, path, choices, label, help, type, status, footer)
    dialog.append(form)
    shadow.append(css, dialog)
    document.body.append(host)
    dialog.showModal()
    name.focus()
    let roots = [],
      busy = false
    dialog.oncancel = (e) => {
      if (busy) e.preventDefault()
    }
    dialog.onclose = () => host.remove()
    x.onclick = cancel.onclick = () => {
      if (!busy) dialog.close()
    }
    dialog.addEventListener('keydown', (e) => e.stopPropagation())
    function render() {
      create.disabled = busy || !folder
      const first = folder && !covered(roots, folder)
      status.className = ''
      status.textContent = first
        ? '首次在此目录创建文件时，需要飞牛确认授权。'
        : ''
      create.textContent = first ? '授权并创建' : '创建'
    }
    function error(e) {
      status.className = 'error'
      status.textContent = e.message || '操作失败，请重试'
    }
    function setChoices() {
      choices.replaceChildren(new Option('请选择目录', ''))
      for (const dir of roots) choices.add(new Option(dir, dir))
      choices.add(new Option('授权其他目录…', 'pick'))
    }
    choices.onchange = async () => {
      folder = choices.value
      if (folder === 'pick') {
        folder = ''
        const old = roots
        try {
          roots = await grant('', true)
          setChoices()
          const added = roots.filter((r) => !old.includes(r))
          if (added.length === 1) choices.value = folder = added[0]
        } catch (e) {
          choices.value = ''
          render()
          error(e)
          return
        }
      }
      render()
    }
    api('roots')
      .then((data) => {
        roots = data
        if (!folder) setChoices()
        render()
      })
      .catch(error)
    form.onsubmit = async (e) => {
      e.preventDefault()
      if (!e.isTrusted || busy || !folder || create.disabled) return
      const file = name.value
      if (
        !file.trim() ||
        file === '.' ||
        file === '..' ||
        /[\/\x00-\x1f]/.test(file) ||
        new TextEncoder().encode(file).length > 255
      )
        return error(Error('文件名不能包含斜杠、控制字符或超过 255 字节'))
      const full = folder + '/' + file
      function lock(on) {
        busy = on
        for (const el of [create, cancel, x, name, template, choices])
          el.disabled = on
      }
      lock(true)
      try {
        if (!covered(roots, folder)) {
          status.textContent = '请在飞牛窗口确认当前目录的访问权限…'
          roots = await grant(folder)
          if (!covered(roots, folder))
            throw Error('未授予目录权限，文件尚未创建')
        }
        status.textContent = '正在创建…'
        await api('create', {
          path: full,
          content: templates[template.selectedIndex][2],
        })
        dialog.close()
        const toast = element('div')
        toast.style.cssText =
          'position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:2147483647;color:#183155;background:white;border-radius:10px;padding:12px 20px;font:14px system-ui;box-shadow:0 4px 24px #172a4433;max-width:85vw;overflow-wrap:anywhere'
        const edit = element(
          'a',
          {
            href: '/app/inkpad?' + new URLSearchParams({ path: full }),
            target: '_blank',
            rel: 'noopener',
          },
          '打开编辑',
        )
        edit.style.cssText = 'color:#265fdb;white-space:nowrap;margin-left:14px'
        toast.setAttribute('role', 'status')
        toast.append('已创建 ' + file, edit)
        document.body.append(toast)
        setTimeout(() => toast.remove(), 5000)
      } catch (e) {
        lock(false)
        render()
        error(e)
        name.focus()
      }
    }
  }
  const rowSelector = '.trim-os__file-manager--item'
  function directoryFor(target) {
    const row = target.closest(rowSelector)
    if (row) {
      if (!row.matches('.trim-os__file-manager--dir')) return null
      return clean(row.dataset.path)
    }
    const view = target.closest(
      '.trim-os__file-manager--table,.trim-os__file-view-table,.trim-os__file-manager--grid,.trim-os__drag-and-drop--receiver',
    )
    if (!view) return null
    const dirs = new Set(
      [...view.querySelectorAll(rowSelector + '[data-path]')].map((x) =>
        clean(x.dataset.path).split('/').slice(0, -1).join('/'),
      ),
    )
    if (dirs.size) return dirs.size === 1 ? [...dirs][0] : ''
    // fnOS can replace both the drop receiver and its toolbar on navigation.
    // Match only a shared ancestor containing a single file view, and require
    // the newly visible directory name in the header of that same view.
    for (const pane of filePanes(target)) {
      const hint = hints.get(pane)
      if (!hint || !hint.active) continue
      const crumb = folderLabel(pane, hint.path, target)
      if (!crumb || (hint.crumb && crumb !== hint.crumb)) continue
      hint.crumb = crumb
      return hint.path
    }
    return ''
  }
  function clean(p) {
    if (
      !p ||
      !/^\/?vol\d+\//.test(p) ||
      p.split('/').some((c) => c === '.' || c === '..')
    )
      return ''
    return p.startsWith('/') ? p : '/' + p
  }
  function* filePanes(el) {
    let count = 0
    for (
      let p = el.parentElement;
      p && p !== document.body;
      p = p.parentElement
    ) {
      const fields = p.querySelectorAll(
        'input[placeholder*="搜索"],input[placeholder*="Search"],input[aria-label="搜索"],input[aria-label="Search"]',
      )
      const tools =
        fields.length ||
        [...p.querySelectorAll('button')].filter(
          (b) =>
            /^(新建文件夹|New folder)$/i.test(b.textContent.trim()) &&
            !b.closest('.trim-os__drag-and-drop--receiver'),
        ).length
      if (tools > 1) return
      if (tools === 1) {
        yield p
        if (++count === 5) return
      }
    }
  }
  function folderLabel(pane, path, target) {
    const leaf = path.split('/').pop()
    const walker = document.createTreeWalker(pane, NodeFilter.SHOW_TEXT)
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      if (t.textContent.trim() !== leaf) continue
      const el = t.parentElement
      if (!el || el.closest(rowSelector + ',.shadow-dropdown') || !visible(el))
        continue
      if (el.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING)
        return el
    }
    return null
  }
  const hints = new WeakMap()
  function rememberFolder(e) {
    if (!e.isTrusted || e.button !== 0 || !(e.target instanceof Element)) return
    const directory = e.target.closest('.trim-os__file-manager--dir[data-path]')
    if (directory) {
      const path = clean(directory.dataset.path)
      const hint = { path, active: true }
      for (const pane of filePanes(directory)) {
        const previous = hints.get(pane)
        if (previous) previous.active = false
        if (path && !folderLabel(pane, path, directory)) hints.set(pane, hint)
      }
      return
    }
    if (e.target.closest('.shadow-dropdown,[data-inkpad-dialog]')) return
    for (let el = e.target; el; el = el.parentElement) {
      const hint = hints.get(el)
      if (!hint) continue
      if (!e.target.closest('.trim-os__drag-and-drop--receiver'))
        hint.active = false
      break
    }
  }
  // Some desktop configurations open on a single click and remove the row
  // before a dblclick can reach document.
  document.addEventListener('pointerdown', rememberFolder, true)
  document.addEventListener('click', rememberFolder, true)
  let epoch = 0
  document.addEventListener(
    'contextmenu',
    (event) => {
      const seq = ++epoch
      if (!event.isTrusted || !(event.target instanceof Element)) return
      if (
        !event.target.closest(
          '.trim-os__file-manager--item,.trim-os__file-manager--table,.trim-os__file-view-table,.trim-os__file-manager--grid,.trim-os__drag-and-drop--receiver',
        )
      )
        return
      const directory = directoryFor(event.target)
      const isRow = !!event.target.closest(rowSelector)
      document.querySelectorAll('[data-inkpad-new]').forEach((e) => e.remove())
      if (directory === null) return
      function attach(n) {
        if (seq !== epoch) return
        const menu = [...document.querySelectorAll('.shadow-dropdown')]
          .reverse()
          .find(
            (el) =>
              visible(el) &&
              (isRow ? /重命名|Rename/i : /新建文件夹|New folder/i).test(
                el.innerText,
              ),
          )
        if (!menu) {
          if (n < 12) setTimeout(() => attach(n + 1), 35)
          return
        }
        if (isRow && /打开方式|Open with/i.test(menu.innerText)) return
        const anchor = (
          isRow
            ? findText('重命名', menu) || findText('Rename', menu)
            : findText('新建文件夹', menu) || findText('New folder', menu)
        )?.closest('.my-super-tight')
        // Reuse only the layout of the live menu. No system handlers or file operations are copied.
        const btn = anchor
          ? anchor.cloneNode(false)
          : document.createElement('div')
        btn.setAttribute('role', 'menuitem')
        btn.tabIndex = 0
        btn.dataset.inkpadNew = '1'
        btn.title = directory || '在墨页中选择保存目录'
        if (!anchor) btn.style.cssText = 'padding:8px 16px;cursor:pointer'
        const item = document.createElement('span')
        item.style.cssText =
          'display:flex;align-items:center;font-size:14px;line-height:20px;gap:8px'
        const ns = 'http://www.w3.org/2000/svg'
        const icon = document.createElementNS(ns, 'svg')
        for (const [key, value] of Object.entries({
          width: 16,
          height: 16,
          viewBox: '0 0 24 24',
          stroke: 'currentColor',
          'stroke-width': 2,
          'stroke-linejoin': 'round',
          'stroke-linecap': 'round',
          fill: 'none',
        }))
          icon.setAttribute(key, value)
        const shape = document.createElementNS(ns, 'path')
        shape.setAttribute(
          'd',
          'M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Zm0 0v7h7M9 15h6m-3-3v6',
        )
        icon.append(shape)
        item.append(icon, '新建文件')
        btn.append(item)
        btn.addEventListener('mousedown', (e) => e.stopPropagation())
        function activate(e) {
          if (!e.isTrusted) return
          e.preventDefault()
          e.stopPropagation()
          document.body.dispatchEvent(
            new MouseEvent('mousedown', { bubbles: true }),
          )
          document.body.click()
          btn.remove()
          open(directory)
        }
        btn.addEventListener('click', activate)
        btn.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') activate(e)
        })
        if (anchor) anchor.after(btn)
        else menu.prepend(btn)
      }
      setTimeout(() => attach(0), 70)
    },
    true,
  )
})()
