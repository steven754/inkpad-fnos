;(() => {
  if (globalThis.inkpadMenu) return
  globalThis.inkpadMenu = true
  const visible = (e) => !!e.getClientRects().length
  const findText = (s, root = document) =>
    [...root.querySelectorAll('span,div,p,button,li')].find(
      (e) => !e.childElementCount && visible(e) && e.textContent.trim() === s,
    )
  function inkFrame() {
    return [...document.querySelectorAll('iframe[src]')].find((e) => {
      const u = new URL(e.src, location.href)
      return (
        u.origin === location.origin && /^\/app\/inkpad\/?$/.test(u.pathname)
      )
    })
  }
  function open(folder) {
    const post = () =>
      inkFrame()?.contentWindow?.postMessage(
        { type: 'inkpad:new', folder },
        location.origin,
      )
    const app =
      [...document.querySelectorAll('.line-clamp-2')].find(
        (e) => e.textContent.trim() === '墨页编辑器',
      ) || findText('墨页编辑器')
    if (!app && !inkFrame())
      return alert('请先从飞牛桌面打开墨页编辑器，再右键新建。')
    const exists = inkFrame()
    app?.click()
    if (exists) return setTimeout(post, 250)
    const ready = (e) => {
      if (
        e.origin === location.origin &&
        e.source === inkFrame()?.contentWindow &&
        e.data?.type === 'inkpad:ready'
      ) {
        window.removeEventListener('message', ready)
        clearTimeout(timer)
        post()
      }
    }
    window.addEventListener('message', ready)
    const timer = setTimeout(() => {
      window.removeEventListener('message', ready)
      if (inkFrame()) post()
      else alert('请打开墨页编辑器后重试。')
    }, 8000)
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
    if (
      !view &&
      !document.querySelector(
        '.trim-os__file-manager--table,.trim-os__file-view-table',
      )
    )
      return null
    if (!view) return ''
    const dirs = new Set(
      [...view.querySelectorAll(rowSelector + '[data-path]')].map((x) =>
        clean(x.dataset.path).split('/').slice(0, -1).join('/'),
      ),
    )
    if (dirs.size) return dirs.size === 1 ? [...dirs][0] : ''
    const pane = target.closest(
      '.trim-os__drag-and-drop--receiver:not(.trim-os__file-manager--item)',
    )
    const path = hints.get(pane)
    if (
      path &&
      pane?.parentElement &&
      findText(path.split('/').pop(), pane.parentElement)
    )
      return path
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
  // Remember folder navigation only within its own file view, including entry into an empty folder.
  const hints = new WeakMap()
  document.addEventListener(
    'dblclick',
    (e) => {
      if (!enabled || !(e.target instanceof Element)) return
      const directory = e.target.closest(
        '.trim-os__file-manager--dir[data-path]',
      )
      const view = directory?.closest(
        '.trim-os__drag-and-drop--receiver:not(.trim-os__file-manager--item)',
      )
      if (view) hints.set(view, clean(directory.dataset.path))
    },
    true,
  )
  let enabled = false,
    epoch = 0
  const update = (sites) => {
    enabled = Boolean(sites?.[location.origin])
    if (!enabled)
      document.querySelectorAll('[data-inkpad-new]').forEach((e) => e.remove())
  }
  if (globalThis.inkpadOrigin) {
    enabled = location.origin === globalThis.inkpadOrigin
  } else {
    chrome.storage.local.get('sites').then(({ sites }) => update(sites))
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.sites) update(changes.sites.newValue)
    })
  }
  document.addEventListener(
    'contextmenu',
    (event) => {
      const seq = ++epoch
      if (!enabled || !(event.target instanceof Element)) return
      const directory = directoryFor(event.target)
      const isRow = !!event.target.closest(rowSelector)
      document.querySelectorAll('[data-inkpad-new]').forEach((e) => e.remove())
      if (directory === null) return
      function attach(n) {
        if (!enabled || seq !== epoch) return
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
        btn.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            btn.click()
          }
        })
        btn.addEventListener('mousedown', (e) => e.stopPropagation())
        btn.addEventListener('click', (e) => {
          e.preventDefault()
          e.stopPropagation()
          document.body.dispatchEvent(
            new MouseEvent('mousedown', { bubbles: true }),
          )
          document.body.click()
          btn.remove()
          open(directory)
        })
        if (anchor) anchor.after(btn)
        else menu.prepend(btn)
      }
      setTimeout(() => attach(0), 70)
    },
    true,
  )
})()
