import sys
hits=[]
def guard(e,a):
    if e.startswith(('socket.','os.exec','os.system','subprocess.','os.spawn','os.posix_spawn','os.fork')):
        hits.append(e); raise RuntimeError(e)
sys.addaudithook(guard)
import json,os,itertools
from collections import Counter,defaultdict
from pathlib import Path
os.environ.pop('LC_CTYPE',None)
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()} and not os.listdir('.')
preview='--preview' in sys.argv
rows={}
if not preview:
    for row in json.loads(Path(__file__).with_name('results.json').read_bytes()):
        key=tuple(row[k] for k in ('d','q','b','seed','mode','n'))
        assert key not in rows
        rows[key]=row
bits=list(itertools.product(range(2),repeat=3))
T={x:tuple(v for a in x for v in (a,1-a)) for x in bits}
N=(10,100,1000,10000)
counts=defaultdict(Counter); first=Counter(); times=[]; checked=0
for mode,seed in itertools.product(('same','rare','mix'),range(1,17)):
    stream=[]; s=seed
    for _ in range(N[-1]):
        s=(1664525*s+1013904223)%4294967296
        r,a,w=map(int,format(s,'032b')[:3]); flip=int({'same':False,'rare':s//1048576%1024==0,'mix':w}[mode])
        stream.append((r,a,flip))
    if mode=='rare':times.append(next((i for i,e in enumerate(stream,1) if e[2]),None))
    for d,q,b in itertools.product(range(3),(1,2),range(2)):
        j=(d+q)%3; lock=2*d+b; room=2*j+b
        def score(h,f):return sum(T[x][h]==T[x][lock] for x in bits if x[d]^x[j]==f)
        seen=Counter(); live=list(range(6)); ok=swaps=0
        for n,(r,a,f) in enumerate(stream,1):
            u=[a]*3; u[j]=r; u[d]=r^f; x=tuple(u); y=T[x][lock]
            before=live[0]; success=(T[x][before] if n>1 else 0)==y; ok+=success
            if mode=='rare' and f and not swaps:
                assert set(live)=={lock,room} and T[x].count(y)==3
            if x not in seen:live=[k for k in live if T[x][k]==y]
            h=live[0]
            if mode=='rare' and f and not swaps:
                alone=T[x].index(y)
                first.update(total=1,wrong=int(not success),old_room=int(before==room),changed=int(before!=h),unique=int(len(live)==1),only_new_lock=int(alone==lock),both_lock=int(h==lock),only_new_old_hits=sum(m for v,m in seen.items() if T[v][alone]==T[v][lock]),old_n=n-1,both_old_hits=sum(m for v,m in seen.items() if T[v][h]==T[v][lock]))
            seen[x]+=1; swaps+=f
            if n not in N:continue
            loss=[sum(m for v,m in seen.items() if T[v][k]!=T[v][lock]) for k in range(6)]
            if not preview:
                row=rows.pop((d,q,b,seed,mode,n)); assert json.dumps([row[k] for k in ('swaps','ok','loss','h')])==json.dumps([swaps,ok,loss,h]),row
            checked+=1
            c=counts[mode,n]; unseen=set(bits)-seen.keys()
            c.update(ok=ok,exposed=int(swaps>0),single=int(len(live)==1),lock=int(h==lock),normal=score(h,0),swap=score(h,1),novel=sum(T[v][h]==T[v][lock] for v in unseen),novel_n=len(unseen))
assert checked==2304 and not rows
for (mode,n),c in counts.items():print(mode,n,dict(c))
print('rare first swap by seed',times);print('first swap',dict(first));print('checkpoints',checked,'guardHits',len(hits),'homeEntries',len(os.listdir('.')))
assert not hits and not os.listdir('.')
