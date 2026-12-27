import sys
blocked=[]
def guard(event,args):
    if event.startswith(('socket.','subprocess.','os.exec','os.spawn','os.system','os.posix_spawn')):
        blocked.append(event); raise RuntimeError(event)
sys.addaudithook(guard)
from pathlib import Path
import itertools,json
skills=dict(P=[0,1,4,5],D=[1,6,7,8],W=[0,4,9,10],F=[0,1,2,11],R=[0,1,4,9])
cases=dict(insert='PDPF',style='PWRF',rapid='PDPDPDPF',missing='PDPF',stale='PDRF',noise='PPPF')
def replay(seq,mode,slots,case='',reverse=False):
    active=[]; standby=[]; resume=None; rows=[]
    for i,s in enumerate(seq):
        cue='D' if case=='noise' and i==1 else s
        available=[x for x in skills[cue] if case!='missing' or x!=8]
        if mode=='fixed': available=[x for x in available if sum((y<4)==(x<4) for y in available[:available.index(x)])<2]
        new=resume if mode=='restore' and resume is not None else available
        resume=active if cue=='D' else None
        cold=set(new)-set(active)-set(standby); hit=set(new)&set(standby)
        old=(active[::-1] if reverse else active)+standby
        standby=[x for x in old if x not in new][:slots];active=new
        missing=[x for x in skills[s] if x not in new]
        rows.append([new,standby,len(cold),len(hit),not missing,missing])
    return rows

def totals(rows):return [sum(r[4] for r in rows),sum(r[2] for r in rows),sum(r[3] for r in rows),sum(len(r[0])+len(r[1]) for r in rows)]
expected={(c,m):replay(seq,m,2 if m in ('warm','restore') else 0,c) for c,seq in cases.items() for m in ('fixed','dynamic','warm','restore')}
for m in ('fixed','dynamic','warm','restore'):
    print(m,totals([r for c in cases for r in expected[c,m]]))
# Exhaustive 4-stage clean cues, no blind restoration. Only retention changes.
seqs=[''.join(x) for x in itertools.product(skills,repeat=4)]
controls={}
for k in range(5):
    a=[totals(replay(s,'dynamic',k)) for s in seqs]
    b=[totals(replay(s,'dynamic',k,reverse=True)) for s in seqs]
    assert all(v[0]==4 for v in a+b)
    controls[k]=dict(zip(['full','cold','hit','residentStage'],map(sum,zip(*a))))
    controls[k].update(reverseCold=sum(v[1] for v in b),reverseBetter=sum(v[1]<u[1] for u,v in zip(a,b)),reverseWorse=sum(v[1]>u[1] for u,v in zip(a,b)))
print(json.dumps(controls,indent=2))
print('PDPF', [totals(replay('PDPF','dynamic',k)) for k in range(5)])
raw=json.loads(Path(__file__).with_name('results.json').read_bytes())
assert raw['needs']==skills and raw['tracks']==cases and raw['absent']=={'missing':[8]}
seen=set()
for row in raw['rows']:
    c,m,i=row['scene'],row['method'],row['step']-1
    assert (c,m,i) not in seen and 0<=i<len(cases[c]);seen.add((c,m,i))
    cues='PDPF' if c=='noise' else cases[c]
    assert row['truth']==cases[c][i] and row['cue']==cues[i]
    assert row['restored']==(m=='restore' and i>0 and cues[i-1]=='D')
    assert [row[k] for k in ('active','standby','cold','hits','complete','missing')]==expected[c,m][i]
assert len(seen)==112 and not blocked and not list(Path.cwd().iterdir())
print('112 decisions verified; guardHits=0 homeEntries=0')
