# 发行文件与签名

飞牛应用中心的手动安装文件为 `.fpk`。浏览器扩展为单独的 ZIP，解压后加载。GitHub 的 Source code 归档是源码。

## 飞牛 FPK

按 [官方应用签名指南](https://developer.fnnas.com/docs/quick-started/app-signing/) 在[飞牛开发者中心](https://developer.fnnas.com/console) 激活账号并查看证书管理。若已有证书，请先找回对应的私钥，避免重复申领或意外注销有效证书。

首次申请时，在项目外新建私有目录。以下命令适用于 macOS / Linux。

```sh
umask 077
mkdir -p "$HOME/.local/share/fnos-signing"
cd "$(mktemp -d "$HOME/.local/share/fnos-signing/inkpad.XXXXXX")"
openssl req -new -newkey rsa:2048 -nodes -keyout developer.key -out developer.csr -subj "/CN=fnOS Development/O=fnOS/OU=P1"
chmod 600 developer.key
pwd
```

只将 `developer.csr` 上传到证书管理页面。将平台签发的 `developer.crt` 下载到同一私有目录。不要上传私钥到 GitHub、聊天或开发者中心。妥善备份私钥。使用官方 fnpack 导入、查看证书状态。

```sh
fnpack cert import -key ./developer.key -crt ./developer.crt
fnpack cert status
```

在与 GitHub Release 标签一致的干净源码目录中运行 `./release-signed.sh`。需要已登录且能上传附件的 GitHub CLI、Node.js、Go、shasum 和已配置证书的 fnpack。脚本使用 `SIGN=1 ./build.sh`，调用官方签名构建，任何构建错误都会中止。用飞牛测试设备检查包的签名及功能，确认后脚本才上传新生成的 FPK 和 SHA-256 校验文件，不覆盖已有附件。只构建不上传可用 `npm ci && SIGN=1 ./build.sh`。GitHub Release 分发与飞牛商店上架分别进行。

## Chrome 应用商店

1. [注册开发者](https://developer.chrome.com/docs/webstore/register?hl=zh-cn)，接受条款并支付一次性费用。验证联系邮箱，开启 Google 账号两步验证，按后台要求完成身份、交易者及地区信息。
2. 在干净提交执行 `git archive -o inkpad-menu.zip HEAD:extension`。检查 ZIP 根目录有 manifest.json、icon.png、menu.js。只上传扩展 ZIP。
3. 准备 128×128 图标、440×280 小宣传图、至少一张 1280×800 或 640×400 的真实扩展截图。去除私人路径、域名和用户数据。说明依赖已安装墨页的 fnOS 网页环境，并为审核提供可验证的测试方法。不要提供生产 NAS 的管理账号。
4. 在[控制台](https://chrome.google.com/webstore/devconsole) 填写名称、描述、单一用途、[隐私说明](../PRIVACY.md)、数据披露、网站访问理由和分发范围。解释 NAS 地址由用户决定，需要支持局域网、HTTP、HTTPS、域名及自定义端口。审核方可能要求缩小站点访问范围。提交前核对[官方发布说明](https://developer.chrome.com/docs/webstore/publish?hl=zh-cn)和[图片要求](https://developer.chrome.com/docs/webstore/images?hl=zh-cn)。
