"""Independent behavior tables; diagnosis assumes a known plan with one substituted step."""
from itertools import product
from collections import Counter, defaultdict
import json

X=range(64)
ops=[list(range(1,64))+[0],list(reversed(X)),[3*x&63 for x in X],[(x&7)<<3 | x>>3 for x in X]]
charts={}
for n in (1,2,3):
    for chain in product(range(4),repeat=n):
        values=tuple(X)
        for i in chain:values=tuple(ops[i][x] for x in values)
        charts[chain]=values
reps={}
for chain,table in charts.items():reps.setdefault(table,chain)
assert len(charts)==84
rows=defaultdict(Counter); faults=defaultdict(Counter)
for seed in range(1,17):
    z=seed*7919; order=list(X)
    for i in range(63,0,-1):
        z=(1664525*z+1013904223)%4294967296
        j=z*(i+1)//4294967296
        order[i],order[j]=order[j],order[i]
    for k in (1,2,4,8):
        def prefix(tab):return tuple(tab[t] for t in order[:k])
        groups=defaultdict(list)
        for c,tab in charts.items():groups[prefix(tab)].append(c)
        for tab,goal in reps.items():
            n=len(goal); row=rows[f'{n}/{k}']; obs=prefix(tab)
            possible=groups[obs];chosen=possible[0]
            single=min(list(charts)[:4],key=lambda c:sum(a!=b for a,b in zip(prefix(charts[c]),obs)))
            def hits(c):return sum(tab[t]==charts[c][t] for t in order[k:])
            row.update(trials=1,held=64-k,hits=hits(chosen),exact=int(goal==chosen),equivalent=int(tab==charts[chosen]),bestSingle=hits(single),reverseChosen=hits(chosen[::-1]),reverseGoal=hits(goal[::-1]),ambiguous=int(len({charts[c] for c in possible})>1),reversedEquivalent=int(tab==charts[goal[::-1]]))
            if n<2:continue
            # All substitutions from a known plan compete, including those that hide the error.
            mutations=[]
            for i,original in enumerate(goal):
                for alternate in range(4):
                    if alternate==original:continue
                    broken=goal[:i]+(alternate,)+goal[i+1:]
                    mutations.append((i,prefix(charts[broken])))
            f=faults[f'{n}/{k}']
            for i,out in mutations:
                candidates=[pos for pos,signature in mutations if signature==out]
                assert i in candidates
                f['cases']+=1
                if obs==out:f['invisible']+=1
                elif len(set(candidates))==1:f['located']+=1
                else:f['ambiguous']+=1
                if obs!=out and len(candidates)==1:f['uniqueSubstitution']+=1
print(json.dumps(dict(targets=dict(Counter(map(len,reps.values()))),scores=rows,diagnosis=faults),indent=2))
from pathlib import Path
from itertools import combinations
raw=json.loads(Path(__file__).with_name('results.json').read_bytes())
assert list(reps)==[tuple(m['truth']) for m in raw['targets']]
assert len(raw['runs'])==3712
orders={}
for seed in range(1,17):
    z=7919*seed;d=list(X)
    for i in range(63,0,-1):
        z=(1664525*z+1013904223)%4294967296
        j=z*(i+1)//4294967296;d[i],d[j]=d[j],d[i]
    orders[seed]=d
for record in raw['runs']:
    t=list(reps)[record['target']];k=record['K'];d=orders[record['seed']]
    costs=Counter();costs.update(candidates=0,checks=0,atomCalls=0)
    for seq,vals in charts.items():
        costs['candidates']+=1
        count=next((i for i,x in enumerate(d[:k]) if t[x]!=vals[x]),k)
        costs['checks']+=min(k,count+1);costs['atomCalls']+=len(seq)*min(k,count+1)
        if count==k:break
    assert record['methods']['chain']['search']==costs
    single=max(list(charts)[:4],key=lambda c:sum(charts[c][x]==t[x] for x in d[:k]))
    for key,c in [('chain',seq),('single',single),('reverse',seq[::-1])]:
        a=record['methods'][key];assert tuple(a['chain'])==c
        assert sum(charts[c][x]==t[x] for x in d[k:])==a['correct']==64-k-a['wrong']
        assert int(charts[c]==t)==a['equivalent'] and int(c==reps[t])==a['exact']
full=Counter()
for c in reps.values():
    if len(c)!=3: continue
    signatures=defaultdict(set)
    for i in range(3):
        for v in set(range(4))-{c[i]}: signatures[charts[c[:i]+(v,)+c[i+1:]]].add(i)
    for i in range(3):
        for v in set(range(4))-{c[i]}:full[len(signatures[charts[c[:i]+(v,)+c[i+1:]]])]+=1
print('Full domain diagnosis (number of possible positions -> cases):',dict(full))
for a,b in combinations(reps,2):
    same=[i for i in X if a[i]==b[i]]
    if len(same)>=4 and len(reps[b])==3:
        j=next(i for i in X if a[i]!=b[i]);print('Counterexample:',reps[a],reps[b],same[:4],[a[i] for i in same[:4]],j,a[j],b[j]);break
assert charts[3,1,3]==charts[0,1,0] and charts[3,1,3]!=charts[0,1,3]
print('Verified all 3712 paired choices, scores, search costs and fault example.')
