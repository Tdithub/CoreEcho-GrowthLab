import sys
hits=[]
def guard(e,a):
    if e.startswith(('socket.','subprocess.','os.system','os.exec','os.spawn','os.posix_spawn','os.fork')):
        hits.append(e);raise RuntimeError(e)
sys.addaudithook(guard)
import os,json,itertools
from collections import Counter,defaultdict
from functools import lru_cache
from pathlib import Path
os.environ.pop('LC_CTYPE',None)
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()} and not os.listdir('.')
root=Path(__file__).parent
def load(f):return json.loads((root/f).read_bytes())
past=load('../skill-bud/results.json');rows=iter(load('results.json'))
T={'':bytes(range(64))}
for n in range(1,5):
    for code in itertools.product('0123',repeat=n):
        p=''.join(code);i=int(p[-1]);T[p]=bytes(((x+1)&63,x^63,(x+x+x)&63,(x>>3)|((x&7)<<3))[i] for x in T[p[:-1]])
paths=list(T)[1:]
def near(p,q):
    if len(p)==len(q):return sum(a!=b for a,b in zip(p,q))==1
    if len(p)>len(q):p,q=q,p
    return len(q)==len(p)+1 and any(q[:j]+q[j+1:]==p for j in range(len(q)))
@lru_cache(None)
def order(parents,mode):
    seq=list('0123')
    for p in parents:
        if mode=='base':seq.extend(q for q in paths if q[:-1]==p)
        elif mode=='dual':seq.extend(q for q in paths if q[:-1]==p or q[1:]==p)
        else:seq.extend([p]+[q for q in paths if near(p,q)])
    return list(dict.fromkeys(seq+paths))
def solve(target,s,parents,mode):
    attempts=[];calls=0
    for checked,p in enumerate(order(parents,mode),1):
        for x in (s+24,s+32,s+40):
            calls+=len(p);ok=T[p][x]==T[target][x]
            if x==s+40:attempts.append([p,ok])
            if not ok:break
        if len(attempts)==2 or (attempts and attempts[-1][1]):break
    return [attempts,checked,calls]
def history(r):return tuple(dict.fromkeys(z[0][-1][0] for z in (r[3],r[2]) if z[0][-1][1]))
def exact(r,target):return r[0][-1][1] and T[r[0][-1][0]]==T[target]
stats=defaultdict(Counter);examples={};N=0
for i,old in enumerate(past):
    p,s,children=next(rows);assert [p,s]==old[:2] and len(children)==6
    parents=history(old);other=history(past[(i+8*17)%len(past)])
    a=str(s%4);j=str((int(p[1])+1+s%3)%4)
    targets=[p+a,a+p,p[:1]+a+p[1:],p[:1]+j+p[2],p[::2],p.translate(str.maketrans('0123','1230'))]
    for label,target,(given,base,edit) in zip(['append','prepend','insert','replace','delete','change'],targets,children):
        assert given==target and base==solve(target,s,parents,'base') and edit==solve(target,s,parents,'edit'),(i,label)
        N+=1;dual=solve(target,s,parents,'dual');foreign=solve(target,s,other,'edit')
        for group in (label,'all','aligned' if any(T[q]==T[p] for q in parents) else 'other'):
            c=stats[group];c['cases']+=1
            for name,r in [('base',base),('edit',edit),('dual',dual),('foreign',foreign)]:
                c[name]+=exact(r,target);c[name+'Calls']+=r[2];c[name+'Tries']+=len(r[0])
            x,y=exact(base,target),exact(edit,target);c['gain']+=y and not x;c['loss']+=x and not y
            if x and y:c['common']+=1;c['baseCommon']+=base[2];c['editCommon']+=edit[2]
        if x!=y:examples.setdefault('gain' if y else 'loss',(p,s,parents,target,base,edit))
assert len(past)==512 and next(rows,None) is None and N==3072
for group,c in stats.items():print(group,dict(c))
for name,row in examples.items():print(name,row)
for snap,target in zip(load('../skill-bud/snapshots.json'),['0000','2233']):
    a=snap['events'][-1]['attempts'][-1];p=''.join(a['path']);assert a['ok']
    print('checkpoint',p,'matches',sum(x==y for x,y in zip(T[p],T[target])),
          'exact neighbors',[q for q in paths if near(p,q) and T[q]==T[target]])
    if T[p]!=T[target]:
        seen={p};front={p};depth=0
        while not any(T[q]==T[target] for q in front):
            depth+=1
            front={q for q in paths if q not in seen and any(near(a,q) for a in front)}
            assert front
            seen.update(front)
        print('minimum edits',depth,'matching paths',sorted(q for q in front if T[q]==T[target]))
print('verified',N,'guardHits',len(hits),'homeEntries',len(os.listdir('.')));assert not hits and not os.listdir('.')
