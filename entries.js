import { languages } from './web/formats.js'
import { writeFileSync } from 'node:fs'
const app = {
  title: '墨页编辑器',
  icon: 'images/icon_{0}.png',
  type: 'iframe',
  protocol: '',
  gatewayPrefix: '/app/inkpad',
  gatewaySocket: 'app.sock',
  url: '/app/inkpad',
  allUsers: true,
}
const fileTypes = [...new Set(Object.values(languages).join(' ').split(' '))]
const editor = { ...app, noDisplay: true, fileTypes }
writeFileSync(
  'inkpad/app/ui/config',
  JSON.stringify(
    {
      '.url': {
        'inkpad.main': app,
        'inkpad.edit': {
          ...editor,
          title: '墨页 · 代码编辑',
          url: app.url + '/edit',
        },
        'inkpad.text': {
          ...editor,
          title: '墨页 · 纯文本',
          url: app.url + '/text',
        },
      },
    },
    null,
    2,
  ),
)
