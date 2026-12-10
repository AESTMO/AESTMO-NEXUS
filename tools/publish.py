#!/usr/bin/env python3
"""Bump the build number and refresh the checksums the PC app uses for its auto-update.
Run from the repo root after editing index.html / desktop-shim.js:  python3 tools/publish.py"""
import json, hashlib, re, time
v = json.load(open('version.json'))
v['build'] += 1
v['version'] = time.strftime('%Y-%m-%d %H:%M', time.gmtime())
s = open('index.html', encoding='utf-8').read()
s2, n = re.subn(r'window\.NX_BUILD=\d+;', 'window.NX_BUILD=%d;' % v['build'], s)
if n:
    open('index.html', 'w', encoding='utf-8').write(s2)
for f in v['files']:
    v['files'][f] = hashlib.sha256(open(f, 'rb').read()).hexdigest()
json.dump(v, open('version.json', 'w'))
print('build', v['build'])
