import sys
hits=[]
def guard(e,a):
    if e.startswith(('socket.','subprocess.','os.system','os.exec','os.spawn','os.posix_spawn','os.fork')):
        hits.append(e);raise RuntimeError(e)
sys.addaudithook(guard)
import os,json,itertools
from pathlib import Path
from collections import Counter,defaultdict
os.environ.pop('LC_CTYPE',None)
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()} and not os.listdir('.')
rows=iter(json.loads(Path(__file__).with_name('results.json').read_bytes()))
atoms='0123';T={'':bytes(range(64))}
for n in range(1,5):
    for chars in itertools.product(atoms,repeat=n):
        p=''.join(chars);i=int(p[-1]);T[p]=bytes(((x+1)&63,x^63,(x+x+x)&63,(x>>3)|((x&7)<<3))[i] for x in T[p[:-1]])
paths=list(T)[1:];short={T[p] for p in paths if len(p)<4}
def solve(target,examples,x,parents=(),reuse=False,reverse=False):
    candidates={}
    if reuse:
        for p,source in parents:candidates.setdefault(p,('reuse',source))
    for a in atoms:candidates.setdefault(a,('search',None))
    for p,source in parents:
        if len(p)<4:
            for a in atoms:
                candidates.setdefault(p+a,('extend',source))
                if reverse:candidates.setdefault(a+p,('prepend',source))
    for p in paths:candidates.setdefault(p,('search',None))
    attempts=[];calls=0
    for checked,(p,(origin,source)) in enumerate(candidates.items(),1):
        for j in examples:
            calls+=len(p)
            if T[p][j]!=T[target][j]:break
        else:
            calls+=len(p);ok=T[p][x]==T[target][x];attempts.append([p,ok,origin,source])
            if ok or len(attempts)==2:break
    return [attempts,checked,calls]
def won(result):return result[0][-1][1]
def exact(result,target):return won(result) and T[result[0][-1][0]]==T[target]
stats=defaultdict(Counter)
def add(label,result,target):
    c=stats[label];a,checked,calls=result;c['cases']+=1;c['passes']+=won(result);c['exact']+=exact(result,target)
    c['attempts']+=len(a);c['checked']+=checked;c['calls']+=calls
    c['direct']+=exact(result,target) and a[-1][2]!='search'
    if exact(result,target):c['steps']+=len(a[-1][0])
def compare(label,x,y,t):
    c=stats[label];a,b=exact(x,t),exact(y,t);c['gain']+=a and not b;c['loss']+=b and not a
    if a and b:
        c['both']+=1;c['callsA']+=x[2];c['callsB']+=y[2]
parents_correct=set();new=set();examples_found={}
for p in (k for k in paths if len(k)==3):
    for s in range(8):
        a,b,first,again,children=next(rows);assert (a,b)==(p,s) and len(children)==8
        assert first==solve(p,[s],s+8),(p,s,first)
        parents=[]
        if won(first):parents.append((first[0][-1][0],'first'))
        assert again==solve(p,[],s+16,parents,True),(p,s,again)
        if won(again):parents.insert(0,(again[0][-1][0],'again'))
        add('first',first,p);add('again',again,p)
        if exact(first,p):
            assert exact(again,p);parents_correct.add(p)
            add('retained',again,p)
        for (j,direction),(target,live,blank) in zip(itertools.product(atoms,['append','prepend']),children):
            assert target==(p+j if direction=='append' else j+p)
            args=(target,[s+24,s+32],s+40)
            assert live==solve(*args,parents) and blank==solve(*args),(p,s,target)
            dual=solve(*args,parents,reverse=True)
            for group in [direction]+([direction+'-novel'] if T[target] not in short else []):
                for name,r in [('live',live),('blank',blank),('dual',dual)]:add(group+' '+name,r,target)
                compare(group+' live/blank',live,blank,target);compare(group+' dual/live',dual,live,target)
            if T[target] not in short and exact(live,target) and live[0][-1][2]=='extend':
                new.add(T[target]);examples_found.setdefault('extended',(p,s,first,again,target,live,blank))
            if not exact(live,target) and exact(blank,target):examples_found.setdefault('harm',(p,s,first,again,target,live,blank))
assert next(rows,None) is None
for name,c in stats.items():print(name,dict(c))
print('parent strings',len(parents_correct),'distinct novel extension outputs',len(new))
for name,row in examples_found.items():print(name,row)
print('guardHits',len(hits),'homeEntries',len(os.listdir('.')));assert not hits and not os.listdir('.')
