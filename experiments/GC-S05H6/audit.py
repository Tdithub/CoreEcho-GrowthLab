import sys
blocked=[]
def guard(event,args):
    if event.startswith(('socket.','subprocess.','os.exec','os.spawn','os.system','os.posix_spawn')):
        blocked.append(event); raise RuntimeError(event)
sys.addaudithook(guard)
from pathlib import Path
from itertools import product
from collections import Counter
import json
expected={}; counts={}
# Signed vote margin for correct over opposite specification.
for style,draw,noise,bad,policy in product(['real','icon'],range(1,4),range(2),range(2),['all','scoped','roots']):
    goal=3 if style=='real' else 1
    seen=draw%3+1 if noise else draw
    a=1-2*bad
    w=1 if policy=='roots' else 4
    for stage,m in enumerate([0,0,a,w*a,w*a+2]):
        m-=int(stage>0 and policy=='all')
        pred=goal if m>0 else 4-goal if m<0 else None
        verdict='unknown' if not m else 'ok' if pred==seen else 'error'
        expected[style,draw,seen,stage,bad,policy]=(pred,verdict)
        if stage==4 or (not noise and policy=='scoped'):
            key=policy,stage,noise
            label='unknown' if not m else ('miss' if draw!=goal else 'falseAlarm') if (draw==goal)!=(pred==seen) else ('detected' if draw!=goal else 'accepted')
            counts.setdefault(key,Counter())[label]+=1
for k,c in sorted(counts.items()):print(*k,dict(c))
# Three prior attempts under stages 1,2,3; reassess before attempt four at stage 4.
# Compare predictions of repeated execution, not ability to name the rule.
for noise in range(2):
    for pattern in ['steady','independent','switch']:
        losses=Counter(); n=0
        for style,bad,draws in product(['real','icon'],range(2),product(range(1,4),repeat=4)):
            if pattern=='steady' and len(set(draws))!=1:continue
            if pattern=='switch' and (len(set(draws[:3]))!=1 or draws[3]==draws[0]):continue
            goal=3 if style=='real' else 1
            def assess(i,s):
                d=draws[i]; seen=d%3+1 if noise else d
                return expected[style,d,seen,s,bad,'roots'][1]
            frozen=[assess(i,i+1) for i in range(3)]
            replay=[assess(i,4) for i in range(3)]
            losses['half']+=0.25
            for name,history in [('frozen',frozen),('replay',replay)]:
                p=(1+history.count('ok'))/(2+3-history.count('unknown'))
                losses[name]+=(p-(draws[-1]==goal))**2
            n+=1
        print('noise',noise,pattern,n,'Brier', {k:round(v/n,5) for k,v in losses.items()})
if '--preview' not in sys.argv:
    rows=json.loads(Path(__file__).with_name('results.json').read_bytes())['rows']
    for r in rows:
        key=tuple(r[k] for k in ('style','draw','seen','stage','bad','policy'))
        assert expected.pop(key)==(r['pred'],r['verdict']),key
    assert not expected and len(rows)==360
    print('360 decisions verified')
assert not blocked and not list(Path.cwd().iterdir())
print('guardHits=0 homeEntries=0')
