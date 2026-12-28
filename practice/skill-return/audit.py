import sys
hits=[]
def guard(e,a):
    if e.startswith(('socket.','subprocess.','os.system','os.exec','os.spawn','os.posix_spawn','os.fork')):
        hits.append(e);raise RuntimeError(e)
sys.addaudithook(guard)
import os,json,itertools
from collections import Counter,defaultdict
from pathlib import Path
os.environ.pop('LC_CTYPE',None)
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()} and not os.listdir('.')
root=Path(__file__).parent
def load(name):return json.loads((root/name).read_bytes())
rows=iter(load('results.json'));past=load('../skill-bud/results.json');T={'':bytes(range(64))}
for n in range(1,5):
    for chars in itertools.product('0123',repeat=n):
        p=''.join(chars);i=int(p[-1]);T[p]=bytes(((x+1)&63,x^63,(x+x+x)&63,(x>>3)|((x&7)<<3))[i] for x in T[p[:-1]])
paths=list(T)[1:]
def near(p,q):
    if len(p)==len(q):return sum(a!=b for a,b in zip(p,q))==1
    if len(p)>len(q):p,q=q,p
    return len(q)==len(p)+1 and any(q[:i]+q[i+1:]==p for i in range(len(q)))
def learn(parents,s,target):
    order=dict.fromkeys('0123','search')
    for p in parents:
        order.setdefault(p,'borrow')
        for q in paths:
            if near(p,q):order.setdefault(q,'revise')
    for q in paths:order.setdefault(q,'search')
    calls=tries=0
    for q,origin in order.items():
        for j in (24,32,40,48):
            calls+=len(q)
            if T[q][s+j]!=T[target][s+j]:break
        else:
            tries+=1;calls+=len(q);ok=T[q][s+56]==T[target][s+56]
            if ok or tries==2:return [q,ok,origin,calls]
    return [q,ok,origin,calls]
stats=defaultdict(Counter);controls=defaultdict(Counter)
for p,s,first,again,_ in past:
    parents=list(dict.fromkeys(r[0][-1][0] for r in (again,first) if r[0][-1][1]))
    old=parents[0] if parents else '0';origin='reuse' if parents else 'search'
    # Reconstruct only the demonstrated pair and chosen outcomes, not hidden labels.
    visible=[(s,T[p][s],True)]+[(x,T[q][x],ok) for x,r in [(s+8,first),(s+16,again)] for q,ok,*_ in r[0]]
    def fits(q):return all((T[q][x]==y)==ok for x,y,ok in visible)
    for mode,target in [('same',p),('different',p.translate(str.maketrans('0123','1230')))]:
        a,b,m,new,policies=next(rows);assert (a,b,m)==(p,s,mode) and len(policies)==4
        assert new==learn(parents,s,target),(p,s,mode,new,learn(parents,s,target))
        candidate,valid,*_=new
        def score(q):return T[q]==T[p]
        for name,(flag,back,later) in zip(('base','blind','fit','reject'),policies):
            use=valid and (name=='blind' or (name in ('fit','reject') and fits(candidate) and (name=='fit' or not parents or not fits(old))))
            q=candidate if use else old; ok=T[q][s+20]==T[p][s+20]
            assert flag==use and back==[q,ok,'hint' if use else origin,len(q)],(p,s,mode,name,back,flag)
            follow=q if ok else old
            assert later==[follow,T[follow][s+21]==T[p][s+21],'reuse' if ok else origin,len(follow)]
            c=stats[mode,name];c['hints']+=use;c['back']+=ok;c['later']+=later[1];c['exact']+=score(follow)
            if use and score(follow) and not score(old):
                reason='noPrevious' if not parents else 'contradicted' if not fits(old) else 'bothFit'
                c[reason]+=1
            c['fix']+=score(follow) and not score(old);c['harm']+=score(old) and not score(follow)
            c['backHarm']+=score(old) and not score(q);c['coincidence']+=use and ok and not score(q)
        # Paired stress: new and old tasks agree on all observations and first revisit,
        # but the unseen later output can differ. Do not feed this control into the core.
        if mode=='same' and valid and fits(candidate):
            # Is any OTHER true task compatible with the actual information, even
            # after both revisits? Count each start once, not each equivalent path.
            for q in paths:
                if T[q]!=T[p] and fits(q) and all(T[q][x]==T[p][x] for x in (s+20,s+21)):
                    controls['weak']['cases']+=1
                    if score(candidate):controls['weak']['exactNew']+=1
                    break
            for q in paths:
                if T[q]!=T[p] and all(T[q][x]==T[p][x] for x in (s,s+8,s+16,s+20)) and T[q][s+21]!=T[p][s+21]:
                    controls['ambiguous']['cases']+=1
                    if score(candidate):controls['ambiguous']['exactNew']+=1
                    break
assert next(rows,None) is None and len(past)==512
for k,c in stats.items():print(*k,dict(c))
print('indistinguishable alternatives',dict(controls['ambiguous']))
print('other explanations after revisits',dict(controls['weak']))
for state in load('snapshots.json'):
    assert state['events'][-1]['attempts'][0]['ok']
    print('continued',[(e['id'],''.join(e['attempts'][0]['path']),e['ok']) for e in state['events'][-3:]])
assert not hits and not os.listdir('.')
print('guardHits',len(hits),'homeEntries',len(os.listdir('.')))
