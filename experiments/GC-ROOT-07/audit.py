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
    for r in json.loads(Path(__file__).with_name('results.json').read_bytes()):
        key=tuple(r[k] for k in ('seed','d','world','policy'))
        assert key not in rows
        rows[key]=r['pick'],r['pred']
worlds='split flat noise hidden'.split(); policies='pool eager cautious'.split()
blocks=(32,128,192,256,512); stats=Counter(); chk=Counter(); paired=Counter(); count=0
for seed in range(1,33):
    s=seed; stream=[]
    for _ in range(512):
        a=[]
        for n in range(4):
            s=(1664525*s+1013904223)%4294967296;a.append(s//16777216)
        stream.append(a)
    for d in range(8):
        j=(d+3)%8; masks=[0]*8; labels=[0]*4
        traces={(w,p):[[],[]] for w in worlds for p in policies}
        for i,(u,v,z,r) in enumerate(stream):
            block=next(b for b in blocks if b>i)
            x=list(map(int,format(u,'08b')[::-1])); rare=i>=128 and v<32
            x[j]=x[d]^rare; x.append(0)
            actual=(x[d],0,z//128,x[d]^x[(d+1)%8])
            for h,w in enumerate(worlds):
                y=labels[h]; ones=y.bit_count(); loss=min(ones,i-ones)
                choices=[]
                for k,m in enumerate(masks):
                    a=(y&m).bit_count(); b=m.bit_count()-a
                    c=ones-a; f=i-ones-b
                    choices.append((min(a,b)+min(c,f),k,int(c>f),int(a>b)))
                if i<=128:assert choices[d][2:]==choices[j][2:] and choices[d][0]==choices[j][0]
                best,k,left,right=min(choices)
                for p,threshold in zip(policies,(513,1,16)):
                    col=k if loss-best>=threshold else 8
                    pred=int(ones*2>i) if col==8 else (left,right)[x[col]]
                    picks,preds=traces[w,p];picks.append(str(col));preds.append(str(pred))
                    ok=int(pred==actual[h]); paired[seed,w,p]+=ok
                    key=w,p,block
                    stats[key,'ok']+=ok;stats[key,'split']+=col!=8
                    if w=='split':
                        stats[key,'rare']+=rare;stats[key,'hit']+=rare*ok
                        if i in (128,160,192,256,511):
                            chk[p,i+1,'target' if col==d else 'proxy' if col==j else 'other']+=1
                labels[h]|=(actual[h]^int(r<32))<<i
            for k in range(8):masks[k]|=x[k]<<i
        for (w,p),(a,b) in traces.items():
            if not preview:assert rows.pop((seed,d,w,p))==(''.join(a),''.join(b)),(seed,d,w,p)
            count+=1
assert count==3072 and not rows
print('blocks ending',blocks,'n',[(b-a)*256 for a,b in zip((0,)+blocks,blocks)])
for w,p in itertools.product(worlds,policies):
    for metric in (('ok','split','hit','rare') if w=='split' else ('ok','split')):
        print(w,p,metric,*(stats[(w,p,b),metric] for b in blocks))
    if p!='pool':
        diff=[paired[s,w,p]-paired[s,w,'pool'] for s in range(1,33)]
        print('vs pool wins ties losses',sum(v>0 for v in diff),diff.count(0),sum(v<0 for v in diff))
for p in policies[1:]:
    for t in (129,161,193,257,512):print(p,t,'target proxy other',*(chk[p,t,k] for k in ('target','proxy','other')))
print('traces',count,'rounds',count*512,'guardHits',len(hits),'homeEntries',len(os.listdir('.')))
assert not hits and not os.listdir('.')
