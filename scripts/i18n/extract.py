"""List every phrase the app translates, and report what each language file is missing.

Phrases are the English text inside t('…') / tn(n, '…', '…') calls, plus RUNTIME_KEYS in src/lib/i18n.ts.
Run: python3 scripts/i18n/extract.py            (summary)
     python3 scripts/i18n/extract.py --missing pl  (print missing phrases for one language as JSON)
"""
import glob, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
STR = r"""('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\$]|\\.)*`)"""


def unq(s):
    body = s[1:-1]
    q = s[0]
    return body.replace('\\' + q, q).replace('\\n', '\n')


def keys():
    out = []
    for f in glob.glob(os.path.join(ROOT, 'src/**/*.ts*'), recursive=True):
        if '__tests__' in f:
            continue
        src = open(f, encoding='utf-8').read()
        for m in re.finditer(r"\bt\(\s*" + STR, src):
            out.append(unq(m.group(1)))
        for m in re.finditer(r"\btn\(\s*[^,]+,\s*" + STR + r"\s*,\s*" + STR, src):
            out += [unq(m.group(1)), unq(m.group(2))]
        if f.endswith('i18n.ts'):
            block = src[src.index('RUNTIME_KEYS'):]
            block = block[: block.index('];')]
            out += [unq(m.group(1)) for m in re.finditer(STR, block)]
    seen, res = set(), []
    for k in out:
        if k not in seen:
            seen.add(k)
            res.append(k)
    return res


if __name__ == '__main__':
    ks = keys()
    if len(sys.argv) > 2 and sys.argv[1] == '--missing':
        path = os.path.join(ROOT, 'src/i18n', sys.argv[2] + '.json')
        have = json.load(open(path, encoding='utf-8')) if os.path.exists(path) else {}
        print(json.dumps([k for k in ks if k not in have], ensure_ascii=False, indent=1))
        sys.exit()
    print(len(ks), 'phrases')
    for f in sorted(glob.glob(os.path.join(ROOT, 'src/i18n/*.json'))):
        have = json.load(open(f, encoding='utf-8'))
        miss = [k for k in ks if k not in have]
        extra = [k for k in have if k not in ks]
        bad = [k for k, v in have.items() if set(re.findall(r'\{\w+\}', k)) != set(re.findall(r'\{\w+\}', v))]
        print(os.path.basename(f), 'missing', len(miss), 'unused', len(extra), 'placeholder mismatches', bad)
