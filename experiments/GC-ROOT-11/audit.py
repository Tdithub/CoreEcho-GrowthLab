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
        key=tuple(r[k] for k in ('seed','d','world','policy'))
        assert key not in rows
        rows[key]=r['pick'],r['pred'],r['extra'],r['end']
def pack(seq):return sum(int(v)<<k for k,v in enumerate(seq))
train=(1<<256)-1; test=train<<256; universe=(1<<768)-1
bc=int.bit_count; stats=Counter(); traces=0
worlds='stable local pair triple'.split(); policies='single grow need'.split()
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
            residual=noise^(goal&test); cache={}
            for p in policies:
                k=pred=misses=changes=expanded=exact=offered=wide=0; picks=[]; extra=[]
                for t in range(256,512):
                    picks.append(k); b=1<<t; n=0
                    pred|=(base^cover(k))&b
                    if (residual^cover(k))&b:
                        misses+=1; window=4294967295<<(t-31)
                        def rank(j):return bc((cover(j)^residual)&window),width[j],j
                        current=rank(k)[0]; loss,_,lead=min(map(rank,basic|{k}))
                        if p=='grow' or p=='need' and current-loss<5 and current>=9:
                            expanded+=1; sub=residual&window
                            if sub not in cache:cache[sub]=generate(sub)
                            more=cache[sub]-{k}; n=len(more)
                            if n:
                                loss,_,lead=min(rank(lead),min(map(rank,more)))
                                if not offered and goal and any(cover(j)>>512==goal>>512 for j in more):offered=1
                        if current-loss>=5:
                            changes+=1; k=lead; wide+=width[k]>1
                            if goal and cover(k)>>512==goal>>512:exact=1
                    extra.append(n)
                trace=picks,format(pred>>256,'0256b')[::-1],extra,k
                if not preview:assert rows.pop((seed,d,w,p))==trace,(seed,d,w,p)
                traces+=1; err=(pred^base^goal)&test
                for i,v in enumerate([bc(goal&test),bc(err),bc(err&~goal),bc(err>>384),misses,expanded,sum(extra),changes,wide,offered,exact,(cover(k)^goal)>>512==0]):stats[w,p,i]+=v
                stats[w,p,'seed',seed]+=bc(err)
assert traces==3072 and not rows
print('world policy unchanged errors outside last128 misses expansions extras switches multiSwitches everOfferedExtraTarget everAdoptNonzeroTarget endExact')
for w,p in itertools.product(worlds,policies):print(w,p,*(stats[w,p,i] for i in range(12)))
for w in worlds:
    for p in policies[:2]:
        diffs=[stats[w,'need','seed',s]-stats[w,p,'seed',s] for s in range(1,33)]
        print(w,'need better tied worse vs',p,sum(v<0 for v in diffs),diffs.count(0),sum(v>0 for v in diffs))
print('traces',traces,'predictions',traces*256,'guardHits',len(hits),'homeEntries',len(os.listdir('.')))
assert not hits and not os.listdir('.')
