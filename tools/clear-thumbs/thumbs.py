# Thumbnails of the clear looks for the picker: renders each with the demo beat in headless Chromium, then writes
# web/clear-thumbs.jpg (one row, CELL px each, in GlowClear.LOOKS order).
# Usage: serve web/ on 127.0.0.1:8731, then
#   PLAYWRIGHT_BROWSERS_PATH=... <browser-venv>/bin/python thumbs.py shoot DIR   (one PNG per look)
#   imgpy thumbs.py sprite DIR                                                   (the sprite, with Pillow)
import asyncio, os, sys, glob
CELL = 160
WEB = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../web')

async def shoot(out):
    from playwright.async_api import async_playwright
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        pg = await b.new_page(viewport={'width': 360, 'height': 360})
        await pg.goto('http://127.0.0.1:8731/index.html?demo', wait_until='domcontentloaded', timeout=60000)
        await pg.wait_for_timeout(2000)
        ids = await pg.evaluate('GlowClear.LOOKS.map(l => l.id)')
        for i, id in enumerate(ids):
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
    print(len(fs), 'thumbs')

if sys.argv[1] == 'shoot': asyncio.run(shoot(sys.argv[2]))
else: sprite(sys.argv[2])
