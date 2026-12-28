import sys
hits=[]
def guard(event,args):
    if event.startswith(('socket.','subprocess.','os.system','os.exec','os.spawn','os.posix_spawn','os.fork')):
        hits.append(event);raise RuntimeError(event)
sys.addaudithook(guard)
import os,json,itertools
from pathlib import Path
from collections import Counter
from fractions import Fraction
os.environ.pop('LC_CTYPE',None)
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()} and not os.listdir('.')
root=Path(__file__).parent
rows=iter(json.loads((root/'results.json').read_bytes()))
images=[[8,8,8,127,8,8,8],[0,0,0,2,0,0,0],[1,0,0,0,0,0,0],[1,1,1,1,1,1,15]]
images += [r['rows'] for r in json.loads((root.parent/'pixel-stamps/results.json').read_bytes())['work']]
def draw(img,h):
    out=[0]*7
    for y,line in enumerate(img):
        for x in range(7):
            if line>>x&1:
                u,v=[(x,y),(6-y,x),(6-x,6-y),(y,6-x),(6-x,y),(6-y,6-x),(x,6-y),(y,x)][h]
                out[v]+=1<<u
    return tuple(out)
table=[[draw(im,h) for im in images] for h in range(8)]
# Compose the eight transformations algebraically rather than executing pixel tools.
paths=[]
for depth in range(1,5):
    for path in itertools.product('ft',repeat=depth):
        mirror=rot=0
        for op in path:
            if op=='f':mirror^=1;rot=-rot
            else:rot+=1
        paths.append((4*mirror+rot%4,depth))
assert len(set(i for i,d in paths))==8
count=0
stats=[Counter(),Counter()];order=list(itertools.permutations(range(4)))
for h,p,drop in itertools.product(range(8),range(4),range(2)):
    if drop and p==3:continue
    pool=[j for j in range(4-drop) if j!=p];c=stats[drop]
    feasible=[t for t in table if t[p]==table[h][p]]
    splits={j:len({t[j] for t in feasible}) for j in pool}
    pick=max(pool,key=splits.get) if max(splits.values())>1 else -1
    c['pick',p,pick]+=1;c['ask']+=pick!=-1;c['cases']+=1
    scores={};cost={}
    for policy in [-2,-1,*pool]:
        chosen=pick if policy==-2 else policy
        a,b,d,m,q,out,calls=next(rows);count+=1
        assert (a,b,d,m,q)==(h,p,drop,policy,chosen)
        # The newest demonstration is checked first, with short-circuit failure.
        inputs=[chosen,p] if chosen!=-1 else [p];n=0
        for i,length in paths:
            for j in inputs:
                n+=length
                if table[i][j]!=table[h][j]:break
            else:break
        assert calls==5*(n+length) and out==list(map(list,table[i][4:]))
        scores[policy]=sum(x==y for x,y in zip(table[i][4:],table[h][4:]));cost[policy]=calls
    for name,policy in [('selected',-2),('skip',-1),('first',pool[0])]:
        c[name]+=scores[policy];c[name+'Cost']+=cost[policy]
    for name,values in [('random',scores),('randomCost',cost)]:
        c[name]+=Fraction(sum(values[j] for j in pool),len(pool))
        c['matched'+name]+=values[-1] if pick==-1 else Fraction(sum(values[j] for j in pool),len(pool))
    for perm in order:c[perm]+=scores[next(j for j in perm if j in pool)]
    c['p',p]+=scores[-2];c['old',p]+=scores[-1]
assert next(rows,None) is None
for drop,c in enumerate(stats):
    print('drop',drop,'cases',c['cases'],'asked',c['ask'],'tests',5*c['cases'])
    for name in ['skip','first','random','matchedrandom','selected']:print(name,c[name],c[name+'Cost'])
    print('fixed order range',min(c[p] for p in order),max(c[p] for p in order))
    for p in range(4-drop):print('initial',p,'choice counts',[(q,c['pick',p,q]) for q in range(-1,4) if c['pick',p,q]],'skip vs selected',c['old',p],c['p',p])
print('rows',count,'guardHits',len(hits),'homeEntries',len(os.listdir('.')));assert not hits and not os.listdir('.')
