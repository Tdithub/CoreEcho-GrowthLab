import sys
hits=[]
def guard(e,a):
    if e.startswith(('socket.','subprocess.','os.system','os.exec','os.spawn','os.posix_spawn','os.fork')):
        hits.append(e);raise RuntimeError(e)
sys.addaudithook(guard)
import os,json,itertools
from collections import Counter,defaultdict
from pathlib import Path
os.environ.pop('LC_CTYPE',None)
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()} and not os.listdir('.')
root=Path(__file__).parent;rows=iter(json.loads((root/'results.json').read_bytes()))
def op(i,x):return [(x+1)&63,63-x,3*x&63,(x>>3)|(x&7)<<3][int(i)]
def forward(p,x):
    mid=op(p[1],op(p[0],x));return (op(p[2],mid),op(p[3],mid))
table={};targets={};ends={};limited=[]
for parts in itertools.product('0123',repeat=4):
    p=''.join(parts);v=tuple(forward(p,x) for x in range(64));table[p]=v;targets.setdefault(v,p)
    if ends.setdefault(tuple(z[0] for z in v),p[:3])==p[:3]:limited.append(p)
assert len(limited)==176
stats=defaultdict(Counter);examples={}
for goal,target in targets.items():
    for x in range(8):
        for mode in ('one','fixed','split','limited'):
            t,start,m,log,choice=next(rows);assert (t,start,m)==(target,x,mode)
            c=stats[m];c['cases']+=1;allowed=limited if m=='limited' else table
            pool=[p for p in allowed if table[p][x]==goal[x]];seen={x};checks=[]
            for j in range(2 if m!='one' else 0):
                if len(pool)<2:break
                p=pool[0];u=x+j+1
                if m!='fixed':
                    diffs=[sum(table[p][k]!=table[q][k] for q in pool) for k in range(64)]
                    if max(diffs)==0:break
                    u=min(range(64),key=lambda k:abs(2*diffs[k]-len(pool)))
                pred=table[p][u];ok=pred==goal[u];seen.add(u)
                checks.append([u,p,64*pred[0]+pred[1],ok]);c['attempts']+=1;c['failures']+=not ok
                if ok:pool=[q for q in pool if table[q][u]==pred]
                else:pool=[q for q in pool if table[q][u]!=pred]
            assert log==checks and choice==next(iter(pool),None)
            c['abstain']+=choice is None
            c['exact']+=choice is not None and table[choice]==goal
            for u in range(64):
                if u not in seen:
                    c['unseen']+=1;c['right']+=choice is not None and table[choice][u]==goal[u]
            if log and not log[0][-1] and choice and table[choice]==goal:examples.setdefault(m,(target,x,goal[x],log,choice))
assert next(rows,None) is None
print('targets',len(targets))
for m,c in stats.items():print(m,dict(c),examples.get(m))
print('guardHits',len(hits),'homeEntries',len(os.listdir('.')));assert not hits and not os.listdir('.')
