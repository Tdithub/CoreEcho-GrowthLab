"""Count distinct new behaviors obtained by appending a primitive to a known macro."""
from itertools import product
from collections import Counter
import json

def atom(i,x):
    return ((x+1)%64,63-x,x*3%64,8*(x%8)+x//8)[i]

def execute(seq,x):
    for i in seq:x=atom(i,x)
    return x

def signature(seq):return tuple(execute(seq,x) for x in range(64))

known={}
for k in (1,2,3):
    for seq in product(range(4),repeat=k):known.setdefault(signature(seq),seq)
macros=[s for s in known.values() if len(s)==3]
regular=list(product(range(4),repeat=4))
compact=[s+(i,) for s in macros for i in range(4)]
unknown={signature(s) for s in regular}-known.keys()
assert unknown=={signature(s) for s in compact}-known.keys()
# All check inputs are used for an exact lookup, not a claim of generalization.
results={}
for label,actions in [('regular',regular),('compact',compact)]:
    cost=Counter();found=set()
    for seq in actions:
        table=signature(seq)
        if table in known or table in found:continue
        found.add(table)
        for candidate in actions:
            cost['candidates']+=1
            for x in range(64):
                cost['comparisons']+=1
                if execute(candidate,x)!=table[x]:break
            else:break
        assert signature(candidate)==table
    assert found==unknown
    results[label]={'size':len(actions),**cost,'primitiveCalls':4*cost['comparisons']}
# Traceable counterexample: the intermediate result is a separate output to a branch.
ref=(0,1,3);swap=(0,3,1)
assert signature(ref)==signature(swap)
results['changedIntermediate']=sum(a!=b for a,b in zip(signature(ref[:2]),signature(swap[:2])))
results['newBehaviors']=len(unknown)
print(json.dumps(results,indent=2))
