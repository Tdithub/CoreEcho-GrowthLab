"""Optional independent scorer using the saved practice orders; Python 3.9+."""
import json
from collections import Counter
from pathlib import Path

report = json.loads(Path(__file__).with_name('extended.json').read_text(encoding='utf8'))
# Each pair is a rule and its complement, listed in ascending binary input order.
base = ['01'*8, '0011'*4, '00001111'*2, '0'*8+'1'*8]
rules = [[int(c)^b for c in word] for word in base for b in (0,1)]
questions = [1,2,4,7,8,11,13,14]

def prediction(events, limit=8, mixed=False, indexed=False):
    if indexed:
        events = [e for e in events if e[0]=='a']
    cases = {(ctx,x):v for ctx,x,v in events[-limit:] if mixed or ctx=='a'}
    losses = [sum(r[x]!=v for (_,x),v in cases.items()) for r in rules]
    best = min(losses)
    return losses.index(best) if losses.count(best)==1 else None

tables = {k:Counter() for k in report['tables']}
lags = {k:[0]*9 for k in report['lags']}
pairs = {k:dict(faster=0,equal=0,slower=0) for k in report['paired']}
def test(name,events,r,hold=False,**kw):
    assert name in tables
    guess = prediction(events,**kw)
    for x in questions:
        good = guess is not None and rules[guess][x]==rules[r][x]
        s=tables[name];s['latentCorrect']+=int(good)
        s['unknown' if guess is None else 'withheld' if hold else 'correct' if good else 'wrong']+=1

assert len(report['schedule'])==64
for xs,ys,zs in report['schedule']:
    for seq in (xs,ys,zs):assert sorted(seq)==sorted(set(range(16))-set(questions))
    for r in range(8):
        inv=r^1;other=(r+2)%8
        a=[('a',x,rules[r][x]) for x in xs];b=[('b',x,rules[inv][x]) for x in ys]
        test('repeat',a[:1]*8,r);test('varied',a,r);test('idle',a,r)
        for k in (1,2,3,4,6,8):test('scan'+str(k),a,r,limit=k)
        test('compete6',a+b[:6],r);test('compete8',a+b,r)
        test('mixed',a+b,r,mixed=True);test('mixedWide',a+b,r,limit=16,mixed=True)
        test('indexed',a+b,r,indexed=True);test('wide',a+b,r,limit=16)
        test('changed',a,inv);test('newFeature',a,other)
        for key in ('willing','opportunity','permitted'):test(key+'Off',a,r,True)
        new=[('a',x,rules[inv][x]) for x in zs]
        for k in (0,1,2,4,8):test('recheck'+str(k),a+new[:k],inv)
        for name,prior,target in [('new',[],r),('retained2',a+b[:6],r),('evicted',a+b,r),('moved2',a[:6]+b[:6]+a[6:],r),('cue2',a[6:],r),('staleCue2',a[6:],inv),('stale',a,inv),('staleNewFeature',a,other)]:
            practice=[('a',x,rules[target][x]) for x in zs]
            last_bad=max((i for i in range(9) if prediction(prior+practice[:i])!=target),default=-1)
            lag=last_bad+1;lags[name][lag]+=1
            if name=='new':fresh=lag
            if name in pairs:pairs[name]['faster' if lag<fresh else 'slower' if lag>fresh else 'equal']+=1
for k,row in report['tables'].items():
    assert sum(row[a] for a in ('correct','wrong','unknown','withheld'))==4096
    assert all(tables[k][n]==v for n,v in row.items()),k
assert lags==report['lags'] and pairs==report['paired']
print('PASS:',len(tables),'score rows,',len(lags),'lag distributions,',len(pairs),'paired comparisons')
