import sys
hits=[]
def guard(e,a):
    if e.startswith(('socket.','subprocess.','os.system','os.exec','os.spawn','os.posix_spawn','os.fork')):
        hits.append(e);raise RuntimeError(e)
sys.addaudithook(guard)
import os,json
from collections import Counter,defaultdict
from pathlib import Path
os.environ.pop('LC_CTYPE',None)
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()} and not os.listdir('.')
root=Path(__file__).parent
def load(path):return json.loads((root/path).read_bytes())
old=load('../skill-link/results.json');bud=load('../skill-bud/results.json');new=load('results.json')
assert len(new)==len(old)==344
def op(i,x):return ((x+1)&63,x^63,(x+x+x)&63,((x&7)<<3)|(x>>3))[int(i)]
def run(p,x):
    for i in p:x=op(i,x)
    return x
def table(p):return bytes(run(p,x) for x in range(64))
stats=defaultdict(Counter);size=Counter();example=None
for s in range(8):
    records={};truth={};skills={};pairs=defaultdict(set);demo=defaultdict(set);reject=defaultdict(set);accept=defaultdict(set);measured=defaultdict(set)
    for p,t,first,again,_ in bud:
        if s!=t:continue
        i=int(p,4);truth[i]=table(p)
        observed=[(s,truth[i][s],True)];used=set();latest=None
        for x,event in [(s+8,first),(s+16,again)]:
            for path,ok,*_ in event[0]:
                used.update(path);observed.append((x,run(path,x),ok))
                if ok:latest=path
        if latest and all((run(latest,x)==y)==ok for x,y,ok in observed):continue
        records[i]=observed;skills[i]=used;demo[observed[0][1]].add(i)
        for event in (first,again):
            for path,*_ in event[0]:
                for adjacent in zip(path,path[1:]):pairs[adjacent].add(i)
        for x,y,ok in observed[1:]:
            if ok:measured[x].add(i);accept[x,y].add(i)
            else:reject[x,y].add(i)
    size['unresolved']+=len(records);size['skillRefs']+=sum(map(len,skills.values()))
    size['pairRefs']+=sum(map(len,pairs.values()))
    size['traceRefs']+=sum(len(v) for m in (reject,accept,measured) for v in m.values())
    for (t,q,n,controls),submission in zip(old,new):
        if t!=s:continue
        assert n==len(records);pred=table(q)
        valid={i for i in records if pred==truth[i]}
        shared={i for i,used in skills.items() if used.intersection(q)}
        bucket=demo[pred[s]];plain=sorted(bucket,reverse=True)
        ordered=sorted(bucket,key=lambda i:(i in shared,i),reverse=True)
        overlap=set().union(*(pairs[k] for k in zip(q,q[1:])))
        byPair=sorted(bucket,key=lambda i:(i in overlap,i),reverse=True)
        size['pairReorders']+=byPair!=plain
        actual={i for i,obs in records.items() if all((pred[x]==y)==ok for x,y,ok in obs)}
        assert submission==[s,q,len(shared),ordered,[i for i in ordered if i in actual]]
        assert set(controls[1][0])==set(plain[:2]) and set(controls[2][1])==actual
        # Filter using only witnessed outcomes, before loading detailed experiences.
        sieve=bucket.copy()
        for x in (s+8,s+16):
            sieve-=reject[x,pred[x]]
            sieve-=measured[x]-accept[x,pred[x]]
        assert sieve==actual
        # In this stress control the query's lookup key alone is wrong.
        # Restore it only by recomputing the observed demonstration, not with truth.
        wrong=demo[(pred[s]+1)%64]
        size['wrongKeyReads']+=len(wrong);size['wrongKeyHits']+=len(valid&wrong)
        size['wrongKeySharedFallbackHits']+=len(valid&(wrong|shared))
        size['recheckHits']+=len(valid&demo[run(q,s)])
        size['probes']+=1;size['maxBucket']=max(size['maxBucket'],len(bucket));size['large']+=len(bucket)>2
        size['extraOps']+=2*len(q)
        for name,items in [('scan',controls[2][0]),('two',plain[:2]),('skillOnly',sorted(shared,reverse=True)),
                           ('hard',[i for i in ordered if i in shared]),('plain',plain),('priority',ordered),
                           ('sieve',[i for i in ordered if i in sieve]),('pairOnly',sorted(overlap,reverse=True)),
                           ('pairHard',[i for i in byPair if i in overlap]),('pairPriority',byPair)]:
            c=stats[name];matches=actual.intersection(items);good=valid.intersection(items)
            c['read']+=len(items);c['matched']+=len(matches);c['good']+=len(good);c['false']+=len(matches-good)
            c['firstExact']+=bool(items and items[0] in valid)
            if good:c['hitQueries']+=1;c['rankSum']+=1+min(items.index(i) for i in good)
        if s==0 and q=='100':example=(plain,ordered,byPair,sorted(sieve),sorted(valid))
        if valid-shared and 'counterexample' not in size:
            i=min(valid-shared);print('missed by skill filter',s,q,i,sorted(skills[i]));size['counterexample']=1
assert size['probes']==344
print('sizes',dict(size));print('example: original, priority, pair priority, compatible, exact',example)
for name,c in stats.items():print(name,dict(c))
print('guardHits',len(hits),'homeEntries',len(os.listdir('.')));assert not hits and not os.listdir('.')
