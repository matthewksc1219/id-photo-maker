#!/usr/bin/env python3
"""一鍵自動化流水線：單元測試 → 三語檢查 → 密鑰掃描 → 打包 zip → SHA-256 → manifest → 合併報告。
用法：python3 scripts/automate.py [--out DIR]"""
import hashlib
import json
import os
import re
import subprocess
import sys
import zipfile
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.expanduser('~/workspace/your_files')
if '--out' in sys.argv:
    OUT = sys.argv[sys.argv.index('--out') + 1]
EXCLUDE_DIRS = {'.git', 'node_modules', '__pycache__'}
EXCLUDE_PREFIXES = ('docs/screenshots/',)


def files():
    out = []
    for dp, dns, fns in os.walk(ROOT):
        dns[:] = [d for d in dns if d not in EXCLUDE_DIRS]
        for f in fns:
            rel = os.path.relpath(os.path.join(dp, f), ROOT)
            if rel.startswith(EXCLUDE_PREFIXES) and rel.endswith('.png'):
                continue
            out.append(rel)
    return sorted(out)


def main():
    print('== 1. Unit tests ==')
    r = subprocess.run(['node', 'tests/run-tests.js'], cwd=ROOT)
    if r.returncode != 0:
        print('TESTS FAILED')
        return 1
    print('== 2. i18n consistency ==')
    r = subprocess.run(['node', '-e', """
const I = require('./js/i18n.js');
const base = Object.keys(I.STRINGS['zh-Hant']).sort().join(',');
for (const lang of I.LANGS) {
  const keys = Object.keys(I.STRINGS[lang]).sort().join(',');
  if (keys !== base) { console.error(lang + ' key mismatch'); process.exit(1); }
}
console.log('i18n ok:', I.LANGS.join('/'), base.split(',').length, 'keys');
"""], cwd=ROOT)
    if r.returncode != 0:
        print('I18N FAILED')
        return 1
    print('== 3. Secret / privacy scan ==')
    pat = re.compile(r'sk-[A-Za-z0-9]{32,}|ghp_[A-Za-z0-9]{30,}|AKIA[0-9A-Z]{16}'
                     r'|hf_[A-Za-z0-9]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----')
    bad = []
    for rel in files():
        if rel.endswith(('.png', '.jpg')):
            continue
        s = open(os.path.join(ROOT, rel), encoding='utf-8', errors='ignore').read()
        if pat.search(s):
            bad.append(rel)
    if bad:
        print('SECRET-LIKE CONTENT:', bad)
        return 1
    print('clean')
    print('== 4. Package ==')
    os.makedirs(OUT, exist_ok=True)
    zpath = os.path.join(OUT, 'IdPhotoMaker.zip')
    manifest = {'app': 'PhotoCertStudio', 'version': '1.1.1',
                'built': datetime.now(timezone.utc).isoformat(), 'files': []}
    with zipfile.ZipFile(zpath, 'w', zipfile.ZIP_DEFLATED) as z:
        for rel in files():
            full = os.path.join(ROOT, rel)
            data = open(full, 'rb').read()
            z.write(full, os.path.join('IdPhotoMaker', rel))
            manifest['files'].append({
                'path': rel, 'bytes': len(data),
                'sha256': hashlib.sha256(data).hexdigest()})
    digest = hashlib.sha256(open(zpath, 'rb').read()).hexdigest()
    manifest['zip'] = {'path': zpath, 'sha256': digest,
                       'bytes': os.path.getsize(zpath)}
    mpath = os.path.join(OUT, 'IdPhotoMaker-manifest.json')
    with open(mpath, 'w', encoding='utf-8') as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    print('== 合併報告 ==')
    print(f"zip: {zpath} ({manifest['zip']['bytes']} bytes)")
    print(f"sha256: {digest}")
    print(f"files: {len(manifest['files'])}  manifest: {mpath}")
    return 0


if __name__ == '__main__':
    sys.exit(main())
