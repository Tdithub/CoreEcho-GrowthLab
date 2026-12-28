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
def load(name):return json.loads((root/name).read_bytes())
observed=iter(load('groups.json')); counts=Counter(); seen=set()
def opposite(keys):
    return bool({k[:2] for k in keys if k[-1]=='1'} & {k[:2] for k in keys if k[-1]=='0'})
for s,d,b,shift,mode,trace,end in load('../main-root-v0/results.json'):
    if not shift or mode!='live':continue
    assert (s,d,b) not in seen;seen.add((s,d,b))
    for i in range(3):
        *key,groups=next(observed);assert key==[s,d,b,i]
        h={t:trace[5*t+1:5*t+4] for t in [*range(48,96),*range(144,192)] if int(trace[5*t])==i}
        by=defaultdict(list)
        for t,k in reversed(h.items()):by[k].append(t)
        assert groups==[[k,v] for k,v in by.items()]
        counts['events']+=len(h);counts['summaries']+=len(groups)
        counts['queries']+=1;counts['opportunity']+=opposite(h.values())
        ids=list(reversed(h));representatives=[v[0] for v in by.values()]
        for name,items in [('copies',[t for t in ids for _ in range(16)]),('recent',ids),('group',representatives)]:
            page=items[:8]; keys=[h[t] for t in page]
            counts[name,'slots']+=len(page);counts[name,'distinct']+=len(set(keys))
            counts[name,'opposite']+=opposite(keys)
            counts[name,'oldRepresentative']+=any(t<96 for t in page)
        counts['oldLink']+=any(t<96 for _,refs in groups[:8] for t in refs)
assert next(observed,None) is None and len(seen)==192 and counts['events']==18432
for k,n in counts.items():print(k,n)
print('guardHits',len(hits),'homeEntries',len(os.listdir('.')));assert not hits and not os.listdir('.')
