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
        rows[key]=(row['pick'],row['pred'])
worlds='split flat noise hidden'.split(); policies='single wide verify'.split()
pairs=list(itertools.combinations(range(8),2)); full=(1<<512)-1
stats=Counter(); scores=Counter(); selected=Counter(); n=0
bc=int.bit_count
def mask(test):return sum(int(test(*a))<<t for t,a in enumerate(stream))
for seed in range(1,33):
    state=seed;stream=[]
    for _ in range(512):
        a=[]
        for k in range(4):
            state=(1664525*state+1013904223)%4294967296
            a.append(state//16777216)
        stream.append(a)
    bits=[mask(lambda u,v,w,r:u//2**i%2) for i in range(8)]
    rare=mask(lambda u,v,w,r:v<32)&(-1<<128)
    flip=mask(lambda u,v,w,r:r<32); noise=mask(lambda u,v,w,r:w>=128)
    for d in range(8):
        x=bits.copy(); j=(d+3)%8; h=(d+1)%8; x[j]=x[d]^rare
        cells=[[full]]+[[b,full^b] for b in x]
        cells.extend([a&b for a in cells[i+1] for b in cells[k+1]] for i,k in pairs)
        assert len(cells)==37
        target=9+pairs.index(tuple(sorted((d,h)))); proxy=9+pairs.index(tuple(sorted((j,h))))
        for w,truth in zip(worlds,(x[d],0,noise,x[d]^x[h])):
            y=truth^flip; picks={p:[] for p in policies}; preds=Counter()
            for start in range(0,512,64):
                past=(1<<start)-1; probe=((1<<32)-1)<<start
                forecasts=[sum(c for c in group if 2*bc(c&past&y)>bc(c&past)) for group in cells]
                loss=[bc((f^y)&past) for f in forecasts]
                s=loss.index(min(loss[:9])); b=loss.index(min(loss))
                if start<=128:assert loss[target]==loss[proxy]
                accept=bc((forecasts[s]^y)&probe)-bc((forecasts[b]^y)&probe)>=4
                if w=='hidden':selected[start,'target' if b==target else 'proxy' if b==proxy else 'other']+=1
                for half in range(2):
                    window=probe<<(32*half)
                    for p,k in zip(policies,(s,b,b if half and accept else s)):
                        picks[p].append(k); preds[p]|=forecasts[k]&window
                        ok=window&~(truth^forecasts[k]); scores[seed,w,p]+=bc(ok)
                        for period in ('all', 'late'+str(half) if start>=256 else 'early'):
                            key=w,p,period
                            stats[key,'ok']+=bc(ok);stats[key,'pairs']+=k>=9
                            stats[key,'rare']+=bc(window&rare);stats[key,'hit']+=bc(ok&rare)
            for p in policies:
                key=seed,d,w,p
                if not preview:assert rows.pop(key)==(picks[p],format(preds[p],'0512b')[::-1]),key
                n+=1
assert n==3072 and not rows
print('periods all early late0 late1; rounds 131072 65536 32768 32768; half-blocks 4096 2048 1024 1024')
for w,p in itertools.product(worlds,policies):
    for metric in (('ok','pairs','hit','rare') if w=='hidden' else ('ok','pairs')):
        print(w,p,metric,*(stats[(w,p,period),metric] for period in ('all','early','late0','late1')))
    if p!='single':
        diff=[scores[i,w,p]-scores[i,w,'single'] for i in range(1,33)]
        print('vs single wins ties losses',sum(v>0 for v in diff),diff.count(0),sum(v<0 for v in diff))
for t in range(0,512,64):print('hidden wide',t+1,'target proxy other',*(selected[t,k] for k in ('target','proxy','other')))
print('traces',n,'rounds',n*512,'guardHits',len(hits),'homeEntries',len(os.listdir('.')))
assert not hits and not os.listdir('.')
