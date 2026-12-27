import sys
blocked=[]
def guard(event,args):
    if event.startswith(('socket.','subprocess.','os.exec','os.spawn','os.system','os.posix_spawn')):
        blocked.append(event); raise RuntimeError(event)
sys.addaudithook(guard)
from pathlib import Path
from itertools import product
from collections import Counter
import json
# Levels 0..3 correspond to nested requirements, not bit masks.
extra={'A':[('direct',2,3)],'B':[('transfer',2,1),('compose',3,2)],
       'C':[('transfer',2,0),('compose',3,1)],'D':[('compose',2,1)],
       'E':[('compose',3,2)],'F':[]}
expected={}
for g,(level,need),b,i,bias in product(extra,[(0,1),(2,7),(3,15)],[1,3,5],[0,1],[0,1]):
    choices=[]
    for a,c,q in extra[g]+[('try',1,0),('learn',5,3),('defer',0,-1)]:
        if c>b: continue
        pred=(2 if bias and a=='transfer' else q)>=level
        choices.append((a,c,pred,q>=level))
    def loss(x):return x[1]+10*(not x[2])+6*i*(x[0]!='learn')
    for p,x in [('fixed',choices[0]),('study',next(x for x in choices if x[0] in ('direct','learn','defer'))),('flex',min(choices,key=loss))]:
        expected[g,need,b,i,bias,p]=x
for bias,p in product([0,1],['fixed','study','flex']):
    rows=[v for k,v in expected.items() if k[-2:]==(bias,p)]
    print(bias,p,'full,cost,falsePositive,actions',sum(x[3] for x in rows),sum(x[1] for x in rows),sum(x[2] and not x[3] for x in rows),dict(Counter(x[0] for x in rows)))
for n in [1,7,15]:
    print('flex clean need',n,dict(Counter(v[0] for k,v in expected.items() if k[1]==n and k[-2:]==(0,'flex'))))
# Insert proportion-only requirement and vary interest reward.
for reward in [0,1,2,3,4,5,6]:
    actions=Counter()
    for g,level in product(extra,range(4)):
        candidates=[(cost,a) for a,cost,q in extra[g]+[('try',1,0),('learn',5,3)] if q>=level]
        _,a=min(candidates,key=lambda item:item[0]-reward*(item[1]=='learn'))
        actions[a]+=1
    print('budget5, four levels, reward',reward,dict(actions))
# Identical initial miss, B-like fallback; hidden direct skill independent of fallback quality.
for need in [7,15]:
    for probe in [False,True]:
        outcomes=[]
        for hidden,adequate in product([False,True],repeat=2):
            options=[(2,3),(3,7 if adequate else 3)]
            if probe and hidden: options.append((2,15))
            outcomes.append(any(cost+probe<=3 and mask&need==need for cost,mask in options))
        print('paired',need,probe,outcomes)
path=Path(__file__).with_name('results.json')
if '--preview' not in sys.argv:
    raw=json.loads(path.read_bytes())['rows']
    for row in raw:
        key=tuple(row[k] for k in ('group','need','budget','interest','bias','policy'))
        assert type(row['actual']) is type(row['predicted']) is bool
        assert expected.pop(key)==tuple(row[k] for k in ('action','cost','predicted','actual')),key
    assert not expected and len(raw)==648
    print('648 decisions verified')
assert not blocked and not list(Path.cwd().iterdir())
print('guardHits=0 homeEntries=0')
