import { languages } from './web/formats.js';
import { writeFileSync } from 'node:fs';
const app = {
  title: '墨页编辑器',
  icon: 'images/icon_{0}.png',
  type: 'iframe',
  protocol: '',
  gatewayPrefix: '/app/inkpad',
  gatewaySocket: 'app.sock',
  url: '/app/inkpad',
  allUsers: true,
};
const fileTypes = [...new Set(Object.values(languages).join(' ').split(' '))];
// Keep the desktop window separate from a file opened through the file manager.
const editor = { ...app, url: app.url + '/edit', noDisplay: true, fileTypes };
writeFileSync(
  'inkpad/app/ui/config',
  JSON.stringify(
    { '.url': { 'inkpad.main': app, 'inkpad.edit': editor } },
    null,
    2,
  ),
);
