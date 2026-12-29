import sys
hits=[]
def guard(e,a):
    if e.startswith(('socket.','subprocess.','os.system','os.exec','os.spawn','os.posix_spawn','os.fork')):
        hits.append(e);raise RuntimeError(e)
sys.addaudithook(guard)
import os,json,itertools
from pathlib import Path
from collections import Counter,defaultdict
from fractions import Fraction
os.environ.pop('LC_CTYPE',None)
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()} and not os.listdir('.')
root=Path(__file__).parent
def load(name):return json.loads((root/name).read_bytes())
rows=iter(load('results.json'));bud=load('../skill-bud/results.json');later=load('../skill-return/results.json')
T={'':bytes(range(64))}
for n in range(1,5):
    for chars in itertools.product('0123',repeat=n):
        p=''.join(chars);i=int(p[-1]);T[p]=bytes(((x+1)&63,x^63,(x+x+x)&63,(x>>3)|((x&7)<<3))[i] for x in T[p[:-1]])
paths=list(T)[1:];stats=defaultdict(Counter);examples={};seen=0;checks=defaultdict(Counter)
for s in range(8):
    archive=[row for row in bud if row[1]==s];assert len(archive)==64
    targets={};consistent={};missing=set()
    for i,(p,_,first,again,_) in enumerate(archive):
        assert int(p,4)==i
        targets[i]=T[p]
        possible={q for q in paths if T[q][s]==T[p][s]};old=None
        for x,event in [(s+8,first),(s+16,again)]:
            for a,ok,*_ in event[0]:
                if ok:old=a
                possible={q for q in possible if (T[q][x]==T[a][x])==ok}
        if old is None:missing.add(i)
        if old not in possible:consistent[i]=possible
    order=list(reversed(consistent));print('archive',s,'open',len(order),'no prior',len(missing))
    probes=sorted({r[3][0] for r in later if r[1]==s and r[2]=='same' and r[3][1]})
    for suite,choices in [('main',probes),('length4',[q for q in paths if len(q)==4])]:
        c=stats[suite]
        for q in choices:
            c['queries']+=1
            bucket=[i for i in order if targets[i][s]==T[q][s]]
            valid={i for i in order if targets[i]==T[q]}
            held={i for i in targets if i not in consistent and targets[i]==T[q]}
            c['eligible']+=len(valid);c['excluded']+=len(held);c['overfull']+=len(bucket)>2
            c['any']+=bool(valid);c['lookupOps']+=len(q)
            c['randomExpected']+=Fraction(min(2,len(order))*len(valid),len(order)) if order else 0
            expected=[]
            for name,read in [('recent',order[:2]),('link',bucket[:2]),('scan',order),('reverse',bucket[::-1][:2])]:
                match=[i for i in read if q in consistent[i]]
                if name!='reverse':expected.append([read,match])
                good=valid.intersection(match)
                c[name+'Reads']+=len(read);c[name+'Links']+=len(match);c[name+'Good']+=len(good)
                c[name+'Gap']+=len(good&missing);c[name+'Hit']+=bool(good);c[name+'Silent']+=not match
                if name=='link' and suite=='main':
                    if good:examples.setdefault('hit',(s,q,read,match,sorted(good)))
                    if valid-good:examples.setdefault('miss',(s,q,read,match,sorted(valid)))
                    if set(match)-good:
                        i=min(set(match)-good);x=next(k for k in range(64) if T[q][k]!=targets[i][k]);examples.setdefault('false',(s,q,i,x,T[q][x],targets[i][x]))
                if name=='link':
                    for i in match:
                        alternatives={T[r] for r in consistent[i]}
                        unseen=[x for x in range(64) if x not in (s,s+8,s+16)]
                        disagree={x:sum(a[x]!=T[q][x] for a in alternatives) for x in unseen}
                        selected=max(unseen,key=disagree.get)
                        z=checks[suite];z['pairs']+=1;z['internalComparisons']+=len(unseen)*len(alternatives)
                        z['noDisagreement']+=not disagree[selected]
                        for method,x in [('fixed',s+20),('selected',selected)]:
                            z[method+'Rejected']+=T[q][x]!=targets[i][x]
                            z[method+'FalseRemaining']+=i not in good and T[q][x]==targets[i][x]
                        z['randomRejected']+=Fraction(sum(T[q][x]!=targets[i][x] for x in unseen),len(unseen))
            if suite=='main':
                assert next(rows)==[s,q,len(order),expected],(s,q,expected)
                seen+=1
assert next(rows,None) is None
for label,c in stats.items():print(label,dict(c))
print('examples',examples)
# A hypothetical local exception at the unseen input 63 cannot affect retrieval.
assert all(s+16<63 for s in range(8))
print('unseen change at 63 invalidates previously exact links',stats['main']['linkGood'])
print('checked',seen,'guardHits',len(hits),'homeEntries',len(os.listdir('.')))
assert not hits and not os.listdir('.')
for suite,z in checks.items():print('one additional trial',suite,dict(z))
