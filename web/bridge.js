import { TrimApp } from '@trimjs/web-app';
let sdk;
export async function fileAPI(op, path, extra = {}) {
  const response = await fetch('/app/inkpad/api', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Inkpad': '1' },
    body: JSON.stringify({ op, path, ...extra }),
  });
  if (response.status === 401) throw Error('登录过期，请从飞牛桌面重新打开');
  const v = await response.json().catch(() => {
    throw Error('飞牛网关未返回数据，请从应用中心重新打开');
  });
  if (!response.ok)
    throw Object.assign(Error(v.error || '请求失败'), { code: v.code });
  return v || [];
}
export async function pick(directory) {
  sdk ??= new TrimApp();
  if (sdk.isStandaloneWeb) throw Error('请从飞牛桌面打开墨页，再选择授权目录');
  const res = await sdk.pickUserFile({
    directory,
    multiple: false,
    title: directory ? '选择墨页可读写的目录' : '打开文本文件',
    okText: directory ? '授权此目录' : '打开',
    sidebarGroup: [
      'myFiles',
      'team',
      'favorites',
      'otherShare',
      'external',
      'remote',
    ],
  });
  return res?.data?.[0];
}

export async function requestAccess(path) {
  sdk ??= new TrimApp();
  if (sdk.isStandaloneWeb)
    throw Error('请从飞牛文件管理器的打开方式选择墨页，以便申请授权');
  return sdk.authorizeUserFile(path);
}
