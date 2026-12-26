import json
from pathlib import Path
runs=json.loads((Path(__file__).resolve().parents[2]/'experiments/GC-S05G2/results.json').read_bytes())['runs']
for group in ('shared','unrelated','conflict'):
    rows=[r for r in runs if r['group']==group]
    one=[r for r in rows if r['pool']['m']['overlap']==1]
    harmed=sum(r['pool']['after']['A'][0]<r['separate']['after']['A'][0] for r in one)
    score=sum(r['pool' if r['pool']['m']['overlap']==1 else 'separate']['after']['A'][0] for r in rows)
    print(group,len(one),harmed,score)
