import sys
hits=[]
def guard(e,a):
    if e.startswith(('socket.','os.exec','os.system','subprocess.','os.spawn','os.posix_spawn','os.fork')):
        hits.append(e); raise RuntimeError(e)
sys.addaudithook(guard)
import os,json,itertools
from collections import Counter
from pathlib import Path
os.environ.pop('LC_CTYPE',None)
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()} and not os.listdir('.')
preview='--preview' in sys.argv
rows={}
if not preview:
    for row in json.loads(Path(__file__).with_name('results.json').read_bytes()):
        key=tuple(row[k] for k in ('seed','d','world','policy'))
        assert key not in rows
        rows[key]=(row['pick'],row['pred'],row['refit'])
worlds='stable once change blind'.split(); policies='keep always error cluster'.split()
full=(1<<512)-1; past=(1<<256)-1; bc=int.bit_count
stats=Counter(); delta=Counter(); n=0; initial=0
# Append every possible input after the stream to identify changes in the actual function.
def partition(bits):
    universe=(1<<768)-1
    halves=[[b,universe^b] for b in bits]
    return [[universe]]+halves+[[a&b for a in left for b in right] for left,right in itertools.combinations(halves,2)]
def fit(window,y):
    best=513
    for k,group in enumerate(cells):
        errors=0; pred=0
        for c in group:
            sub=c&window; ones=bc(sub&y); zeros=bc(sub)-ones
            if ones>zeros:pred|=c; errors+=zeros
            else:errors+=ones
        if errors<best:
            best=errors; result=k,pred
            if not best:break
    return result
for seed in range(1,33):
    state=seed; stream=[]
    for _ in range(2048):
        state=(1664525*state+1013904223)%4294967296
        stream.append(state//16777216)
    def pack(values):return sum(int(x)<<t for t,x in enumerate(values))
    bits=[pack(u//2**i%2 for u in stream[::4]) for i in range(8)]
    rare=pack(v<32 for v in stream[1::4])&(-1<<128)
    flip=pack(r<32 for r in stream[3::4]); probe=[pack(u>>i&1 for u in range(256)) for i in range(8)]
    for d in range(8):
        x=bits.copy(); x[(d+3)%8]=x[d]^rare
        cells=partition([a|(b<<512) for a,b in zip(x,probe)])
        old=x[d]^x[(d+1)%8]; new=(old&past)|(x[d]&~past); normal=old^flip
        base=fit(past,normal); initial+=base[1]>>512==probe[d]^probe[(d+1)%8]
        cache={}; stable={}
        for w,truth,y in zip(worlds,(old,old,new,new),(normal,(normal&~(1<<256))|((~old)&(1<<256)),new^flip,normal)):
            models=[]
            for t in range(256,512):
                window=4294967295<<(t-31); key=t,y&window
                if key not in cache:cache[key]=fit(window,y)
                models.append(cache[key])
            for p in policies:
                k,f=base; last=-1; mismatch=pred=actions=0; picks=[]; changes=0; exact=0; first=257
                for i,(nk,nf) in enumerate(models):
                    picks.append(k); bit=f>>(256+i)&1; pred|=bit<<i
                    miss=bit^(y>>(256+i)&1); mismatch|=miss<<i
                    count=bc(mismatch>>max(last+1,i-7))
                    if p=='always' or miss and (p=='error' or p=='cluster' and count>=3):
                        actions|=1<<i; last=i; changes+=(f^nf)>>512!=0; k,f=nk,nf
                        if f>>512==probe[d]:exact+=1; first=min(first,i+1)
                trace=picks,format(pred,'0256b')[::-1],format(actions,'0256b')[::-1]
                if w=='stable':stable[p]=trace
                if w=='blind':assert trace==stable[p]
                if w=='once':
                    delta[p]+=sum(a!=b for a,b in zip(trace[1],stable[p][1]))
                    if (flip>>256)&255==0:
                        delta[p,'isolated']+=1
                        delta[p,'wrong']+=bc((pred^(old>>256))&255)
                        delta[p,'refit']+=bc(actions&255)
                if not preview:assert rows.pop((seed,d,w,p))==trace,(seed,d,w,p)
                err=pred^(truth>>256)
                for m,v in enumerate((bc(err),bc(err&4294967295),bc(err>>32),bc(mismatch),bc(actions),changes,actions&1,first<=32,first<=256)):
                    stats[w,p,m]+=v
                n+=1
assert n==4096 and not rows
print('initial exact',initial,'/256; once vs stable predictions differing',*(delta[p] for p in policies))
for p in policies:print('isolated first8 traces errors refits',p,delta[p,'isolated'],delta[p,'wrong'],delta[p,'refit'])
print('world policy errors first32 last224 mismatches refits functionChanges refitAt257 reachedNewBy32 reachedNewBy256')
for w,p in itertools.product(worlds,policies):print(w,p,*(stats[w,p,m] for m in range(9)))
print('traces',n,'predictions',n*256,'guardHits',len(hits),'homeEntries',len(os.listdir('.')))
assert not hits and not os.listdir('.')
