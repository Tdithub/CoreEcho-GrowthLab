from pathlib import Path
import json,hashlib,itertools,collections
pairs=list(itertools.combinations(range(8),2))
d=json.loads(Path(__file__).with_name('results.json').read_bytes())
rows=collections.defaultdict(collections.Counter)
for s in d['runs']:
    if s['group']!='shared':continue
    z=s['seed']*7919
    def draw(n):
        global z
        z=(1664525*z+1013904223)%2**32
        return z*n//2**32
    xs=list(range(256))
    for i in range(255,0,-1):
        j=draw(i+1);xs[i],xs[j]=xs[j],xs[i]
    k=draw(28);draw(27);b=draw(2)
    def fn(x,key):
        i,j=pairs[key];return (x//(1<<i)+x//(1<<j))%2
    train=[[x,fn(x,k)^b] for x in xs[16:18]]
    assert hashlib.sha256(json.dumps(train,separators=(',',':')).encode()).hexdigest()==s['trainHash']
    learned=s['taskHypothesis'];test=xs[64:80]
    def correct(bias):return sum((fn(x,learned)^bias)==fn(x,k) for x in test)
    assert correct(s['taskBias'])==s['oldAfter']['correct']
    assert sum((fn(x,learned)^s['taskBias'])==(fn(x,k)^b) for x in xs[80:96])==s['task']['correct']
    # Refit the output side only on the four historical demonstrations. Ties choose zero.
    bias=int(sum(fn(x,k)!=fn(x,learned) for x in xs[:4])>2)
    for key in [b,2]:
        rows[key,s['sharedRepresentation']].update(n=1,before=s['oldBefore']['correct'],raw=s['oldAfter']['correct'],new=s['task']['correct'],recal=correct(bias),tied=int(s['ties']>1))
assert rows[2,True]['recal']==2556 and rows[2,False]['recal']==2200
for key in sorted(rows):print(key,dict(rows[key]))
