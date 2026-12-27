import sys
hits=[]
def guard(e,a):
    if e.startswith(('socket.','os.exec','os.system','subprocess.','os.spawn','os.posix_spawn','os.fork')):
        hits.append(e); raise RuntimeError(e)
sys.addaudithook(guard)
import json,os,itertools
from collections import Counter
from pathlib import Path
os.environ.pop('LC_CTYPE',None)
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()} and not os.listdir('.')
preview='--preview' in sys.argv
rows={}
if not preview:
    for r in json.loads(Path(__file__).with_name('results.json').read_bytes()):
        key=tuple(r[k] for k in 'd q b seed world copies policy'.split())
        assert key not in rows
        rows[key]=r['h']
worlds='error other change bias clean'.split()
policies='raw event merge last'.split()
score=Counter(); votes=Counter(); evidence=Counter(); checked=0
for d,q,b,seed in itertools.product(range(3),(1,2),range(2),range(1,17)):
    j=(d+q)%3; s=seed; seq={w:[] for w in worlds}; histories={}
    for n in range(1,41):
        s=(1664525*s+1013904223)%4294967296
        a,t=map(int,format(s,'032b')[:2]); x=[t]*3
        x[d]=a; x[j]=a ^ int(9<=n<=16 or (n>16 and n%2))
        pred=tuple(y for bit in x for y in (bit,1-bit))
        for w,y in zip(worlds,(a^(n==9),x[j],a^(9<=n<=32),a^(9<=n<=32),a)):
            seq[w].append((pred,y^b))
    assert seq['bias']==seq['change']
    assert seq['other'][:17]==seq['change'][:17] and seq['other'][17]!=seq['change'][17]
    assert seq['error'][:9]==seq['other'][:9] and seq['error'][9]!=seq['other'][9]
    # Same observation repeated: two fresh checks versus two copies of one check.
    for fresh in (1,2):
        panel=seq['error'][:9]+[seq['clean'][8]]*fresh
        for method,data in [('event',panel),('merge',set(panel)),('raw',panel+[panel[-1]]*(2-fresh))]:
            errors=[sum(v[k]!=y for v,y in data) for k in range(6)]
            votes[method,fresh]+=int(errors.index(min(errors))==2*d+b)
    for w,events in seq.items():
        for m,p in itertools.product((1,16),policies):
            counts=Counter(); trace=''
            for n,e in enumerate(events,1):
                if p=='last' and n>6: counts[events[n-7]]-=1
                if p=='merge':counts[e]=1
                else:counts[e]+=m if p=='raw' and n==9 else 1
                matches=[sum(c for (v,y),c in counts.items() if v[i]==y) for i in range(6)]
                h=matches.index(max(matches)); trace+=str(h)
                target=2*(j if w=='other' else d)+(b^int(w=='change' and 9<=n<=32))
                score[w,m,p,n]+=4 if h==target else 0 if h//2==target//2 else 2
                if p=='event' and m==1:
                    votes[w,n]+=int(h==target)
                    # Number of histories admitting any fixed rule with <=1 bad observation.
                    evidence[w,n]+=int(max(matches)>=n-1)
            if not preview:assert rows.pop((d,q,b,seed,w,m,p))==trace
            histories[w,m,p]=trace; checked+=1
            if m==16 and p!='raw' or p=='event' and m==1:assert trace==histories[w,1,'raw' if p=='event' else p]
            if w=='bias':assert trace==histories['change',m,p]
assert not rows and checked==7680
ns=(8,9,10,16,17,18,24,26,32,33,36,40)
print('frozen correct /768 at',ns)
for w in worlds:
    for m,p in [(1,'raw'),(16,'raw'),(16,'event'),(16,'merge'),(16,'last')]:
        print(w,m,p,*(score[w,m,p,n] for n in ns))
    print('event exact /192',*(votes[w,n] for n in ns))
    print('fixed <=1 miss feasible /192',*(evidence[w,n] for n in ns))
for method in ('event','merge','raw'):print('matched checks exact /192',method,*(votes[method,f] for f in (1,2)))
print('traces',checked,'choices',checked*40,'guardHits',len(hits),'homeEntries',len(os.listdir('.')))
assert not hits and not os.listdir('.')
