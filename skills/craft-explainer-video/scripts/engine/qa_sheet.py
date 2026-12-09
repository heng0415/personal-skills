#!/usr/bin/env python3
"""把定格拼成联系表（每张 12 格，3 列），格子上方写「幕_拍」。用法：python3 qa_sheet.py <定格目录>"""
import glob, os, sys
from PIL import Image, ImageDraw

d = sys.argv[1]
for old in glob.glob(os.path.join(d, 'contact-*.jpg')):
    os.remove(old)
shots = sorted(p for p in glob.glob(os.path.join(d, '*.jpg')))
if not shots:
    sys.exit('没有定格')
COLS, PER, TW, LAB = 3, 12, 800, 26
for k in range(0, len(shots), PER):
    chunk = shots[k:k + PER]
    th = int(TW * 9 / 16)
    rows = (len(chunk) + COLS - 1) // COLS
    sheet = Image.new('RGB', (COLS * (TW + 8) + 8, rows * (th + LAB + 8) + 8), (40, 44, 52))
    dr = ImageDraw.Draw(sheet)
    for i, p in enumerate(chunk):
        x, y = 8 + (i % COLS) * (TW + 8), 8 + (i // COLS) * (th + LAB + 8)
        dr.text((x + 2, y + 6), os.path.basename(p)[:-4], fill=(255, 255, 255))
        sheet.paste(Image.open(p).resize((TW, th)), (x, y + LAB))
    sheet.save(os.path.join(d, f'contact-{k // PER + 1}.jpg'), quality=85)
print(f'联系表 {(len(shots) + PER - 1) // PER} 张')
