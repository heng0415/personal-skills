#!/usr/bin/env python3
"""把渲染出的每页 JPG 拼成联系表（每张 12 页，4 列），左上角标页码。用法：python3 contact_sheet.py <渲染目录>"""
import glob, os, sys
from PIL import Image, ImageDraw

d = sys.argv[1]
pages = sorted(glob.glob(os.path.join(d, 'p-*.jpg')))
if not pages:
    sys.exit('没有 p-*.jpg')
COLS, PER, TW = 4, 12, 640
for k in range(0, len(pages), PER):
    chunk = pages[k:k + PER]
    ims = [Image.open(p) for p in chunk]
    th = int(TW * ims[0].height / ims[0].width)
    rows = (len(chunk) + COLS - 1) // COLS
    LAB = 22   # 页码写在缩略图上方，不遮页面内容
    sheet = Image.new('RGB', (COLS * (TW + 8) + 8, rows * (th + LAB + 8) + 8), (40, 44, 52))
    dr = ImageDraw.Draw(sheet)
    for i, im in enumerate(ims):
        x, y = 8 + (i % COLS) * (TW + 8), 8 + (i // COLS) * (th + LAB + 8)
        dr.text((x + 2, y + 4), f'P{k + i + 1}', fill=(255, 255, 255))
        sheet.paste(im.resize((TW, th)), (x, y + LAB))
    sheet.save(os.path.join(d, f'contact-{k // PER + 1}.jpg'), quality=85)
print(f'联系表 {(len(pages) + PER - 1) // PER} 张')
