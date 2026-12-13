#!/usr/bin/env python3
"""Record names for a contact sheet: add.py START "Name 0|Name 1|..." (indexes into names.json from sheets.py)."""
import json, sys
NAMES = '/tmp/claude-0/-root-projects-scratch-2026-12-13-visualizer/c78801ca-8fa8-44fb-95a6-55c5de1feef1/scratchpad/looks/names.json'
order = json.load(open(NAMES)); start = int(sys.argv[1]); given = [x.strip() for x in sys.argv[2].split('|')]
known = {}
try:
    for line in open('names.tsv'):
        p, n = line.rstrip('\n').split('\t'); known[p] = n
except FileNotFoundError: pass
for i, n in enumerate(given): known[order[start + i]] = n
with open('names.tsv', 'w') as f:
    for p in sorted(known): f.write(f'{p}\t{known[p]}\n')
print(len(known), 'named')
