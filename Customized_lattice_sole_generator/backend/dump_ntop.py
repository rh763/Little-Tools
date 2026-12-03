"""Dump the node dependency tree of an .ntop file (reference only; output is git-ignored).
Usage: python dump_ntop.py <file.ntop> <out.txt> [root names...]"""
import json, sys, re

def load(path):
    b = open(path, 'rb').read().decode('latin-1')
    dec = json.JSONDecoder()
    i = b.find('{"code"')
    code, end = dec.raw_decode(b, i)
    j = b.find('[{"id"', end)
    leaves = dec.raw_decode(b, j)[0] if j >= 0 else []
    return code, leaves

if __name__ == '__main__':
    code, leaves = load(sys.argv[1])
    nodes = {n['id']: n for n in code['code']}
    leaf = {l['id']: l for l in leaves if isinstance(l, dict) and 'id' in l}
    roots = sys.argv[3:] or ['final Sole', 'final field_thickness', 'final field_size']
    out = open(sys.argv[2], 'w', encoding='utf-8')
    print('nodes', len(nodes), 'leaves', len(leaf), file=out)
    def walk(nid, d, seen):
        n = nodes.get(nid)
        if n is None:
            l = leaf.get(nid)
            print('  ' * d + f'[leaf {nid}] ' + (json.dumps(l)[:200] if l else 'UNRESOLVED'), file=out); return
        print('  ' * d + f"[{nid}] {n.get('name')} <{n.get('func')}>", file=out)
        if nid in seen: return
        seen.add(nid)
        for k, inp in enumerate(n.get('inputs', [])):
            iid = inp.get('instanceId')
            if iid in (-1, 0, None):
                print('  ' * (d + 1) + f'in{k}: OPEN/DEFAULT {json.dumps(inp)[:150]}', file=out)
            else:
                print('  ' * (d + 1) + f'in{k}:', file=out); walk(iid, d + 2, seen)
    for r in roots:
        ids = [i for i, n in nodes.items() if n.get('name') == r]
        print(f'=== {r}: {ids}', file=out)
        for i in ids: walk(i, 0, set())
