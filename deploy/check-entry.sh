#!/usr/bin/env bash
# 用旧首页的缓存标识模拟老玩家刷新。可在地址后追加 curl 的 TLS 选项。
set -euo pipefail
origin=${1%/}
shift
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
tls=("$@")
fetch() {
    local url=$1
    shift
    local status
    status=$(curl -fsS --max-time 15 "${tls[@]}" -D "$tmp/headers" -o "$tmp/body" -w '%{http_code}' "$@" "$origin$url")
    test "$status" = 200 || { echo "$url returned $status" >&2; return 1; }
}

fetch /
grep -q '待旦' "$tmp/body"
cp "$tmp/body" "$tmp/index"
modified=$(sed -n 's/^Last-Modified: //Ip' "$tmp/headers" | tr -d '\r')
since="If-Modified-Since: ${modified:-Thu, 01 Jan 1970 00:00:00 GMT}"
tag='If-None-Match: "0-23a"'
for path in / /index.html; do
    for header in "$since" "$tag"; do
        fetch "$path" -H "$header"
        cmp "$tmp/index" "$tmp/body"
        grep -iq '^Cache-Control: no-store' "$tmp/headers"
        if grep -iq '^ETag:' "$tmp/headers"; then exit 1; fi
    done
    fetch "$path" -H "$tag" -H "$since" -H 'Cache-Control: no-cache'
    cmp "$tmp/index" "$tmp/body"
done
entry=$(grep -oE '/assets/index-[a-zA-Z0-9_-]+[.]js' "$tmp/index" | head -n 1)
fetch "$entry"
grep -iq '^Cache-Control: .*immutable' "$tmp/headers"
echo "Entry refresh OK, immutable $entry"
