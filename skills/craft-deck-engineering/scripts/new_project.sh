#!/usr/bin/env bash
# 新建一个 deck 工程：复制引擎与模版，装依赖。用法：bash new_project.sh <目标目录>
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; DST="${1:?用法：bash new_project.sh <目标目录>}"
[ -e "$DST" ] && [ -n "$(ls -A "$DST" 2>/dev/null)" ] && { echo "目标目录已有内容，不覆盖：$DST（换一个新目录或空目录）"; exit 2; }
mkdir -p "$DST" && cp -r "$HERE/engine" "$DST/engine" && cp -r "$HERE/template/." "$DST/"
cd "$DST" && npm install --no-audit --no-fund --silent
echo "工程已建：$DST"
echo "  改品牌 brand.js · 改口径 terms.json · 写内容 data_<名>.js（照 data_example.js）"
echo "  构建 node engine/build.js data_example.js    渲染检查 bash engine/qa_render.sh dist/<文件>.pptx"
