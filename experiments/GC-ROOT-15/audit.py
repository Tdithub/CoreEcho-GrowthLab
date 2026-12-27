import sys
hits=[]
def guard(e,a):
    if e.startswith(('socket.','os.exec','os.system','subprocess.','os.spawn','os.posix_spawn','os.fork')):
        hits.append(e); raise RuntimeError(e)
sys.addaudithook(guard)
import os,json,itertools
from pathlib import Path
from collections import Counter
from fractions import Fraction
os.environ.pop('LC_CTYPE',None)
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()} and not os.listdir('.')
root=Path(__file__).parent
preview='--preview' in sys.argv
methods='recall fresh mix edit'.split(); policies='hold greedy once retry cycle'.split()
worlds='stable triple narrow broaden'.split(); source={}; rows={}; stats=Counter()
for r in json.loads((root.parent/'GC-ROOT-13/results.json').read_bytes()):
    key=r['seed'],r['d'],r['world']; assert key not in source
    source[key]={a['policy']:int(a['pred'][::-1],2) for a in r['rows']}
if not preview:
    for r in json.loads((root/'results.json').read_bytes()):
        key=tuple(r[k] for k in ('seed','d','world','start','policy')); assert key not in rows
        rows[key]=r['pick'],r['pred'],r['end']
def pack(seq):return sum(int(v)<<k for k,v in enumerate(seq))
bc=int.bit_count; count=0
rate=[[Fraction(e+1,n+2) for e in range(n+1)] for n in range(129)]
# A run ends at the first mismatch. Only the currently used method advances.
def replay(p,start,preds,feedback):
    t=out=changes=forced=0; k=start; picks=''; seen=[0]*4; bad=[0]*4; last=[0]*4; failed=set()
    while t<128:
        rest=((preds[k]^feedback)>>t) if p!='hold' else 0
        stop=t+(rest&-rest).bit_length() if rest else 128
        if not seen[k] and ((preds[k]^feedback)>>t)&1:
            failed.add(k)
            stats[p,'falseAlarm']+=(noise>>t)&1
        seen[k]+=stop-t; last[k]=stop
        picks+=str(k)*(stop-t); out|=preds[k]&((1<<stop)-(1<<t)); t=stop
        if not rest:break
        bad[k]+=1
        if p=='cycle':j=(k+1)%4
        elif p!='greedy' and 0 in last:j=last.index(0)
        elif p=='retry' and t-min(last)>=32:
            j=last.index(min(last)); forced+=int(t<128)
        else:j=min(range(4),key=lambda i:(rate[seen[i]][bad[i]],i!=k,i))
        changes+=int(j!=k and t<128); k=j
    return (picks,format(out,'0128b')[::-1],k),out,(changes,seen.count(0),len(failed),sum(seen[i]>1 for i in failed),forced)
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
            for start in range(4):
                errors={}
                for p in policies:
                    trace,out,metrics=replay(p,start,preds,truth^noise)
                    if p!='hold':
                        count+=1
                        if not preview:assert rows.pop((seed,d,w,start,p))==trace,(seed,d,w,start,p)
                    err=errors[p]=out^truth
                    for group in (w,'total'):
                        for i,v in enumerate((bc(err),bc(err>>64),*metrics)):stats[group,p,i]+=v
                    stats[p,'seed',seed]+=bc(err); stats[p,'start',start]+=bc(err)
                stats['mix4','seed',seed]+=bc(preds[2]^truth)
                for p,q in [('retry','once'),('once','greedy'),('retry','hold')]:
                    for group in (w,'total'):
                        stats[group,p,q,'fixed']+=bc(errors[q]&~errors[p]); stats[group,p,q,'harmed']+=bc(errors[p]&~errors[q])
assert count==16384 and not rows and not source
print('world selector errors last64 switches unused firstMiss triedAgain overdueTrials')
for w,p in itertools.product(worlds+['total'],policies):print(w,p,*(stats[w,p,i] for i in range(7)))
for p in policies:print('start recall fresh mix edit',p,*(stats[p,'start',i] for i in range(4)))
for p in policies:print(p,'firstMissButTrue',stats[p,'falseAlarm'])
for p,q in [('retry','once'),('once','greedy'),('retry','hold')]:
    for w in worlds+['total']:print(w,p,'vs',q,'fixed harmed',stats[w,p,q,'fixed'],stats[w,p,q,'harmed'])
for p,q in [('retry','once'),('once','greedy'),('retry','cycle')]+list(itertools.product(policies[1:],['hold','mix4'])):
    diffs=[stats[p,'seed',s]-stats[q,'seed',s] for s in range(1,33)]
    print(p,'vs',q,'better tied worse',sum(v<0 for v in diffs),diffs.count(0),sum(v>0 for v in diffs))
print('traces',count,'predictions',count*128,'guardHits',len(hits),'homeEntries',len(os.listdir('.')))
assert not hits and not os.listdir('.')
