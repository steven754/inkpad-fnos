// Build an unpacked extension for one fnOS origin, without a service worker or storage.
import { readFile, writeFile, copyFile, mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'

const url = new URL(process.argv[2])
if (
  !['https:', 'http:'].includes(url.protocol) ||
  url.username ||
  url.password ||
  url.pathname !== '/' ||
  url.search ||
  url.hash
)
  throw new Error('请仅传入站点根地址')
const out = resolve(process.argv[3] || 'build/site')
if (out === resolve('extension')) throw new Error('请指定独立的输出目录')
await mkdir(out, { recursive: true })
const { name, description, icons, version, manifest_version } = JSON.parse(
  await readFile('extension/manifest.json', 'utf8'),
)
const manifest = {
  name,
  description,
  version,
  manifest_version,
  icons,
  content_scripts: [
    {
      matches: [url.protocol + '//' + url.hostname + '/*'],
      js: ['site.js', 'menu.js'],
    },
  ],
}
await writeFile(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2))
await writeFile(
  join(out, 'site.js'),
  'globalThis.inkpadOrigin = ' + JSON.stringify(url.origin) + '\n',
)
for (const name of ['menu.js', 'icon.png'])
  await copyFile('extension/' + name, join(out, name))
