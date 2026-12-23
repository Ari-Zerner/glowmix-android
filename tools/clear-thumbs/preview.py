# Quick look at a few looks on an upright phone screen while tuning them: two frames each (2.5 s apart, demo beat),
# then one contact sheet. The first look after page load can come out black (startup), so lead with a throwaway id.
# Usage (server on 127.0.0.1:8731):
#   PLAYWRIGHT_BROWSERS_PATH=... <browser-venv>/bin/python preview.py shoot DIR bars,mylook1,mylook2
#   imgpy preview.py sheet DIR OUT.png      (then open OUT.png)
import asyncio, glob, os, sys

async def shoot(out, ids):
    from playwright.async_api import async_playwright
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        pg = await b.new_page(viewport={'width': 360, 'height': 640})
        errs = []; pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await pg.goto('http://127.0.0.1:8731/index.html?demo', wait_until='domcontentloaded'); await pg.wait_for_timeout(2000)
        for id in ids:
            await pg.evaluate(f"__glowmix.show('clear:{id}', 0)")
            for k in range(2):
                await pg.wait_for_timeout(2500)
                await pg.evaluate("document.getElementById('ui').hidden = true; document.getElementById('caption').hidden = true")
                await pg.screenshot(path=os.path.join(out, f'{id}-{k}.png'))
        print('page errors:', errs or 'none')
        await b.close()

def sheet(src, out):
    from PIL import Image
    fs = sorted(glob.glob(os.path.join(src, '*.png'))); s = Image.new('RGB', (180 * len(fs), 320))
    for i, f in enumerate(fs): s.paste(Image.open(f).convert('RGB').resize((180, 320)), (i * 180, 0))
    s.save(out); print(len(fs), 'frames ->', out)

if sys.argv[1] == 'shoot': os.makedirs(sys.argv[2], exist_ok=True); asyncio.run(shoot(sys.argv[2], sys.argv[3].split(',')))
else: sheet(sys.argv[2], sys.argv[3])
