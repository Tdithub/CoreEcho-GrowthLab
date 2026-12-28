import sys
hits=[]
def guard(event,args):
    if event.startswith(('socket.','subprocess.','os.system','os.exec','os.spawn','os.posix_spawn','os.fork')):
        hits.append(event); raise RuntimeError(event)
sys.addaudithook(guard)
import os,json
from pathlib import Path
from fractions import Fraction
from collections import Counter
os.environ.pop('LC_CTYPE',None)
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()} and not os.listdir('.')
root=Path(__file__).parent
def load(name):return json.loads((root/name).read_bytes())
def key(r):return r['seed'],r['d'],r['world']
def bits(seq):return sum(int(v)<<j for j,v in enumerate(seq))
pred={key(r):[bits(x['pred']) for x in r['rows']] for r in load('../GC-ROOT-13/results.json')}
paths={key(r)+(r['start'],):r['pick'] for r in load('../GC-ROOT-15/results.json') if r['policy']=='once'}
data=load('probe.json'); log=iter(data['log']);bank=[[[0,0],[0,0]] for _ in range(4)]
def better(p):
    (x,n),(y,m)=p
    return int(bool(n and m) and Fraction(y,m)<Fraction(x,n))
def pooled():return [[sum(p[a][j] for p in bank) for j in range(2)] for a in range(2)]
worlds=['stable','triple','narrow','broaden']; test=[]; coverage=Counter()
for s in range(1,33):
    x=s; seq=[]
    for j in range(2048):
        x=(1664525*x+1013904223)%2**32;seq.append(x//2**24)
    noise=bits(v<32 for v in seq[1539::4]); planes=[bits(v>>j&1 for v in seq[1536::4]) for j in range(8)]
    for d in range(8):
        p=planes[d:]+planes[:d]; base=p[0]^p[1];pair=p[2]&p[4];triple=pair&p[6]
        for w,delta in zip(worlds[:2 if s<=16 else 4],[0,triple,triple,pair]):
            truth=base^delta; a=pred[s,d,w]
            for start in range(4):
                k=s,d,w,start; path=paths[k]; record=next(log);assert record[:4]==list(k)
                for t in range(4,121):
                    past=path[:t];cur=int(past[-1]);i=int(path[t])
                    if not ((a[cur]^truth^noise)>>(t-1)&1) or len(set(past))<4:continue
                    age=[past[::-1].index(str(j)) for j in range(4)];old=age.index(max(age))
                    if i==old:continue
                    g=(2 if max(age)>=32 else 0)+(past.count(str(old))==1)
                    arm=sum(z[1] for z in bank[g])%2 if s<=16 else better(bank[g])
                    miss=((a[[i,old][arm]]^truth^noise)>>t&255).bit_count()
                    assert record[4:]==[t,i,old,g,arm,miss]
                    coverage[s<=16,w]+=1
                    if s<=16:
                        bank[g][arm][0]+=miss;bank[g][arm][1]+=1
                    else:
                        errs=[(v^truth)>>t&255 for v in a]
                        test.append((s,w,g,arm,[errs[i],errs[old]],errs[2],int(cur!=i)))
                    break
                else:assert record[4:]==[0]
assert next(log,None) is None and bank==data['bank'] and len(data['log'])==3072
print('training [misses,windows]',bank,'pooled',pooled(),'coverage',coverage)
print('group windows; policy errors retries switches corrected harmed W/T/L vs once')
for label,group in [('transfer',worlds[2:]),('same',worlds[:2])]+[(w,[w]) for w in worlds]:
    rows=[r for r in test if r[1] in group];print(label,len(rows),Counter(r[2] for r in rows))
    for policy in ['once','retry','pooled','reversed','learned','mix']:
        diff=Counter();err=cost=fix=harm=switch=0
        for s,w,g,u,out,mix,change in rows:
            b={'once':0,'retry':1,'pooled':better(pooled()),'reversed':better(bank[g][::-1]),'learned':u,'mix':0}[policy]
            y=mix if policy=='mix' else out[b];z=out[0];cost+=b;switch+=b or change
            err+=y.bit_count();fix+=(z&~y).bit_count();harm+=(y&~z).bit_count();diff[s]+=z.bit_count()-y.bit_count()
        print(policy,err,cost if policy!='mix' else '-',switch if policy!='mix' else '-',fix,harm,*[sum((diff[s]>0)-(diff[s]<0)==j for s in range(17,33)) for j in [1,0,-1]])
    # Randomly allocate the same retry count within each seed (no truth in assignment).
    expected=Fraction()
    for s in range(17,33):
        sub=[r for r in rows if r[0]==s]
        if sub:
            q=Fraction(sum(r[3] for r in sub),len(sub))
            expected+=sum((1-q)*r[4][0].bit_count()+q*r[4][1].bit_count() for r in sub)
    print('matched random expected errors',round(float(expected),3))
print('guardHits',len(hits),'homeEntries',len(os.listdir('.')));assert not hits and not os.listdir('.')
