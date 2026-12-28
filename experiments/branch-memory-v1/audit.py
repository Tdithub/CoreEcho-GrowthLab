import sys
hits=[]
def guard(e,a):
    if e.startswith(('socket.','subprocess.','os.system','os.exec','os.spawn','os.posix_spawn','os.fork')):
        hits.append(e);raise RuntimeError(e)
sys.addaudithook(guard)
import os,json
from pathlib import Path
from collections import Counter,defaultdict
os.environ.pop('LC_CTYPE',None)
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()} and not os.listdir('.')
root=Path(__file__).parent
def load(f):return json.loads((root/f).read_bytes())
observed=iter(load('results.json')); totals=defaultdict(Counter); seen=set()
for s,d,b,shift,mode,trace,end in load('../main-root-v0/results.json'):
    if mode!='live':continue
    *key,records=next(observed);assert key==[s,d,b,shift] and tuple(key) not in seen
    seen.add(tuple(key));records=iter(records);history=defaultdict(list)
    for t in [*range(48,96),*range(144,240)]:
        cue,x,a,ok,keep=map(int,trace[5*t:5*t+5]);assert keep
        h=history[cue];truth=a if ok else 1-a
        if t>=144:
            freq=Counter(h);unique=list(dict.fromkeys(reversed(h)))
            for k in (2,3):
                if len(unique)<=k:continue
                tt,kk,code=next(records);assert (t,k)==(tt,kk)
                c=totals[shift,k,t//48+1];c['queries']+=1
                first=unique[:k-1];rest=unique[k-1:]
                def opposed(item,items):return any(r[:2]==item[:2] and r[2]!=item[2] for r in items)
                singles=[r for r in rest if freq[r]==1];opposites=[r for r in rest if opposed(r,first)]
                pages=[h[::-1][:k],unique[:k],first+(singles or rest)[:1],first+(opposites or rest)[:1]]
                expected=''
                for j,p in enumerate(pages):
                    expected+=''.join(str(4*v+2*u+y) for v,u,y in p)
                    c[j,'single']+=any(freq[r]==1 for r in p)
                    c[j,'pair']+=any(opposed(r,p) for r in p)
                    c[j,'replace']+=p!=pages[1]
                for weighted in [False,True]:
                    errors=[]
                    for j,p in enumerate(pages):
                        votes=[int((u if y else 1-u)!=v) for v,u,y in p for _ in range(freq[v,u,y] if weighted and j else 1)]
                        prediction=1-x if 2*sum(votes)>len(votes) else x
                        if not weighted and k==2:
                            tied=votes[0]!=votes[1]
                            c[j,'tie']+=tied
                            c[j,'newest']+=int((x^votes[0])!=truth)
                            c[j,'reverse']+=int((prediction^int(tied))!=truth)
                        expected+=str(prediction);errors.append(prediction!=truth)
                    for j,miss in enumerate(errors):
                        c[j,weighted,'err']+=miss;c[j,weighted,'fix']+=errors[1] and not miss
                        c[j,weighted,'harm']+=miss and not errors[1]
                        c[j,weighted,s]+=int(errors[1])-int(miss)
                assert code==expected
        h.append((x,a,ok))
    assert next(records,None) is None
assert len(seen)==384 and next(observed,None) is None
print('shift slots stage queries; page changed singleton pair; equal then counted: errors fixes harms seed-W/T/L vs group')
for key,c in sorted(totals.items()):
    print(*key,c['queries'])
    for j,name in enumerate(['recent','group','rare','contrast']):
        fields=[c[j,k] for k in ('replace','single','pair')]
        for w in (False,True):
            fields.extend(c[j,w,m] for m in ('err','fix','harm'))
            ds=[c[j,w,s] for s in range(1,33)]
            fields.append('%d/%d/%d'%(sum(v>0 for v in ds),ds.count(0),sum(v<0 for v in ds)))
        print(name,*fields)
        if key[1]==2:print('  equal ties / newest errors / reverse errors',c[j,'tie'],c[j,'newest'],c[j,'reverse'])
    if key[1]==2:assert len({c[j,'newest'] for j in range(4)})==1
print('guardHits',len(hits),'homeEntries',len(os.listdir('.')));assert not hits and not os.listdir('.')
