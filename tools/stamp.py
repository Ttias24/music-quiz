"""Stamp the local CSS/JS links in index.html with ?v=<time>, so browsers fetch new files after an update.
Run before each commit that changes css/ or js/:  python tools/stamp.py"""
import re, time, pathlib
p = pathlib.Path(__file__).resolve().parent.parent / 'index.html'
v = time.strftime('%Y%m%d%H%M')
t = p.read_text(encoding='utf-8')
t2 = re.sub(r'((?:src|href)="(?:css|js)/[^"?]+\.(?:css|js))(?:\?v=\w+)?"', rf'\1?v={v}"', t)
p.write_text(t2, encoding='utf-8', newline='\n')
print('stamped', v, t2.count('?v=' + v), 'links')
