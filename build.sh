#!/bin/bash
set -eu
cd "$(dirname "$0")"
TOOL="${FNPACK:-fnpack}"
npm test
node entries.js
npm run build
(cd server && go test ./... && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o ../inkpad/app/inkpad .)
if [ "${SIGN:-0}" = 1 ]; then
  "$TOOL" build -d inkpad
else
  "$TOOL" build --nosign -d inkpad
fi
