#!/usr/bin/env bash
# 渲染 QA：LibreOffice → PDF → JPG，再拼一张联系表（每页缩略图排成网格），一眼看全篇节奏。
# 用法：bash qa_render.sh <deck.pptx> [输出目录]      产物只作检查，不交付、不入库
set -euo pipefail
DECK="$1"; NAME="$(basename "$DECK" .pptx)"
OUT="${2:-$(dirname "$DECK")/qa/$NAME}"
mkdir -p "$OUT" && rm -f "$OUT"/p-*.jpg "$OUT"/deck.pdf "$OUT"/contact*.jpg && cp "$DECK" "$OUT/deck.pptx"
# 每次用独立的 LibreOffice 配置目录：并行渲染不抢锁，上次崩溃的残留进程也不影响这次
PROFILE="$(mktemp -d)"
soffice -env:UserInstallation="file://$PROFILE" --headless --convert-to pdf --outdir "$OUT" "$OUT/deck.pptx" >/dev/null 2>&1 || { echo "LibreOffice 渲染失败：确认装了 libreoffice-impress 与中文字体"; exit 1; }
rm -rf "$PROFILE" "$OUT/deck.pptx"
pdftoppm -jpeg -r "${DPI:-110}" "$OUT/deck.pdf" "$OUT/p"
python3 "$(dirname "$0")/contact_sheet.py" "$OUT"
echo "渲染 $(ls "$OUT"/p-*.jpg | wc -l) 页 → $OUT/（逐页看 p-*.jpg，整体看 contact-*.jpg）"
