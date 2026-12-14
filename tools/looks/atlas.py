# Contact-sheet thumbnails -> one sprite for the look picker: web/thumbs.jpg (COLS per row, CELL px each) + atlas.json (preset -> index).
# Usage: imgpy atlas.py THUMBS.jsonl...   (render.py's output; the second shot, frame 50, is used)
import sys, json, base64, io, os
from PIL import Image
CELL, COLS = 96, 20
here = os.path.dirname(os.path.abspath(__file__))
shots = {}
for f in sys.argv[1:]:
    for line in open(f):
        try: j = json.loads(line)
        except Exception: continue
        if j.get('s'): shots[j['n']] = j['s'][-1]
names = sorted(shots)
rows = (len(names) + COLS - 1) // COLS
sheet = Image.new('RGB', (COLS * CELL, rows * CELL))
idx = {}
for i, n in enumerate(names):
    im = Image.open(io.BytesIO(base64.b64decode(shots[n].split(',', 1)[1]))).convert('RGB').resize((CELL, CELL), Image.LANCZOS)
    sheet.paste(im, ((i % COLS) * CELL, (i // COLS) * CELL)); idx[n] = i
sheet.save(os.path.join(here, '../../web/thumbs.jpg'), quality=70, optimize=True, progressive=True)
json.dump({'cell': CELL, 'cols': COLS, 'index': idx}, open(os.path.join(here, 'atlas.json'), 'w'))
print(len(idx), 'thumbs', sheet.size)
