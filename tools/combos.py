"""Makes combos.json, a compact copy of Commander Spellbook's published combo list (https://commanderspellbook.com)."""
import gzip, json, collections, os, shutil, urllib.request
req = urllib.request.Request('https://json.commanderspellbook.com/variants.json.gz', headers={'User-Agent': 'DeckTester/1.4 (https://zeravla88.github.io/Deck-tester/)'})
raw = urllib.request.urlopen(req, timeout=300).read()
data = json.loads(gzip.decompress(raw) if raw[:2] == b'\x1f\x8b' else raw)
def index():
    d = {}
    return d, lambda n: d.setdefault(n, len(d))
cards, ci = index(); feats, fi = index(); temps, ti = index(); out = []; steps = collections.defaultdict(dict); skipped = collections.Counter()
def shard(i): # the page works out the same number to find a combo's file
    h = 0
    for ch in i: h = (h * 31 + ord(ch)) % 512
    return h
print('fields', {k: str(v)[:160] for k, v in data['variants'][0].items()})
for v in data['variants']:
    if v['status'] != 'OK': skipped['status ' + str(v['status'])] += 1; continue
    if not v['legalities'].get('commander'): skipped['not legal'] += 1; continue
    f = [p['feature'] for p in v['produces'] if p['feature'].get('status') != 'U'] or [p['feature'] for p in v['produces']]
    f = sorted((x['name'] for x in f), key=lambda n: (not n.lower().startswith('win'), not n.lower().startswith('infinite'), len(n)))[:4]
    u = v['uses']
    row = [v['id'], [ci(c['card']['name']) for c in u for _ in range(c.get('quantity') or 1)], [fi(n) for n in f], v.get('bracket') or 0, v.get('popularity') or 0, v['identity'],
           [ti(t['template']['name']) for t in v['requires']], [ci(c['card']['name']) for c in u if c.get('mustBeCommander')]]
    while row[-1] == []: row.pop()
    out.append(row)
    clean = lambda k: str(v.get(k) or '').replace('[[', '').replace(']]', '').replace('\r', '').strip()
    where = {c['card']['name']: [''.join(c.get('zoneLocations') or []), *[str(c.get(k) or '') for k in ('battlefieldCardState', 'exileCardState', 'graveyardCardState', 'libraryCardState') if c.get(k)]] for c in u}
    # [steps, what to set up first, mana, where each card starts, notes]
    steps[shard(v['id'])][v['id']] = [clean('description'), '\n'.join(x for x in (clean('notablePrerequisites'), clean('easyPrerequisites') or clean('otherPrerequisites')) if x), clean('manaNeeded'), where, clean('notes')]
assert len(out) > 1000, skipped
out.sort(key=lambda r: -r[4])
json.dump({'t': data['timestamp'], 'from': 'https://commanderspellbook.com', 'cards': list(cards), 'feats': list(feats), 'temps': list(temps), 'v': out}, open('combos.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(out), 'combos', len(cards), 'cards', dict(skipped), 'brackets', collections.Counter(r[3] for r in out))
shutil.rmtree('steps', ignore_errors=True); os.makedirs('steps')
for n in range(512): json.dump(steps.get(n, {}), open(f'steps/{n}.json', 'w'), ensure_ascii=False, separators=(',', ':'), sort_keys=True)
sz = [os.path.getsize(f'steps/{n}.json') for n in range(512)]; print('steps', sum(sz), 'bytes, biggest', max(sz), 'without steps', sum(1 for d in steps.values() for x in d.values() if not x[0]))
