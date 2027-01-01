#!/usr/bin/env python3
"""Put the Shipment tab (tools/ship/ship.html + ship.css + ship.js) into index.html.
Run from the repo root after editing those files:  python3 tools/embed_ship.py   (then tools/publish.py)"""
import re
s = open('index.html', encoding='utf-8').read()
html = open('tools/ship/ship.html', encoding='utf-8').read()
css = open('tools/ship/ship.css', encoding='utf-8').read()
js = open('tools/ship/ship.js', encoding='utf-8').read()
assert '</script' not in js.lower() and '</style' not in css.lower()
sec = '<section id="ship">\n' + html + '</section>\n'
if '<section id="ship">' in s:
    a = s.index('<section id="ship">'); b = s.index('</section>', a) + len('</section>\n')
    s = s[:a] + sec + s[b:]
else:
    a = s.index('<section id="arr">'); s = s[:a] + sec + s[a:]
NAV = '    <button data-tab="ship"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h11v9H3z"/><path d="M14 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/></svg><span>Shipment</span></button>\n'
if 'data-tab="ship"><svg' not in s:
    a = s.index('    <button data-tab="qr">'); b = s.index('\n', a) + 1; s = s[:b] + NAV + s[b:]
if "ship:['Shipment'" not in s:
    s = s.replace("const PAGE_META={", "const PAGE_META={ship:['Shipment','SKU labels, shipment labels and the shipment folder'],", 1)
if "'tab:ship'" not in s:
    a = s.index("['tools','tab:arr'"); b = s.index('\n', a) + 1
    s = s[:b] + "    ['tools','tab:ship','Shipment tab','SKU labels, shipment labels (cut from the portal PDF) and the shipment folder','nav button[data-tab=\"ship\"]'],\n" + s[b:]
import json
rows = [l.rstrip('\r').split('\t') for l in open('tools/ship/listings.tsv', encoding='utf-8').read().split('\n') if l.strip()][1:]
lst = {r[1]: [r[0], r[2][3 + len(r[1]):] if r[2].startswith('LST' + r[1]) else r[2], int(float(r[3] or 0))] for r in rows if len(r) >= 4 and r[1]}
lj = json.dumps(lst, separators=(',', ':'), ensure_ascii=False).replace('</', '<\\/')
blk = '<script id="shiplist" type="application/json">' + lj + '</script>\n<style id="shipcss">' + css + '</style>\n<script id="shipjs">' + js + '</script>\n'
if '<style id="shipcss">' in s:
    a = s.index('<script id="shiplist"') if '<script id="shiplist"' in s else s.index('<style id="shipcss">'); b = s.index('</script>', s.index('<script id="shipjs">')) + len('</script>\n')
    s = s[:a] + blk + s[b:]
else:
    a = s.rindex('</body>'); s = s[:a] + blk + s[a:]
open('index.html', 'w', encoding='utf-8').write(s)
print('shipment tab embedded:', len(html), len(css), len(js), 'listings', len(lst))
