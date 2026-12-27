import json,sys
from collections import Counter,defaultdict
from pathlib import Path
raw=json.loads(Path(sys.argv[1]).read_bytes());lib=raw['catalog'];assert len(lib)==32
zero=Counter(n=0,base=0,spec=0,complete=0,loads=0,scored=0,rollback=0)
def assess(rows,mode,delay=False):
    prev=[];seen=None;tot=zero.copy()
    for row in rows:
        q=row['q'].copy();t=row['t'];cost=0;wait=False
        if delay and not t:q['subject']=None
        if seen and mode in ('retain','fullHold') and q['weak'] and any(q[key]!=seen[key] for key in ('medium','subject')):
            wait=True;q=dict(seen,phase=q['phase'])
        def rank(ids):
            def score(i):
                if i<8:return 20*int(i//2==q['medium'])
                subject,phase=divmod((i-8)//2,3)
                return 10*int(subject==q['subject'])+{0:5,1:2}.get(phase-q['phase'],0)
            return sorted(ids,key=lambda i:(-score(i),i))
        if not t:
            pool=rank(range(32))[:6];act=pool[:4];cost=32
            if delay and mode=='defer':act=act[:2]
        elif mode=='fixed':act=prev
        elif mode=='pool':act=rank(pool)[:4];cost=6
        elif mode in ('full','fullHold'):act=rank(range(32))[:4];cost=32
        else:
            reuse=q['medium']==seen['medium'];cost=24 if reuse else 32
            act=(prev[:2] if reuse else rank(range(8))[:2])+rank(range(8,32))[:2]
        truth=row['truth'];a=truth['medium']*2;b=8+6*truth['subject']+2*truth['phase']
        base={a,a+1};spec=set() if delay and not t else {b,b+1}
        hit=dict(n=1,base=len(base.intersection(act)),spec=len(spec.intersection(act)),complete=int((base|spec)<=set(act)),loads=len(set(act)-set(prev)),scored=cost,rollback=int(wait))
        if not delay and mode in row['decisions']:assert row['decisions'][mode]==dict(ids=act,**hit)
        tot.update(hit);prev=act;seen=q
    return tot
by=defaultdict(list)
for row in raw['rows']:by[row['trial'],row['scene']].append(row)
assert len(by)==320 and all(len(v)==4 for v in by.values())
output={}
for mode in ('fixed','pool','full','retain','keep','fullHold','defer'):
    for delay in [False,True]:
        if mode=='defer' and not delay:continue
        group='late' if delay else 'original';tot=zero.copy();byScene=defaultdict(Counter)
        for (_,scene),trajectory in by.items():
            if delay and scene!='stable':continue
            v=assess(trajectory,mode,delay);tot.update(v);byScene[scene].update(v)
        if not delay and mode in raw['summary']['all']:assert tot==raw['summary']['all'][mode]
        output[group+'/'+mode]=dict(tot,scenes={k:v['complete'] for k,v in byScene.items()})
print(json.dumps(output,indent=2))
