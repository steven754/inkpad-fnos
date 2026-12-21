const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
;(async () => {
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    const p = await browser.newPage()
    p.setDefaultTimeout(4000)
    await p.route('**/*', (r) =>
      r.fulfill({ contentType: 'text/html', body: '<body></body>' }),
    )
    await p.goto('https://fnos.test/')
    await p.setContent(`<main class="trim-os__file-manager--table" style="height:300px">
   <div class="trim-os__file-manager--item trim-os__file-manager--dir" data-path="vol2/demo/docs">docs</div>
   <div class="trim-os__file-manager--item" data-path="vol2/demo/notes.md">notes.md</div></main>
   <div class="shadow-dropdown"></div>
   <iframe src="/app/inkpad"></iframe>`)
    await p.evaluate(() => {
      window.chrome.storage = {
        local: { get: async () => ({ sites: { [location.origin]: true } }) },
        onChanged: { addListener: (f) => (window.change = f) },
      }
      document.addEventListener('contextmenu', (e) => {
        e.preventDefault()
        const menu = document.querySelector('.shadow-dropdown')
        const items = e.target.matches('main')
          ? ['刷新', '新建文件夹', '上传文件夹']
          : ['打开', '重命名']
        menu.innerHTML = items
          .map(
            (t) => '<div class="my-super-tight"><span>' + t + '</span></div>',
          )
          .join('')
      })
      document
        .querySelector('iframe')
        .contentWindow.addEventListener(
          'message',
          (e) => (window.result = e.data),
        )
    })
    await p.addScriptTag({ path: 'extension/menu.js' })
    const blank = () =>
      p.locator('main').click({ button: 'right', position: { x: 45, y: 104 } })
    const button = p.locator('[data-inkpad-new]')
    await blank()
    await button.waitFor()
    assert.deepEqual(
      await p.locator('.shadow-dropdown > div').allTextContents(),
      ['刷新', '新建文件夹', '新建文件', '上传文件夹'],
    )
    await button.click()
    await p.waitForFunction(() => window.result)
    assert.deepEqual(await p.evaluate(() => window.result), {
      type: 'inkpad:new',
      folder: '/vol2/demo',
    })
    await p.getByText('docs', { exact: true }).click({ button: 'right' })
    await button.waitFor()
    assert.equal(await button.getAttribute('title'), '/vol2/demo/docs')
    await p.getByText('notes.md', { exact: true }).click({ button: 'right' })
    await p.waitForTimeout(150)
    assert.equal(await button.count(), 0)
    await p.evaluate(() => document.querySelector('main').replaceChildren())
    await blank()
    await button.waitFor()
    assert.match(await button.getAttribute('title'), /选择保存目录/)
    await p.evaluate(() => window.change({ sites: { newValue: {} } }, 'local'))
    await blank()
    await p.waitForTimeout(150)
    assert.equal(await button.count(), 0)
    console.log('menu: PASS')
  } finally {
    await browser.close()
  }
})()
