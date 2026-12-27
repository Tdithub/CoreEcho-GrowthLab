"""Full-domain paired audit; 'positions' and 'chain' are different questions."""
import itertools as it, json
from collections import Counter, defaultdict
X=tuple(range(64))
ops=(X[1:]+X[:1],X[::-1],tuple(i*3%64 for i in X),tuple(8*(i&7)+(i>>3) for i in X))

def trace(c):
    rows=[X]
    for op in c:rows.append(tuple(ops[op][x] for x in rows[-1]))
    return rows

representatives={}; paths={}
for length in (1,2,3):
    for c in it.product(range(4),repeat=length):
        states=trace(c);representatives.setdefault(states[-1],c)
        if length==3:paths[c]=states
plans=[c for c in representatives.values() if len(c)==3]
assert len(plans)==40
out=defaultdict(Counter);examples={}
for plan in plans:
    diffs={c:tuple(i for i in range(3) if c[i]!=plan[i]) for c in paths}
    pool=[c for c in paths if len(diffs[c])<=2]
    for c in pool:
        fault=diffs[c];n=len(fault);r=out[n];r['cases']+=1
        states=paths[c];ref=paths[plan]
        visible=states[3]!=ref[3]
        r['endChanged']+=visible
        if n and not visible:examples.setdefault('cancel',dict(plan=plan,mutated=c))
        for suffix,checkpoints in (('final',(3,)),('first',(1,3)),('second',(2,3)),('both',(1,2,3))):
            matches=[b for b in pool if all(paths[b][j]==states[j] for j in checkpoints)]
            r[suffix+'UniquePositionSet']+=len({diffs[b] for b in matches})==1
            r[suffix+'UniqueChain']+=len(matches)==1
            if suffix=='final' and len(matches)>1 and visible:
                examples.setdefault('many',dict(plan=plan,mutated=c,alternatives=matches))
        r['uniqueKnowingCount']+=sum(len(diffs[b])==n and paths[b][-1]==states[-1] for b in pool)==1
        local=tuple(i for i in range(3) if tuple(ops[plan[i]][x] for x in states[i])!=states[i+1])
        assert local==fault
        # Compare the naive prefix check with checking the step on its actual input.
        naive=tuple(i for i in range(3) if ref[i+1]!=states[i+1]);r['naiveWrongSet']+=naive!=fault
        fixed=tuple(plan[i] if i in local else c[i] for i in range(3));assert paths[fixed][-1]==ref[-1]
        r['localRestored']+=1
        for k in (1,4,16,64):
            r['visibleFirst'+str(k)]+=ref[-1][:k]!=states[-1][:k]
print(json.dumps({'rows':out,'examples':examples},indent=2))
from pathlib import Path
raw=json.loads(Path(__file__).with_name('results.json').read_bytes())
assert plans==[tuple(item['plan']) for item in raw['macros']]
assert len({(v['id'],tuple(v['actual'])) for v in raw['cases']})==1480
for v in raw['cases']:
    c=plans[v['id']];b=tuple(v['actual']);states=paths[b]
    assert [i for i in range(3) if c[i]!=b[i]]==v['flags']
    assert sum(x!=y for x,y in zip(paths[c][-1],states[-1]))==v['end']
    assert sum(any(ops[c[i]][states[i][x]]!=states[i+1][x] for i in range(3)) for x in X)==v['local']
for n,row in enumerate(raw['stats']):
    for a,b in [('cases','cases'),('domainEnd','endChanged'),('domainUnique','finalUniquePositionSet'),('domainExact','finalUniqueChain'),('domainFixed','localRestored')]:assert row[a]==out[n][b]
    if n==2:assert all(paths[(c[0],)+b[1:]][-1]!=paths[c][-1] for c in plans for b in paths if b[0]!=c[0] and sum(a!=v for a,v in zip(b,c))==2)
for v in raw['cases']:
    if len(v['flags'])==2:
        fixed=list(v['actual']);i=v['flags'][0];plan=plans[v['id']];fixed[i]=plan[i]
        assert paths[tuple(fixed)][-1]!=paths[plan][-1]
charts={s:trace(s)[-1] for n in (1,2,3) for s in it.product(range(4),repeat=n)}
search=Counter()
for c in plans:
    for q,table in charts.items():
        comparisons=next((x+1 for x in X if table[x]!=charts[c][x]),64)
        search.update(searchCandidates=64,searchChecks=64*comparisons,searchAtoms=64*comparisons*len(q))
        if table==charts[c]:break
assert all(raw['cost'][k]==v for k,v in search.items())
