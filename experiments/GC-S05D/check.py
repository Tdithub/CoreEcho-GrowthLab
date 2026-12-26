import json
from pathlib import Path
from collections import Counter
D=json.loads(Path(__file__).with_name('results.json').read_bytes())
for world,rows in D['report'].items():
 for mode,ref in rows.items():
  counts=Counter()
  for seed in range(1,33):
   state='A';cache={};past=[];budget=24;z=seed*7919
   for t in range(160):
    z=(z*1664525+1013904223)%2**32;x=4 if t==32 else z>>28
    z=(z*1664525+1013904223)%2**32
    a,b=map(int,format(x,'04b')[:2]);y=a
    if t>=32:y={'steady':a,'oneFalse':a,'B':b,'return':b if t<96 else a,'xor':int(a!=b),'random':z>>31}[world]
    prev=state
    if state=='table' and x not in cache:
     if not budget:counts['skip']+=1;continue
     budget-=1;choice=0;k='learn'
    else:
     choice=cache[x] if state=='table' else a if state=='A' else b;k='correct' if choice==y else 'wrong'
    observed=y^int(t==32 and world=='oneFalse')
    past.append((int(a!=observed),int(b!=observed)))
    if mode=='flip' and choice!=observed:state='A' if state=='B' else 'B'
    if mode=='review':
     if state=='table':
      if x in cache and cache[x]!=observed:del cache[x]
      else:cache[x]=observed
     u,v=map(sum,zip(*past[-12:]))
     if len(past)>=8 and u>=3 and v>=3:state='table'
     elif u<=1 and v>=u+3:state='A'
     elif v<=1 and u>=v+3:state='B'
    if t>=32:counts[k]+=1;counts['switches']+=int(prev!=state)
   counts['finishA']+=int(state=='A')
  assert dict(counts)=={k:v for k,v in ref.items() if v or k in counts},(world,mode,counts)
print('PASS: 18 policy/scenario summaries')
