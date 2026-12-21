const { chromium } = require('playwright-core'),
  path = require('node:path'),
  assert = require('node:assert')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome' })
  try {
    let p = await b.newPage({ viewport: { width: 1160, height: 700 } })
    p.setDefaultTimeout(4000)
    p.on('pageerror', (e) => console.log('error', e.message.slice(0, 130)))
    const files = {
        'hello.txt': 'hello',
        'demo.yaml': 'key: value\n',
        'docker-compose.yml':
          'services:\n  web:\n    image: nginx:alpine\n    ports:\n      - "8080:80"\n    restart: unless-stopped',
        'README.md': '# Example',
        'config.json': '{"name":"NAS"}',
      },
      root = '/vol2/demo/project'
    await p.route('**/*', async (r) => {
      const req = r.request(),
        url = new URL(req.url()),
        part = url.pathname.replace('/app/inkpad', '')
      if (part != '/api')
        return r.fulfill({
          path: path.resolve(
            'server/dist',
            part === '/edit' ? 'index.html' : part.slice(1) || 'index.html',
          ),
        })
      const { op, path: file, content } = req.postDataJSON(),
        name = file?.split('/').pop()
      if (op === 'roots') return r.fulfill({ json: [root] })
      if (op === 'list')
        return r.fulfill({
          json: Object.keys(files).map((name) => ({ name, dir: false })),
        })
      if (op === 'read')
        return r.fulfill({
          json: { content: files[name], writable: true, version: 'a' },
        })
      if (op === 'create' && name in files)
        return r.fulfill({ status: 422, json: { error: '该名称已存在' } })
      files[name] = content
      return r.fulfill({ json: { version: 'b' } })
    })
    const click = (s) => p.getByText(s, { exact: true }).first().click()
    await p.goto('https://fnos.test/app/inkpad')
    await p.locator('.item').first().waitFor()
    await p.screenshot({ path: 'docs/welcome.png' })
    await p
      .locator('.files')
      .click({ button: 'right', position: { x: 140, y: 245 } })
    await p.locator('.context button').first().click()
    await p.locator('form input').fill('笔记.myext')
    await click('创建并打开')
    await p.locator('.editor-pane:not([hidden]) .cm-content').click()
    await p.keyboard.insertText('中文 abc')
    await click('代码')
    await click('纯文本')
    await p.locator('header button.primary').click()
    await p.waitForTimeout(220)
    assert.equal(files['笔记.myext'], '中文 abc')
    await p.locator('.files').getByText('config.json', { exact: true }).click()
    await click('格式化')
    await p.waitForTimeout(200)
    await p.keyboard.press('Meta+s')
    await p.waitForTimeout(150)
    assert.match(files['config.json'], /\n/)
    await p.locator('.files').getByText('docker-compose.yml').click()
    await p.waitForTimeout(350)
    assert.equal(await p.locator('.cm-editor:visible').count(), 1)
    assert.match(
      await p.locator('.cm-content:visible').innerText(),
      /^services:/,
    )
    await p.locator('.notice').waitFor({ state: 'hidden' })
    await p.screenshot({ path: 'docs/editing.png' })
    await p.locator('.tabs').getByText('笔记.myext').click()
    assert.equal(await p.locator('.cm-content:visible').innerText(), '中文 abc')
    await p.locator('.tabs').getByText('docker-compose.yml').click()
    assert.equal(await p.locator('.cm-editor:visible').count(), 1)
    assert.ok(
      (await p.locator('.editor-pane:not([hidden]) .cm-line span').count()) > 1,
    )
    await p.locator('.files').getByText('README.md').click()
    await click('预览')
    await p.locator('article h1').waitFor()
    for (const [name, mode] of [
      ['hello.txt', '纯文本'],
      ['demo.yaml', '代码'],
      ['config.json', '代码'],
    ]) {
      await p.goto(
        'https://fnos.test/app/inkpad/edit?path=' +
          encodeURIComponent(root + '/' + name),
      )
      await p.locator('.tabs .active').waitFor()
      assert.equal((await p.locator('.segments .on').innerText()).trim(), mode)
      assert.equal((await p.locator('.tabs .active').innerText()).trim(), name)
    }
    console.log('browser: PASS')
  } finally {
    await b.close()
  }
})()
