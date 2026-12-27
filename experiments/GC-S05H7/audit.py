import sys
hits=[]
def guard(event,args):
    if event.startswith(('socket.','subprocess.','os.exec','os.spawn','os.system','os.posix_spawn')):
        hits.append(event); raise RuntimeError(event)
sys.addaudithook(guard)
from pathlib import Path
from itertools import product
from collections import Counter,defaultdict
import json
policies='gap seek check explore always'.split()
keys='seed truth feedback book interest budget policy'.split()
expected={}; totals=defaultdict(Counter)
for s,t,n,b,i,k in product('none weak strong split'.split(),range(2),range(8),'same miss zero one'.split(),range(2),(1,3)):
    f=format(n,'03b'); first=n>>2
    old=None if s in ('none','split') else 0
    triggered=s!='strong' or first==1
    # Response table after exhausting the permitted search sequence.
    q,proposal={'same':(1,old),'miss':(min(k,2),t if k==3 else old),'zero':(1,0),'one':(1,1)}[b]
    for p,ask in zip(policies,[old is None,triggered,triggered,triggered or i,True]):
        a='Q'*q if ask else ''; y=proposal if ask else old
        if p in ('check','explore') and k==3 and a=='Q' and first!=y:
            a+='PP'; y=int(n in (3,5,6,7))
        expected[s,t,f,b,i,k,p]=(a,y)
        c=totals[k,p]; c['cases']+=1;c['ask']+=bool(a);c['cost']+=len(a)
        c['unknown' if y is None else 'right' if y==t else 'wrong']+=1
        if a.endswith('P'):
            c['practice']+=1
            if y!=proposal:c['resolved' if proposal is None else 'repair' if y==t else 'damage']+=1
        if s=='strong' and not first and i and k==3:
            c['blindFix' if t else 'blindLoss']+=y==1
for key,c in sorted(totals.items()):print(*key,dict(c))
# Matched cases: strong 0, initial observation 0, interest, budget 3.
# Enumerate likelihoods in integer units. Pr(truth=0)=.9; condition on first 0.
# Independent article correctness .8 or .99. Each observation correctness .9.
for quality in (80,99):
    for coupled in (False,True):
        mass=Counter()
        for t,j,n in product(range(2),range(2),range(4)):
            f=format(n,'03b')
            w=(1 if t else 9)*(quality if j==t else 100-quality)
            if coupled:w*= (1 if t else 9)*100 if not n else 0
            else:w*=9**f.count(str(t))
            mass['total']+=w
            for p in ['check','explore','always']:
                a,y=expected['strong',t,f,['zero','one'][j],1,3,p]
                mass[p]+=w*(y==t);mass[p+'Cost']+=w*len(a)
        print('quality',quality,'shared',coupled,'accuracy/cost',[(p,round(mass[p]/mass['total'],6),round(mass[p+'Cost']/mass['total'],6)) for p in ['check','explore','always']])
# Known erroneous vs correct independent article, missing initial rule.
# Contrast rechecking on conflict only with rechecking all and accepting the article.
for mode in ['independent','shared']:
    for t in (0,1):
        mass=Counter()
        for n in range(8):
            f=format(n,'03b')
            w=9**f.count(str(t)) if mode=='independent' else (900 if n==7*t else 100 if n==7*(1-t) else 0)
            a,y=expected['none',t,f,'zero',0,3,'check']
            mass['trigger']+=w*('P' in a); mass['change']+=w*y
            mass['unconditionalChange']+=w*(n.bit_count()>=2)
        print(mode,'article',('wrong' if t else 'right'),'per1000',dict(mass))
if '--preview' not in sys.argv:
    rows=json.loads(Path(__file__).with_name('results.json').read_bytes())
    for r in rows:
        key=tuple(r[x] for x in keys)
        assert expected.pop(key)==(r['actions'],r['final']),key
    assert not expected and len(rows)==5120
    print('5120 decisions verified')
assert not hits and not list(Path.cwd().iterdir())
print('guardHits=0 homeEntries=0')
