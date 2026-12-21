const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
;(async () => {
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    const p = await browser.newPage()
    p.setDefaultTimeout(4000)
    let roots = ['/vol2/demo'],
      writes = []
    await p.route('**/*', (r) => {
      if (new URL(r.request().url()).pathname === '/app/inkpad/api') {
        const body = r.request().postDataJSON()
        if (body.op === 'roots') return r.fulfill({ json: roots })
        assert.equal(body.op, 'create')
        writes.push(body)
        if (body.path.endsWith('duplicate'))
          return r.fulfill({ status: 422, json: { error: '文件已存在' } })
        return r.fulfill({ json: { version: 'ok' } })
      }
      return r.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: '<body></body>',
      })
    })
    await p.goto('https://fnos.test/')
    await p.setContent(`<main class="trim-os__file-manager--table" style="height:300px">
   <div class="trim-os__file-manager--item trim-os__file-manager--dir" data-path="vol2/demo/docs">docs</div>
   <div class="trim-os__file-manager--item" data-path="vol2/demo/notes.md">notes.md</div></main>
   <div class="shadow-dropdown"></div>
`)
    await p.evaluate(() => {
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
      window.open = (url) => {
        window.authUrl = url
        return { closed: true }
      }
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
    const dialog = p.getByRole('dialog', { name: '新建文件' })
    await dialog.waitFor()
    assert.match(await dialog.innerText(), /保存到.*vol2\/demo/)
    assert.equal(await p.locator('iframe').count(), 0)
    assert.equal(await dialog.locator('select:visible').count(), 1)
    const field = dialog.locator('input')
    const submit = dialog.locator('button.primary')
    await field.fill('duplicate')
    await submit.click()
    await dialog.getByText('文件已存在').waitFor()
    await field.fill('a.custom')
    await submit.click()
    await dialog.waitFor({ state: 'hidden' })
    assert.deepEqual(writes.pop(), {
      op: 'create',
      path: '/vol2/demo/a.custom',
      content: '',
    })
    assert.equal(await p.locator('iframe').count(), 0)
    assert.equal(p.url(), 'https://fnos.test/')
    roots = ['/vol1/different']
    await blank()
    await button.click()
    await dialog.getByText('授权并创建').waitFor()
    await field.fill('test.json')
    await dialog.locator('select:visible').selectOption('2')
    await submit.click()
    await dialog.getByText('未授予目录权限，文件尚未创建').waitFor()
    const auth = new URL(await p.evaluate(() => window.authUrl))
    assert.equal(auth.pathname, '/app-auth/authorize-user-file')
    assert.equal(auth.searchParams.get('path'), '/vol2/demo')
    assert.equal(writes.length, 1)
    roots = ['/vol2/demo']
    await submit.click()
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(writes.at(-1).path, '/vol2/demo/test.json')
    assert.equal(JSON.parse(writes.at(-1).content).enabled, true)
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
    await p.evaluate(
      () => (document.querySelector('main').className = 'unrelated'),
    )
    await blank()
    await p.waitForTimeout(150)
    assert.equal(await button.count(), 0)
    await p.setContent(`
      <section><article><header><span>home</span><input placeholder="搜索"></header>
        <div class="trim-os__drag-and-drop--receiver">
          <div class="trim-os__file-manager--item trim-os__file-manager--dir" data-path="vol2/demo/empty">empty</div>
        </div>
      </article></section>
      <section><article><header><span>empty</span><input placeholder="搜索"></header>
        <main class="trim-os__drag-and-drop--receiver" style="height:120px"></main>
      </article></section>
      <div class="shadow-dropdown"><div class="my-super-tight"><span>新建文件夹</span></div></div>`)
    await p.addScriptTag({ path: 'extension/menu.js' })
    await p.locator('[data-path]').dblclick()
    await p.evaluate(() => {
      document.querySelector('header span').textContent = 'empty'
      const article = document.querySelector('article')
      article.replaceWith(article.cloneNode(true))
      document.querySelector('article > div').outerHTML =
        '<main class="trim-os__drag-and-drop--receiver" style="height:120px"></main>'
    })
    const emptyMenu = async (i, path) => {
      await p.locator('main').nth(i).click({ button: 'right' })
      await button.waitFor()
      assert.match(await button.getAttribute('title'), path)
    }
    await emptyMenu(0, new RegExp('^/vol2/demo/empty$'))
    await emptyMenu(1, /选择保存目录/)
    await p.locator('header span').first().click()
    await emptyMenu(0, /选择保存目录/)
    for (const root of [
      'http://192.0.2.25:5666',
      'https://nas.local:8443',
      'https://nas.example.org',
      'http://[2001:db8::1]:8080',
    ]) {
      await p.goto(root + '/')
      await p.setContent(
        '<main class="trim-os__file-manager--table" style="height:300px"><div class="trim-os__file-manager--item" data-path="vol2/demo/a"></div></main><div class="shadow-dropdown"><div class="my-super-tight"><span>新建文件夹</span></div></div>',
      )
      await p.addScriptTag({ path: 'extension/menu.js' })
      await blank()
      await button.waitFor()
      assert.equal(await button.getAttribute('title'), '/vol2/demo')
    }
    console.log('menu: PASS')
  } finally {
    await browser.close()
  }
})()
