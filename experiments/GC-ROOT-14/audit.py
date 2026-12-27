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
root=Path(__file__).parent; preview='--preview' in sys.argv
rows={}; source={}
for r in json.loads((root.parent/'GC-ROOT-13/results.json').read_bytes()):
    key=r['seed'],r['d'],r['world']; assert key not in source
    source[key]={a['policy']:int(a['pred'][::-1],2) for a in r['rows']}
if not preview:
    for r in json.loads((root/'results.json').read_bytes()):
        key=tuple(r[k] for k in ('seed','d','world','start','policy')); assert key not in rows
        rows[key]=r['pick'],r['pred'],r['end']
def pack(seq):return sum(int(v)<<k for k,v in enumerate(seq))
methods='recall fresh mix edit'.split(); policies='hold all recent margin wrong'.split(); worlds='stable triple narrow broaden'.split()
stats=Counter(); bc=int.bit_count; count=0
for seed in range(1,33):
    state=seed; stream=[]
    for _ in range(2048):
        state=(1664525*state+1013904223)%4294967296; stream.append(state//16777216)
    bits=[pack(u>>i&1 for u in stream[1536::4]) for i in range(8)]
    noise=pack(u<32 for u in stream[1539::4])
    for d in range(8):
        x=bits[d:]+bits[:d]; base=x[0]^x[1]; pair=x[2]&x[4]; triple=pair&x[6]
        for w,delta in zip(worlds,[0,triple,triple,pair]):
            truth=base^delta; data=source.pop((seed,d,w)); preds=[data[m] for m in methods]
            misses=[a^truth^noise for a in preds]
            for start,p in itertools.product(range(4),policies):
                k=start; cursor=out=switch=0; choices=''; original=preds[start]^truth
                # Jump directly to the next mismatch, then score only the prefix.
                while cursor<128:
                    rest=misses[k]>>cursor
                    stop=cursor+(rest&-rest).bit_length() if rest and p!='hold' else 128
                    out|=preds[k]&((1<<stop)-(1<<cursor)); choices+=str(k)*(stop-cursor); cursor=stop
                    if not rest or p=='hold':break
                    cut=max(0,stop-32) if p=='recent' else 0
                    mask=(1<<stop)-(1<<cut); scores=[bc(a&mask) for a in misses]
                    if p=='wrong':scores=scores[-1:]+scores[:-1]
                    winner=scores.index(min(scores))
                    if scores[k]-scores[winner]>=(3 if p=='margin' else 1):k=winner; switch+=1
                if p!='hold':
                    count+=1
                    if not preview:assert rows.pop((seed,d,w,start,p))==(choices,format(out,'0128b')[::-1],k),(seed,d,w,start,p)
                err=out^truth
                for group in (w,'total'):
                    for i,v in enumerate([bc(err),bc(err>>64),switch,bc(original&~err),bc(err&~original)]):stats[group,p,i]+=v
                stats[p,'start',start]+=bc(err); stats[p,'seed',seed]+=bc(err)
                stats['mix4','seed',seed]+=bc(preds[2]^truth) if p=='hold' else 0
assert count==16384 and not rows and not source
print('world selector errors last64 switches fixed harmed')
for w,p in itertools.product(worlds+['total'],policies):print(w,p,*(stats[w,p,i] for i in range(5)))
for p in policies:print('start recall fresh mix edit',p,*(stats[p,'start',i] for i in range(4)))
for p,q in [('all','wrong'),('all','hold'),('recent','all'),('margin','all'),('recent','mix4')]:
    diffs=[stats[p,'seed',s]-stats[q,'seed',s] for s in range(1,33)]
    print(p,'vs',q,'better tied worse',sum(v<0 for v in diffs),diffs.count(0),sum(v>0 for v in diffs))
print('traces',count,'predictions',count*128,'guardHits',len(hits),'homeEntries',len(os.listdir('.')))
assert not hits and not os.listdir('.')
