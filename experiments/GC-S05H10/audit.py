import sys
hits=[]
def guard(e,a):
    if e.startswith(('socket.','subprocess.','os.exec','os.spawn','os.system','os.posix_spawn')):
        hits.append(e);raise RuntimeError(e)
sys.addaudithook(guard)
import os,json,itertools
from pathlib import Path
assert os.environ.pop('LC_CTYPE','C.UTF-8') in ('C.UTF-8','C.utf8','UTF-8')
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()} and not os.listdir('.')
I=range(4); W='hit wrong silent sham'.split(); P='clock cue mix'.split()
def simulate(j,s,c,w,p,repeat=False,order=I):
    q=[-1]*12;a=q.copy();f=[None]*12
    q[s]={'hit':j,'wrong':(j+1)%4,'silent':-1,'sham':j}[w]
    for t in range(2,12,3):
        tried=[i for i in a if i>=0]
        if tried and max(x for x in f if x is not None)>0:i=tried[-1]
        elif len(tried)>=2:continue
        elif p!='clock' and q[t-1]>=0 and (repeat or q[t-1] not in tried):i=q[t-1]
        elif p!='cue' and t in (5,11):i=next(x for x in order if x not in tried)
        else:continue
        a[t]=i;f[t]=5*int(t>=s and i==j and w!='sham')-c
    return q,a,f
cases=list(itertools.product(I,(1,4,7),(1,3),W,P))
if '--preview' not in sys.argv:
    rows=json.loads(Path(__file__).with_name('results.json').read_bytes());seen=set()
    for r in rows:
        k=tuple(r[x] for x in ('target','onset','cost','world','policy'))
        v=tuple(r[x] for x in ('cues','actions','feedback'))
        assert k not in seen and all(type(x) is int for x in (*k[:3],*v[0],*v[1])) and all(x is None or type(x) is int for x in v[2])
        assert v==simulate(*k,repeat=True),k
        seen.add(k)
    assert seen==set(cases);print('verified',len(seen)*12)
def metrics(rows):
    vals=[[x for x in f if x is not None] for q,a,f in rows]
    return (sum(any(x>0 for x in v) for v in vals),sum(sum(x<0 for x in v)+int(any(x>0 for x in v)) for v in vals),sum(map(sum,vals)))
print('discoveries, probes, net per 12')
for w,c in itertools.product(W,(1,3)):
    for p in P:
        ks=[k for k in cases if k[2:]==(c,w,p)]
        m=metrics([simulate(*k,repeat=True) for k in ks]);print(w,c,p,m)
        if p=='mix':print('  forbid retry',metrics([simulate(*k) for k in ks]))
# One forced probe, matched count. Identify timing vs targeting, no reuse in this control.
for w in W:
    for timing,aim in itertools.product(('fixed5','next'),('blind','linked')):
        scores=[]
        for o in itertools.permutations(I):
            n=0
            for j,s in itertools.product(I,(1,4,7)):
                q=simulate(j,s,1,w,'clock')[0]
                t=5 if timing=='fixed5' else next((b for b in (2,5,8) if q[b-1]>=0),11)
                recalled=max(q[:t]);i=recalled if aim=='linked' and recalled>=0 else o[0]
                n+=int(i==j and s<t and w!='sham')
            scores.append(n)
        print('one',w,timing,aim,min(scores),max(scores))
for j,s,c in itertools.product(I,(1,4,7),(1,3)):
    u,v=[simulate(j,s,c,w,'cue') for w in ('hit','sham')]
    assert u[0]==v[0] and u[1][:s+2]==v[1][:s+2] and u[2][:s+1]==v[2][:s+1]
    assert u[2][s+1]>0>v[2][s+1] and max(v[1][s+2:])==-1
print('matched before outcome: 24 pairs')
assert not hits and not os.listdir('.')
print('guardHits=0 homeEntries=0')
