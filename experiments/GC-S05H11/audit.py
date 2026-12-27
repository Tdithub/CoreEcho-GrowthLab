import sys
hits=[]
def guard(event,args):
    if event.startswith(('socket.','subprocess.','os.exec','os.spawn','os.system','os.posix_spawn')):
        hits.append(event);raise RuntimeError(event)
sys.addaudithook(guard)
import os,json,itertools
from pathlib import Path
from collections import Counter
os.environ.pop('LC_CTYPE',None)
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()} and not os.listdir('.')
I=range(4); B=range(2); product=itertools.product
rules=[(a,)*4 for a in I]+[r for a,b in product(I,repeat=2) for r in [(a,a,b,b),(a,b,a,b)]]
keys=list(product(I,B,['source','raw'],['full','erase'],range(3)))
def derive(k,b,mode,view,phase):
    old=3*b; new=3-old; split=2-b; other=1+b; alt=(k+1)%4
    def loss(r):
        wrong=int(r[old]!=k)
        if view=='full':
            wrong*=2
            wrong+=(1 if mode=='source' else 6)*(r[new]==k)
            wrong+=int(phase>=1 and r[split]==k)
        return wrong+int(phase==2 and r[split]!=alt)
    low=min(map(loss,rules)); best=[r for r in rules if loss(r)==low]
    votes=[Counter(col) for col in zip(*best)]
    pick=[min(v,key=lambda a:(-v[a],a)) for v in votes]
    pred=[a if len(v)==1 else -1 for a,v in zip(pick,votes)]
    truth=[k if i//2==b else alt for i in I]
    return dict(fit=[low,len(best)],pred=pred,act=pick,transfer=[3-a for a in pick]),truth,other,split,best
if '--preview' not in sys.argv:
    rows=json.loads(Path(__file__).with_name('results.json').read_bytes());assert len(rows)==len(keys)
    seen=set()
    for r in rows:
        key=tuple(r[n] for n in ('k','b','mode','view','phase'));assert key not in seen
        expected=derive(*key)[0];assert all(json.dumps(r[n])==json.dumps(v) for n,v in expected.items()),(key,expected,r)
        seen.add(key)
    assert set(keys)==seen; print('verified',len(keys))
print('phase view: unanimous, act, remap, unchanged buttons /32; unseen act /8; models per case')
for p,v in product(range(3),['full','erase']):
    counts=Counter()
    for k,b in product(I,B):
        d,t,u,s,models=derive(k,b,'source',v,p)
        assert d==derive(k,b,'raw',v,p)[0]
        for i in I:
            assert d['pred'][i] in (-1,t[i]);counts['certain']+=d['pred'][i]!=-1
            counts['act']+=d['act'][i]==t[i];counts['remap']+=3-d['transfer'][i]==t[i]
            counts['copy']+=3-d['act'][i]==t[i]
        counts['unseen']+=d['act'][u]==t[u]
        if p==2:
            assert d['act']==t
            exception=t.copy();exception[u]=(t[u]+2)%4
            assert all(t[i]==exception[i] for i in I if i!=u) and d['act'][u]!=exception[u]
    print(p,v,*[counts[n] for n in ('certain','act','remap','copy','unseen')],len(models))
print('phase 2 unseen exception: 0/8; same training, source full')
# One more observation after phase 0. Select the most even split, tie-break by index then tool.
for strategy in ('repeat','split','random'):
    unique=axis=total=0
    for k,b,world in product(I,B,['x','z']):
        d,t,u,s,M=derive(k,b,'source','full',0)
        if world=='z':t[1],t[2]=t[2],t[1]
        def balance(q):
            i,a=q;n=sum(r[i]==a for r in M);return abs(len(M)-2*n)
        Q=list(product(I,I));queries={'repeat':[(3*b,k)],'split':[min(Q,key=balance)],'random':Q}[strategy]
        for i,a in queries:
            left=[r for r in M if (r[i]==a)==(t[i]==a)]
            assert tuple(t) in left
            total+=1;unique+=len(left)==1;axis+=all((r[0]==r[1])==(world=='x') for r in left)
    print(strategy,'unique rule, axis identified, trials',unique,axis,total)
# Conflicting evidence after phase 2: branch-local exception vs refitting just one axis.
for weight in (1,6):
    kept=fixed=conflict=0
    for k,b in product(I,B):
        _,t,u,s,_=derive(k,b,'source','full',2)
        def loss(r):
            return 2*(r[3*b]!=k)+(r[3-3*b]==k)+(r[s]==k)+(r[s]!=t[s])+weight*(r[u]==k)
        m=min(map(loss,rules));winners=[r for r in rules if loss(r)==m]
        conflict+=m>0;kept+=all(r[3*b]==k for r in winners);fixed+=all(r[u]!=k for r in winners)
        print('example',weight,winners) if k==b==0 else None
    print('exception failure weight',weight,'conflict, old success retained by all, new failure respected by all /8',conflict,kept,fixed)
assert not hits and not os.listdir('.')
print('guardHits=0 homeEntries=0')
