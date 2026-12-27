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
        rows[key]=r['pick'],r['pred'],r['lead'],r['end']
def pack(seq):return sum(int(v)<<k for k,v in enumerate(seq))
train=(1<<256)-1; test=train<<256; universe=(1<<768)-1
bc=int.bit_count; stats=Counter(); traces=0
worlds='stable local false pair'.split(); policies='fast care single wait'.split()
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
        masks=[0]+sum(groups[1:],[]); assert len(masks)==129
        old=x[d]^x[(d+1)%8]; y0=old^noise
        def model(group):return sum(c for c in group if 2*bc(c&train&y0)>bc(c&train))
        base=min(map(model,groups),key=lambda f:bc((f^y0)&train))
        assert base==old
        one=x[(d+2)%8]; two=one&x[(d+4)%8]; local={}
        for w,goal,signal in zip(worlds,[0,one,0,two],[0,one,one,two]):
            residual=noise^(signal&test); cache={}
            for p in policies:
                k=pred=misses=changes=searches=right=first=0; picks=[]; leads=[]; last=256
                for t in range(256,512):
                    picks.append(k); b=1<<t; lead=-1
                    pred|=(base^masks[k])&b
                    if (residual^masks[k])&b:
                        misses|=b
                        if p!='wait' or bc(misses>>max(last,t-7))>=3:
                            last=t+1; searches+=1
                            if t not in cache:
                                window=4294967295<<(t-31)
                                loss=[bc((c^residual)&window) for c in masks]
                                cache[t]=loss,loss.index(min(loss)),loss.index(min(loss[:17]))
                            loss,wide,narrow=cache[t]; lead=narrow if p=='single' else wide
                            correct=(masks[lead]^signal)>>512==0
                            right+=correct
                            if searches==1:first=correct
                            if loss[k]-loss[lead]>=(1 if p=='fast' else 5):
                                changes+=1; k=lead
                    leads.append(lead)
                trace=picks,format(pred>>256,'0256b')[::-1],leads,k
                if w=='local':local[p]=trace
                if w=='false':assert local[p]==trace
                if p!='wait':
                    assert searches==bc(misses); traces+=1
                    if not preview:assert rows.pop((seed,d,w,p))==trace,(seed,d,w,p)
                err=(pred^base^goal)&test
                stats[w,p,'seed',seed]+=bc(err)
                if p=='care':
                    t0=(misses&-misses).bit_length()-257
                    stats[w,'firstChange']+=bool((picks+[k])[t0+1])
                    stats[w,'firstZero']+=leads[t0]==0
                for i,v in enumerate([bc(goal&test),bc(err),bc((err>>256)&4294967295),bc(err&~goal),bc(misses),searches,changes,first,right,(masks[k]^goal)>>512==0]):stats[w,p,i]+=v
assert traces==3072 and not rows
print('world policy unchangedErrors errors first32 outsideErrors misses searches switches firstLeadMatchesSignal allLeadsMatchingSignal endMatchesTruth')
for w,p in itertools.product(worlds,policies):print(w,p,*(stats[w,p,i] for i in range(10)))
for w in worlds:
    diffs=[stats[w,'care','seed',s]-stats[w,'wait','seed',s] for s in range(1,33)]
    print(w,'care firstZero firstChange better tied worse vs wait',stats[w,'firstZero'],stats[w,'firstChange'],sum(v<0 for v in diffs),diffs.count(0),sum(v>0 for v in diffs))
print('traces',traces,'predictions',traces*256,'extraWait',1024*256,'guardHits',len(hits),'homeEntries',len(os.listdir('.')))
assert not hits and not os.listdir('.')
