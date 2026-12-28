# Thumbnails of the clear looks for the picker: renders each with the demo beat in headless Chromium, then writes
# web/clear-thumbs.jpg (one row, CELL px each, in GlowClear.LOOKS order).
# Usage: serve web/ on 127.0.0.1:8731, then
#   PLAYWRIGHT_BROWSERS_PATH=... <browser-venv>/bin/python thumbs.py shoot DIR   (one PNG per look)
#   imgpy thumbs.py sprite DIR                                                   (the sprite, with Pillow)
# Only a few looks changed or added? Shoot just those, then patch them into the old sprite (cells matched by id via
# web/clear-thumbs.ids, so new looks can sit anywhere in the order):
#   ... thumbs.py shoot DIR id1,id2      then      imgpy thumbs.py patch DIR
import asyncio, os, sys, glob
CELL = 160
WEB = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../web')

async def shoot(out, only=None):
    from playwright.async_api import async_playwright
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        pg = await b.new_page(viewport={'width': 360, 'height': 360})
        await pg.goto('http://127.0.0.1:8731/index.html?demo', wait_until='domcontentloaded', timeout=60000)
        await pg.wait_for_timeout(2000)
        ids = await pg.evaluate('GlowClear.LOOKS.map(l => l.id)')
        for i, id in enumerate(ids):
            if only and id not in only: continue
            await pg.evaluate(f"__glowmix.show('clear:bars', 0)"); await pg.wait_for_timeout(500)   # a fresh start for each
            await pg.evaluate(f"__glowmix.show('clear:{id}', 0)")
            await pg.wait_for_timeout(4000)
            await pg.evaluate("document.getElementById('ui').hidden = true; document.getElementById('caption').hidden = true")
            await pg.screenshot(path=os.path.join(out, f'{i:02d}-{id}.png'))
        print(len(ids), 'shots')
        await b.close()

def sprite(src):
    from PIL import Image
    fs = sorted(glob.glob(os.path.join(src, '*.png')))
    sheet = Image.new('RGB', (CELL * len(fs), CELL))
    for i, f in enumerate(fs): sheet.paste(Image.open(f).convert('RGB').resize((CELL, CELL), Image.LANCZOS), (i * CELL, 0))
    sheet.save(os.path.join(WEB, 'clear-thumbs.jpg'), quality=78, optimize=True)
    open(os.path.join(WEB, 'clear-thumbs.ids'), 'w').write(''.join(os.path.basename(f)[3:-4] + '\n' for f in fs))
    print(len(fs), 'thumbs')

def patch(src):
    from PIL import Image
    import re
    old = Image.open(os.path.join(WEB, 'clear-thumbs.jpg')).convert('RGB')
    oldids = open(os.path.join(WEB, 'clear-thumbs.ids')).read().split()
    js = open(os.path.join(WEB, 'clear.js')).read()
    ids = re.findall(r"^    \{ id: '([a-z0-9]+)'", js, re.M)
    fresh = {os.path.basename(f)[3:-4]: f for f in glob.glob(os.path.join(src, '*.png'))}
    sheet = Image.new('RGB', (CELL * len(ids), CELL))
    for i, id in enumerate(ids):
        if id in fresh: cell = Image.open(fresh[id]).convert('RGB').resize((CELL, CELL), Image.LANCZOS)
        elif id in oldids: j = oldids.index(id); cell = old.crop((j * CELL, 0, (j + 1) * CELL, CELL))
        else: sys.exit(f'no thumbnail for {id}: shoot it too')
        sheet.paste(cell, (i * CELL, 0))
    sheet.save(os.path.join(WEB, 'clear-thumbs.jpg'), quality=78, optimize=True)
    open(os.path.join(WEB, 'clear-thumbs.ids'), 'w').write(''.join(i + '\n' for i in ids))
    print(len(ids), 'thumbs,', len(fresh), 'new')

if sys.argv[1] == 'shoot': asyncio.run(shoot(sys.argv[2], set(sys.argv[3].split(',')) if len(sys.argv) > 3 else None))
elif sys.argv[1] == 'patch': patch(sys.argv[2])
else: sprite(sys.argv[2])
