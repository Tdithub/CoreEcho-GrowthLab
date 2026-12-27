import sys
hits=[]
def guard(e,a):
    if e.startswith(('socket.','os.exec','os.system','subprocess.','os.spawn','os.posix_spawn','os.fork')):
        hits.append(e); raise RuntimeError(e)
sys.addaudithook(guard)
import os,json,itertools
from pathlib import Path
from collections import Counter
os.environ.pop('LC_CTYPE',None)
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()} and not os.listdir('.')
preview='--preview' in sys.argv
rows={}
if not preview:
    for r in json.loads(Path(__file__).with_name('results.json').read_bytes()):
        key=tuple(r[k] for k in ('seed','d','world'))
        assert key not in rows and len(r['rows'])==3
        rows[key]=r['anchor'],r['pool'],{a['policy']:(a['pick'],a['pred'],a['end']) for a in r['rows']}
def pack(seq):return sum(int(v)<<k for k,v in enumerate(seq))
train=(1<<256)-1; test=train<<256; universe=(1<<768)-1
bc=int.bit_count; stats=Counter(); traces=0
worlds='stable local pair triple'.split(); policies='drop short long'.split()
# Partition residual samples by successive coordinates. Each distinct nonempty
# extent gives one closed description: every coordinate constant on it.
def generate(s):
    if not s:return set()
    parts={s}
    for b in x:
        parts.update({u for z in parts for u in (z&b,z&~b) if u})
    codes=set()
    for z in parts:
        k=0
        for i,b in enumerate(x):
            v=b&z
            if not v:k|=256<<i
            elif v==z:k|=257<<i
        codes.add(k)
    assert len(codes)==len(parts)
    return codes-basic
basic={0}|{a<<i for i in range(8) for a in (256,257)}
width=[bc(k>>8) for k in range(65536)]
for seed in range(1,33):
    state=seed; stream=[]
    for _ in range(2048):
        state=(1664525*state+1013904223)%4294967296
        stream.append(state//16777216)
    raw=[pack(u>>i&1 for u in stream[::4]) for i in range(8)]
    rare=pack(v<32 for v in stream[1::4])&(-1<<128)
    noise=pack(v<32 for v in stream[3::4])
    for d in range(8):
        x=raw.copy(); x[(d+3)%8]=x[d]^rare
        x=[a|(pack(u>>i&1 for u in range(256))<<512) for i,a in enumerate(x)]
        halves=[[universe^a,a] for a in x]
        groups=[[universe]]+halves+[[a&b for a in l for b in r] for l,r in itertools.combinations(halves,2)]
        old=x[d]^x[(d+1)%8]; y0=old^noise
        def model(group):return sum(c for c in group if 2*bc(c&train&y0)>bc(c&train))
        base=min(map(model,groups),key=lambda f:bc((f^y0)&train))
        assert base==old
        masks={0:0}
        def cover(k):
            if k not in masks:
                a=universe
                for i,b in enumerate(x):
                    if k&(256<<i):a&=b if k&(1<<i) else ~b
                masks[k]=a
            return masks[k]
        one=x[(d+2)%8]; two=one&x[(d+4)%8]; three=two&x[(d+6)%8]
        for w,goal in zip(worlds,[0,one,two,three]):
            residual=noise^(goal&test); pool=set(); used={0}; k=0
            def rank(j):return bc((cover(j)^residual)&window),width[j],j
            def exact(j):return (cover(j)^goal)>>512==0
            for t in range(256,384):
                if not ((residual^cover(k))>>t&1):continue
                window=4294967295<<(t-31)
                current=rank(k)[0]; loss,_,lead=min(map(rank,basic|{k}))
                if current-loss<5 and current>=9:
                    more=generate(residual&window); pool.update(more)
                    loss,_,lead=min(map(rank,basic|more|{k}))
                if current-loss>=5:k=lead; used.add(k)
            pool-=used; anchor=k; fresh=((1<<128)-1)<<384
            target=any(map(exact,pool)); good=exact(anchor)
            assert not (target and good)
            if not preview:
                a,saved,checks=rows.pop((seed,d,w))
                assert (a,saved)==(anchor,sorted(pool))
            # Precompute each condition's mismatch bitmap; reject candidates
            # inconsistent with this observation only at retrieval time.
            wrong={j:(cover(j)^residual)&fresh for j in pool}
            original=(cover(anchor)^goal)&fresh
            for p in policies:
                k=anchor; picks=[]; pred=switch=rescued=0; touched=set()
                for t in range(384,512):
                    picks.append(k); bit=1<<t; pred|=(base^cover(k))&bit
                    if p=='drop' or not ((residual^cover(k))&bit):continue
                    window=((bit<<1)-1)&fresh
                    if p=='short':window&=4294967295<<(t-31)
                    eligible={j for j,z in wrong.items() if not z&bit}
                    loss,_,lead=min(map(rank,eligible|{k,anchor}))
                    if rank(k)[0]-loss>=5:
                        switch+=1; k=lead
                        if k!=anchor:
                            touched.add(k); rescued|=exact(k)
                trace=picks,format(pred>>384,'0128b')[::-1],k
                if not preview:assert checks.pop(p)==trace,(seed,d,w,p)
                traces+=1; err=(pred^base^goal)&fresh
                for i,v in enumerate([len(pool),bool(pool),good,target,bc(err),bc(original&~err),bc(err&~original),switch,len(touched),rescued,exact(k),good and not exact(k),target and exact(k),bc(err) if target else 0]):stats[w,p,i]+=v
                stats[w,p,'seed',seed]+=bc(err)
assert traces==3072 and not rows
print('world policy stored nonempty anchorExact targetInPool errors fixed harmed switches uniqueUsed everRecovered endExact lostExact endRecovered errorsIfTargetStored')
for w,p in itertools.product(worlds,policies):print(w,p,*(stats[w,p,i] for i in range(14)))
for w in worlds:
    for p in policies[:2]:
        diffs=[stats[w,'long','seed',s]-stats[w,p,'seed',s] for s in range(1,33)]
        print(w,'long better tied worse vs',p,sum(v<0 for v in diffs),diffs.count(0),sum(v>0 for v in diffs))
print('traces',traces,'predictions',traces*128,'guardHits',len(hits),'homeEntries',len(os.listdir('.')))
assert not hits and not os.listdir('.')
