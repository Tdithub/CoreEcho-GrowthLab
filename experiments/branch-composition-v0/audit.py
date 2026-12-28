import sys
hits=[]
def guard(e,a):
    if e.startswith(('socket.','subprocess.','os.system','os.exec','os.spawn','os.posix_spawn','os.fork')):
        hits.append(e);raise RuntimeError(e)
sys.addaudithook(guard)
import os,json,itertools
from pathlib import Path
from collections import defaultdict,Counter
os.environ.pop('LC_CTYPE',None)
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()} and not os.listdir('.')
data=json.loads(Path(__file__).with_name('results.json').read_bytes())
def step(i,x):return [(x+1)&63,x^63,(x+x+x)&63,(x>>3)|((x&7)<<3)][int(i)]
def vector(path):
    xs=list(range(64))
    for i in path:xs=[step(i,x) for x in xs]
    return tuple(xs)
families=defaultdict(list)
for p in itertools.product('0123',repeat=3):
    path=''.join(p);families[vector(path)].append(path)
ends=list(families);seen=set();index=defaultdict(list)
for idx,r in enumerate(data['records']):
    p=r['path'];f=r['family'];x,u,v,y=r['steps']
    assert idx==r['id'] and p in families[ends[f]] and 0<=x<64 and (p,x) not in seen
    seen.add((p,x));assert [u,v,y]==[step(i,a) for i,a in zip(p,[x,u,v])]
    assert r['ok'] and y==r['goal']==ends[f][x]
    for key in ['family:'+str(f),'path:'+p]+['skill:'+i for i in set(p)]:index[key].append(idx)
assert len(seen)==4096 and index==data['links']
tasks=iter(data['tasks']);stats=Counter();amb=0
for f,end in enumerate(ends):
    paths=families[end];mid={vector(p[:2]) for p in paths};amb+=len(mid)>1
    for side in range(4):
        outputs={p:vector(p[:2]+str(side)) for p in paths}
        for target in dict.fromkeys(outputs.values()):
            task=next(tasks);winner=list(outputs.values()).index(target)
            assert (task['family'],task['side'],task['source'],tuple(task['goal']))==(f,side,paths[winner],target)
            assert len(task['trials'])==winner+1
            for j,trial in enumerate(task['trials']):
                candidate=paths[j];bits=''.join('1' if a==b else '0' for a,b in zip(outputs[candidate],target))
                assert trial==dict(candidate=candidate,ok=bits)
                stats['trials']+=1;stats['failed_points']+=bits.count('0')
            stats['targets']+=1;stats['first']+=winner==0
assert next(tasks,None) is None
print('records',len(seen),'references',sum(map(len,index.values())),'end groups',len(ends),'different middles within group',amb)
print('targets',stats['targets'],'first matches',stats['first'],'trials',stats['trials'],'failed points',stats['failed_points'])
print('guardHits',len(hits),'homeEntries',len(os.listdir('.')));assert not hits and not os.listdir('.')
