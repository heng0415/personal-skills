#!/usr/bin/env bash
# 新建一个视频工程：复制引擎与模版。用法：bash new_project.sh <目标目录>
# 依赖：node ＋ playwright（Chromium）、python3 ＋ numpy ＋ pillow、ffmpeg、中文字体（Noto Sans CJK）
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; DST="${1:?用法：bash new_project.sh <目标目录>}"
[ -e "$DST" ] && [ -n "$(ls -A "$DST" 2>/dev/null)" ] && { echo "目标目录已有内容，不覆盖：$DST（换一个新目录或空目录）"; exit 2; }
mkdir -p "$DST" && cp -r "$HERE/engine" "$DST/engine" && cp -r "$HERE/template/." "$DST/"
printf 'work/\nnode_modules/\n' > "$DST/.gitignore"
echo "工程已建：$DST"
echo "  1 写讲稿 script.js        2 node engine/check.js          3 python3 engine/tts.py"
echo "  4 node engine/capture.js --qa（看定格）   5 node engine/capture.js   6 python3 engine/assemble.py"
echo "  找不到 playwright 时：NODE_PATH=\$(npm root -g) node engine/capture.js"
