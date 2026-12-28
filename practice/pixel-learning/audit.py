import sys
hits=[]
def guard(event,args):
    if event.startswith(('socket.','subprocess.','os.system','os.exec','os.spawn','os.posix_spawn','os.fork')):
        hits.append(event);raise RuntimeError(event)
sys.addaudithook(guard)
import os,json,itertools
from fractions import Fraction
from collections import Counter,defaultdict
from pathlib import Path
os.environ.pop('LC_CTYPE',None)
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()} and not os.listdir('.')
root=Path(__file__).parent
def load(f):return json.loads((root/f).read_bytes())
def pixels(rows):return frozenset((x,y) for y,r in enumerate(rows) for x in range(7) if (r>>x)&1)
def transform(img,h):
    return frozenset(((x,y),(6-y,x),(6-x,6-y),(y,6-x),(6-x,y),(6-y,6-x),(x,6-y),(y,x))[h] for x,y in img)
pool=list(map(pixels,[[8,8,8,127,8,8,8],[0,0,0,2,0,0,0],[1,1,1,1,1,1,15],
                     [65,0,0,0,0,0,65],[1,0,0,0,0,0,0],[3,1,5,0,0,0,0]]))
tests=[pixels(r['rows']) for r in load('../pixel-stamps/results.json')['work']]
orbits=[{transform(q,h) for h in range(8)} for q in pool]
assert [len(g) for g in orbits]==[1,4,8]*2 and len(set.union(*orbits))==26
features={v:len(g) for g in orbits for v in g}
# First representative of each distinct transform in framework short-chain order.
reps=[];spent=0
for n in range(1,5):
    for seq in itertools.product('ft',repeat=n):
        r=m=0
        for op in seq:
            if op=='t':r+=1
            else:r=-r;m^=1
        spent+=n;reps.append((4*m+r%4,spent+n))
def stream(s):
    def draw():
        nonlocal s
        s=(s*1664525+1013904223)%4294967296;return s//16777216
    for t in range(96):
        a,b,c,d=[draw() for _ in range(4)];offset=3 if 32<=t<64 else 0
        yield [transform(pool[offset+(b+i)%3],c%8) for i in range(3)],a%8,tests[d%5]
def replay(env,m,stress):
    bank=defaultdict(list);out=[]
    for t,(imgs,h,target) in enumerate(env):
        if m=='reset' and t%32==0:bank.clear()
        f=[features[im] for im in imgs];keys=imgs if m=='exact' else f
        def rating(i):
            obs=bank[keys[i]];return Fraction(1+sum(obs),2+len(obs))
        if m=='first':pick=0
        elif m=='cycle':pick=t%3
        elif m=='split':pick=f.index(8)
        else:pick=max(range(3),key=rating)
        img=imgs[pick];kind=f[pick]
        # Exploratory stress only: corrupted demonstrations, not corrupted test feedback.
        demo=(h+1)%8 if stress and 32<=t<64 and kind==8 else h
        y=transform(img,demo)
        choice,calls=next((j,c) for j,c in reps if transform(img,j)==y)
        ok=int(transform(target,choice)==transform(target,h))
        bank[keys[(pick+(m=='wrong'))%3]].append(ok)
        out.append((pick,ok,calls,kind))
    return out
rows=iter(load('results.json'));modes='first cycle exact learn reset wrong split'.split()
for stress in (False,True):
    totals=Counter();delta=Counter()
    for s in range(1,33):
        env=list(stream(s));logs={m:replay(env,m,stress) for m in modes}
        for m,log in logs.items():
            if not stress:
                picks,oks,calls,_=zip(*log)
                assert next(rows)==[s,m,''.join(map(str,picks)),''.join(map(str,oks)),list(calls)],(s,m)
            for t,(_,ok,cost,kind) in enumerate(log):
                block=t//32
                totals[m,block]+=ok;totals[m,'calls']+=cost
                totals[m,block,'early']+=ok*(t%32<8);totals[m,block,'eight']+=kind==8
                delta[m,block,s]+=logs['learn'][t][1]-ok
    print('stress',stress,'correct/1024; early/256; picked8/1024; practice calls; learn W/T/L')
    for m in modes:
        triples=[]
        for block in range(3):
            ds=[delta[m,block,s] for s in range(1,33)]
            triples.append((sum(v>0 for v in ds),ds.count(0),sum(v<0 for v in ds)))
        print(m,[totals[m,k] for k in range(3)],[totals[m,k,'early'] for k in range(3)],
              [totals[m,k,'eight'] for k in range(3)],totals[m,'calls'],triples)
assert next(rows,None) is None and not hits and not os.listdir('.')
print('checked',32*7*96,'guardHits',len(hits),'homeEntries',len(os.listdir('.')))
