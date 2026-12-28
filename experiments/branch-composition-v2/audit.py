import sys
hits=[]
def guard(e,a):
    if e.startswith(('socket.','subprocess.','os.system','os.exec','os.spawn','os.posix_spawn','os.fork')):
        hits.append(e);raise RuntimeError(e)
sys.addaudithook(guard)
import os,json,itertools
from collections import defaultdict,Counter
from pathlib import Path
os.environ.pop('LC_CTYPE',None)
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()} and not os.listdir('.')
root=Path(__file__).parent
def load(path):return json.loads((root/path).read_bytes())
prev=[r for r in load('../branch-composition-v1/results.json') if r[2]=='split']
assert len(prev)==1616
rows=iter(load('results.json'))
# Independently construct whole vectors, then look up candidates by example.
def transform(a,i):
    if i=='0':return bytes((v+1)&63 for v in a)
    if i=='1':return bytes(v^63 for v in a)
    if i=='2':return bytes((v+v+v)&63 for v in a)
    return bytes((v>>3)|((v&7)<<3) for v in a)
base={};extended={};index=defaultdict(list)
for ops in itertools.product('0123',repeat=4):
    p=''.join(ops);mid=transform(transform(range(64),p[0]),p[1])
    base[p]=tuple(transform(mid,i) for i in p[2:])
    for h in '0123':extended[p+h]=tuple(transform(a,h) for a in base[p])
def project(pair,r):return pair if r==2 else (pair[r],)
def sample(pair,r,x):return tuple(a[x] for a in project(pair,r))
for p,v in extended.items():
    for r in range(3):
        for x in range(8,16):index[r,x,sample(v,r,x)].append(p)
stats=defaultdict(Counter);checked=0
for n,(goal,start,_,log,old) in enumerate(prev):
    x,u=start+8,start+16
    for r,h in itertools.product(range(3),range(4)):
        target=extended[goal+str(h)];inherited=project(base[goal],r)==project(base[old],r)
        matches=index[r,x,sample(target,r,x)]; preferred=[p for p in matches if p[:4]==old]
        decisions={}
        for m in ('lock','repair','fresh'):
            if m=='lock':pool=preferred
            elif m=='repair':pool=sorted(matches,key=lambda p:p[:4]!=old)
            else:pool=matches
            trial=ok=choice=None
            if pool:
                trial=pool[0];prediction=sample(extended[trial],r,u)
                ok=int(prediction==sample(target,r,u))
                choice=next((p for p in pool if (sample(extended[p],r,u)==prediction)==bool(ok)),None)
            actual=next(rows);assert actual==[n,r,h,m,len(pool),trial,ok,choice],actual
            checked+=1
            success=choice is not None and project(extended[choice],r)==project(target,r)
            decisions[m]=success
            for key in [(r,m),('total',m)]:
                c=stats[key];c['cases']+=1;c['trials']+=trial is not None;c['failed']+=ok==0
                c['empty']+=choice is None;c['exact']+=success;c['parentBad']+=not inherited
                c['recovered']+=not inherited and success;c['lost']+=inherited and not success
                c['same']+=choice is not None and choice[:4]==old
                c['sameBad']+=choice is not None and choice[:4]==old and not inherited and success
                c['partial']+=base[goal]!=base[old] and inherited and success
                c['candidates']+=len(pool)
        for label in (r,'total'):
            for m in ('lock','fresh'):
                c=stats[label,'repair'];c['gain_'+m]+=decisions['repair'] and not decisions[m]
                c['loss_'+m]+=not decisions['repair'] and decisions[m]
assert next(rows,None) is None and checked==58176
for key,c in stats.items():print(*key,dict(c))
print('checked',checked,'guardHits',len(hits),'homeEntries',len(os.listdir('.')));assert not hits and not os.listdir('.')
