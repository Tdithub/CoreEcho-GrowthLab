import sys
hits=[]
def guard(event,args):
    if event.startswith(('socket.','subprocess.','os.exec','os.spawn','os.system','os.posix_spawn','os.fork')):
        hits.append(event); raise RuntimeError(event)
sys.addaudithook(guard)
import os,json,itertools
from pathlib import Path
from collections import Counter
os.environ.pop('LC_CTYPE',None)
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()} and not os.listdir('.')
# Truth tables, including the last row for the uninitialized prediction.
T=[[int(f'{x:03b}'[j])^b for x in range(8)] for j in range(3) for b in range(2)]+[[0]*8]
def fit(mem):
    return min(range(6),key=lambda h:sum(T[h][x]!=y for x,y,_,_ in mem))
def run(d,b,s,mode,n=6,shift=True):
    seed=s
    h=-1; mem=[]; slot=None; dirty=False; steps=[]; c=Counter(); half=set(); pending=None
    for t in range(96):
        z=[]
        for _ in range(5):
            s=(1664525*s+1013904223)%2**32; z.append(s//2**29)
        x=z[0]; target=2*((d+(t//32 if shift else 0))%3)+b
        valid={'O':z[1],'P':z[4]}
        if slot:valid['I']=z[2]
        if dirty:valid['R']=z[3]
        def choose(scores):return min(scores,key=lambda a:(-scores[a],'OIRP'.index(a)))
        plain=choose(valid)
        if mode!='flat':
            valid['P']+=2*(h>=0)
            if slot:valid['I']+=1+4*(T[h][slot[0]]!=slot[1])
            if dirty:valid['R']+=1+4*any(T[h][u]!=y for u,y,_,_ in mem)
        a=choose(valid); c[a]+=1; c['vs_plain']+=a!=plain
        if mode=='live' and slot and slot[2]=='P':
            mismatch=T[h][slot[0]]!=slot[1]
            c['available']+=1
            c['remove_slot']+=a=='I'
            alt=choose(dict(valid,I=z[2]+(1 if mismatch else 5)))
            if a!=alt:
                c['flip_label']+=1
                c['real_conflict']+=mismatch
        pred=ok=-1
        if a in 'OP':
            if slot:c['discard_'+slot[2]]+=1
            y=T[target][x]
            if a=='P':
                pred=T[h][x]; ok=int(pred==y); c['ok']+=ok; c['early']+=h<0
                if pending is not None:
                    start,alt=pending
                    if T[alt][x]!=pred:
                        c['changed_action']+=1; c['helped']+=ok
                        c['source_success']+=steps[start][3]
                        if mode=='live' and shift and n==6 and (steps[start][3],ok) not in examples:
                            examples.add((steps[start][3],ok))
                            print('example source/result',steps[start][3],ok,'world',d,b,seed,'start',start,'alternative',alt,'path',steps[start:]+[[x,a,pred,ok,h]])
                        if start//48==t//48:half.add(t//48)
                    pending=None
            slot=None if mode=='blind' and a=='P' else (x,y,a,t)
        elif a=='I':
            if dirty:c['batch']+=1
            mem=(mem+[slot])[-n:]; slot=None; dirty=True
        else:
            old=h; h=fit(mem); dirty=False; pending=None
            if old!=h:
                c['revision']+=old>=0
                if t>=48:c['late_change']+=1
                if mem[-1][2]=='P':
                    alt=fit(mem[:-1]) if len(mem)>1 else old
                    if alt!=h:pending=(mem[-1][3],alt)
            if t and steps[-1][1]=='R':raise AssertionError()
        if steps and steps[-1][1]=='R' and a!='P':c['defer']+=1
        c['probe']+=sum(u==v for u,v in zip(T[h],T[target]))
        c['end'+str(t//32)]+=int(h==target and t%32==31)
        steps.append([x,a,pred,ok,h])
    for k in ['discard_O','batch','early','defer','revision','late_change','changed_action']:
        c['has_'+k]=int(c[k]>0)
    c['both']=int(len(half)==2)
    return steps,c
cases=list(itertools.product(range(3),range(2),range(1,33)))
expected={}; scores={}; examples=set()
for mode in ['live','flat','blind']:
    total=Counter()
    for key in cases:
        steps,c=run(*key,mode); expected[key+(mode,)]=steps; scores[key+(mode,)]=c['probe']; total.update(c)
    print(mode,dict(sorted(total.items())))
for mode in ['flat','blind']:
    diffs=[scores[k+('live',)]-scores[k+(mode,)] for k in cases]
    print('live vs',mode,'win tie loss',sum(v>0 for v in diffs),diffs.count(0),sum(v<0 for v in diffs))
    if mode=='blind':
        first=Counter()
        for key in cases:
            a,b=[expected[key+(m,)] for m in ['live','blind']]
            i=next((i for i in range(96) if a[i][1]!=b[i][1]),None)
            if i is None:first['none']+=1; continue
            j=max(j for j in range(i) if a[j][1] in 'OP')
            assert a[j][1]=='P' and a[i][1]=='I'
            first[(a[j][3],b[i][1])]+=1
        print('first divergence (previous success, blind choice)',dict(first))
for shift in [False,True]:
    for n in [1,3,6,12,96]:
        total=Counter()
        for k in cases:total.update(run(*k,'live',n,shift)[1])
        print('shift',shift,'capacity',n,'probe',total['probe'],'revisions',total['revision'],'writes',total['I'])
if '--preview' not in sys.argv:
    rows=json.loads(Path(__file__).with_name('results.json').read_bytes())
    for r in rows:
        k=tuple(r[f] for f in ['d','b','seed','mode'])
        assert json.dumps(expected.pop(k))==json.dumps(r['steps']),k
    assert not expected
    print('verified',len(rows),'traces',96*len(rows),'steps')
print('guardHits',len(hits),'homeEntries',len(os.listdir('.')))
assert not hits and not os.listdir('.')
