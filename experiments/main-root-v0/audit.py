import sys
hits=[]
def guard(event,args):
    if event.startswith(('socket.','subprocess.','os.system','os.exec','os.spawn','os.posix_spawn','os.fork')):
        hits.append(event);raise RuntimeError(event)
sys.addaudithook(guard)
import os,json,itertools
from collections import Counter,defaultdict
from fractions import Fraction
from pathlib import Path
os.environ.pop('LC_CTYPE',None)
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()} and not os.listdir('.')
rows=iter(json.loads(Path(__file__).with_name('results.json').read_bytes()))
modes=['live','cycle','errors','blind','pooled','focusFail','mapFail','bothFail']; seeds=range(1,33)
rates={(n,k):Fraction(k+1,n+2) for n in range(9) for k in range(n+1)}
stats=defaultdict(Counter); paired=Counter(); check={}; total=0
for seed in seeds:
    v=seed; planes=[]
    for _ in range(288):
        v=(1664525*v+1013904223)%2**32
        planes.append([(v//2**j)%2 for j in (29,30,31)])
    for d,b,shift,mode in itertools.product(range(3),range(2),range(2),modes):
        *key,trace,end=next(rows);assert key==[seed,d,b,shift,mode] and len(trace)==1440
        memories=defaultdict(lambda:[[],[],[]]);visits=Counter(); tally=stats[shift,mode]
        if shift==0:check[d,b,mode]=trace
        else:
            baseline=check[d,b,mode];assert trace[:720]==baseline[:720]
            if mode!='pooled':assert trace[1200:]==baseline[1200:]
        for t,x in enumerate(planes):
            stage,offset=divmod(t,48); mat='both' if mode=='pooled' else 'ABABBA'[stage]
            j=visits[mat];visits[mat]+=1; groups=memories[mat]
            target=(d+[0,1,0,1+shift,1,0][stage])%3
            if mode=='cycle':i=j%3
            elif j%4==0:i=(j%12)//4
            elif mode in ('focusFail','bothFail'):i=min(range(3),key=lambda c:sum(not e['ok'] for e in groups[c]))
            else:i=max(range(3),key=lambda c:rates[len(groups[c]),sum(e['ok'] for e in groups[c])])
            # Recover successful labels from binary outcomes, then fit both mappings.
            hist=[e for e in groups[i] if not e['ok'] or mode not in ('mapFail','bothFail')]
            inverse=sum(e['value']!=(e['action'] if e['ok'] else 1-e['action']) for e in hist)
            value=x[i];a=1-value if inverse*2>len(hist) else value
            ok=(a==x[target]) if b==0 else (a!=x[target]);keep=mode!='blind' and (mode!='errors' or not ok)
            assert list(map(int,trace[5*t:5*t+5]))==[i,value,a,ok,keep]
            if keep:
                groups[i]=(groups[i]+[dict(visit=j,cue=i,value=value,action=a,ok=ok)])[-8:]
            tally['writes']+=keep;tally['error',stage]+=not ok;tally['read',stage]+=i==target
            tally['early',stage]+=(not ok and offset<8);paired[shift,mode,seed]+=not ok;total+=1
        assert end=={m:dict(visits=n,traces=memories[m]) for m,n in visits.items()}
assert next(rows,None) is None and total==884736
print('checked steps',total,'guardHits',len(hits),'homeEntries',len(os.listdir('.')))
assert not hits and not os.listdir('.')
for shift in (0,1):
    print('B shift',shift,'stage n=9216 early n=1536')
    for mode in modes:
        c=stats[shift,mode];diff=[paired[shift,mode,s]-paired[shift,'live',s] for s in seeds]
        print(mode,'total errors',sum(paired[shift,mode,s] for s in seeds),'writes',c['writes'],'live W/T/L',sum(x>0 for x in diff),diff.count(0),sum(x<0 for x in diff))
        for item in ('error','read','early'):print(item,*(c[item,k] for k in range(6)))
