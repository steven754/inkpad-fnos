import test from 'node:test'
import assert from 'node:assert/strict'
import { detect, problems, decode, encode, pretty } from './formats.js'
test('syntax', () => {
  for (const [key, id] of Object.entries({
    '.env.local': 'INI',
    'compose.YML': 'YAML',
    'a.json': 'JSON',
    Dockerfile: 'Dockerfile',
    'abc.zz': 'Text',
    README: 'Text',
    'code.ts': 'TypeScript',
  }))
    assert.equal(detect(key), id)
  assert.ok(problems('JSON', '{"a":}').length)
  assert.ok(problems('YAML', 'a: [1').length)
  assert.equal(problems('YAML', 'services:\n  web: {}').length, 0)
})
test('lossless', async () => {
  const raw = '\ufeff内容\r\n备注\r\n'
  assert.equal(encode(decode(raw)), raw)
  const s = '{"uid":12345678901234567890,"a":"a b"}'
  assert.equal(await pretty('JSON', await pretty('JSON', s, 2), 2, true), s)
  assert.match(await pretty('YAML', 'a:   1 # note', 2), /a: 1 # note/)
})
