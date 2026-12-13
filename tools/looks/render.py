#!/usr/bin/env python3
"""Render every preset to two 160px thumbnails (2 s and 4 s into synthetic music) (thumbs.json); sheets.py makes contact sheets.
Usage: render.py OUTDIR"""
import base64, io, json, os, sys
from playwright.sync_api import sync_playwright
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
HERE = os.path.dirname(os.path.abspath(__file__))
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--allow-file-access-from-files']
# Resumable: one JSON line per preset in thumbs.jsonl, so a stop loses nothing.
JL = os.path.join(OUT, 'thumbs.jsonl')
thumbs = {}
if os.path.exists(JL):
    for line in open(JL):
        try: d = json.loads(line); thumbs[d['n']] = d['s']
        except Exception: pass
import time
# SLICE=k/N: only every Nth preset, so several renderers can share the work (each writes its own jsonl).
SLICE, SLICES = map(int, os.environ.get('SLICE', '0/1').split('/'))
if SLICES > 1: JL = JL.replace('.jsonl', f'-{SLICE}.jsonl')
with sync_playwright() as pw:
    b = pw.chromium.launch(args=ARGS); p = b.new_page()
    p.goto('file://' + os.path.join(HERE, 'render.html')); p.wait_for_function('window.names && window.names.length > 300', timeout=60000)
    names = p.evaluate('window.names')
    f = open(JL, 'a'); t0 = time.time()
    for i, n in enumerate(names):
        if n in thumbs or i % SLICES != SLICE: continue
        try: thumbs[n] = p.evaluate('(n) => renderOne(n)', n)
        except Exception as e: print('fail', n, e, flush=True); thumbs[n] = []
        f.write(json.dumps({'n': n, 's': thumbs[n]}) + '\n'); f.flush()
        if i % 10 == 0: print(i, f'{time.time() - t0:.0f}s', flush=True)
    b.close()
json.dump(names, open(os.path.join(OUT, 'names.json'), 'w'), indent=0)
json.dump(thumbs, open(os.path.join(OUT, 'thumbs.json'), 'w'))
