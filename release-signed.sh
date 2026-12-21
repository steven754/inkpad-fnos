#!/bin/bash
# Publish only the package freshly created by a successful signed build.
set -euo pipefail
cd "$(dirname "$0")"
repo=steven754/inkpad-fnos
version=$(sed -n 's/^version=//p' inkpad/manifest)
tag="v$version"
test -n "$version"
if [[ -n "$(git status --porcelain)" || "$(git rev-parse HEAD)" != "$(git rev-parse "$tag^{commit}")" ]]; then
  echo "请从干净的 $tag 提交构建" >&2
  exit 1
fi
gh release view "$tag" --repo "$repo" >/dev/null
tool="${FNPACK:-fnpack}"
"$tool" cert status
npm ci
mkdir -p build
if [[ -e inkpad.fpk ]]; then
  mv inkpad.fpk "build/previous-$(date +%s)-$$.fpk"
fi
SIGN=1 ./build.sh
test -s inkpad.fpk
git diff --exit-code -- inkpad/app/ui/config
asset="build/inkpad-$version-x86_64.fpk"
cp inkpad.fpk "$asset"
( cd build && shasum -a 256 "$(basename "$asset")" > "$(basename "$asset").sha256" )
echo "请使用飞牛应用中心验收 $asset，确认可信签名和版本 $version。"
read -r -p "确认已验收，并上传到 $repo 的 $tag ？输入 upload 继续 " action
[[ "$action" == upload ]] || exit 0
gh release upload "$tag" "$asset" "$asset.sha256" --repo "$repo"
gh release view "$tag" --repo "$repo" --json assets --jq '.assets[].url'
