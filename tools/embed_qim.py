#!/usr/bin/env python3
"""Put tools/qim.html (Quick Inventory Manager) into index.html as the text the Nexus page shows in a frame.
Run from the repo root after editing tools/qim.html:  python3 tools/embed_qim.py   (then tools/publish.py)"""
import json, re
src = open('tools/qim.html', encoding='utf-8').read()
js = json.dumps(src, ensure_ascii=False).replace('<s', '<\\s').replace('<S', '<\\S').replace('<!', '<\\!').replace('</', '<\\/').replace('\u2028', '\\u2028').replace('\u2029', '\\u2029')
tag = '<script id="qimsrc">window.NX_QIM_SRC=' + js + ';</script>'
s = open('index.html', encoding='utf-8').read()
if '<script id="qimsrc">' in s:
    a = s.index('<script id="qimsrc">'); b = s.index('</script>', a) + 9
    s = s[:a] + tag + s[b:]
else:
    i = s.rindex('</body>')
    s = s[:i] + tag + '\n' + s[i:]
open('index.html', 'w', encoding='utf-8').write(s)
print('embedded', len(src), 'chars')
