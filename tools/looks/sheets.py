#!/usr/bin/env python3
"""Numbered contact sheets from render.py's thumbs.json: 24 presets per sheet, two frames each. Usage: sheets.py OUTDIR"""
import base64, io, json, os, sys
from PIL import Image, ImageDraw
OUT = sys.argv[1]
thumbs = {}
import glob
for line in (l for f in sorted(glob.glob(os.path.join(OUT, 'thumbs*.jsonl'))) for l in open(f)):
    try: d = json.loads(line); thumbs[d['n']] = d['s']
    except Exception: pass
names = sorted(thumbs)   # same order as render.html's sort (plain code-point order)
json.dump(names, open(os.path.join(OUT, 'names.json'), 'w'), indent=0)
# contact sheets: 24 per sheet, 4 columns, each cell = two frames side by side + index
CELL_W, CELL_H, COLS, PER = 330, 182, 4, 24
for s in range(0, len(names), PER):
    chunk = names[s:s + PER]; rows = (len(chunk) + COLS - 1) // COLS
    sheet = Image.new('RGB', (COLS * CELL_W, rows * CELL_H), (30, 30, 30)); d = ImageDraw.Draw(sheet)
    for j, n in enumerate(chunk):
        x, y = (j % COLS) * CELL_W, (j // COLS) * CELL_H
        for k, uri in enumerate(thumbs[n][:2]):
            im = Image.open(io.BytesIO(base64.b64decode(uri.split(',', 1)[1])))
            sheet.paste(im, (x + 4 + k * 164, y + 18))
        d.text((x + 4, y + 3), f'#{s + j}', fill=(255, 255, 0))
    sheet.save(os.path.join(OUT, f'sheet-{s // PER:02d}.jpg'), quality=82)
print('sheets', (len(names) + PER - 1) // PER)
