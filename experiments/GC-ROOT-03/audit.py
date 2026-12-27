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
T=[[int(f'{x:03b}'[j])^b for x in range(8)] for j in range(3) for b in range(2)]+[[0]*8,[1]*8,[0]*8]
def simulate(d,q,b,seed,mode):
    def scene(room,swapped,noise):
        bits=[noise]*3
        bits[d]=room^swapped; bits[(d+q)%3]=room
        return 4*bits[0]+2*bits[1]+bits[2],room^swapped^b
    def fit(data):
        if not data:return -1
        if mode=='recent':data=data[-6:]
        return min(range(6,8) if mode=='plain' else range(6),key=lambda k:sum(T[k][u]!=y for u,y,_ in data))
    s=seed; h=-1; slot=None; mem=[]; dirty=False; steps=[]; c=Counter(); seen=set(); last_fit=0
    lock=2*d+b; room=2*((d+q)%3)+b
    for t in range(160):
        z=[]
        for _ in range(5):
            s=(1664525*s+1013904223)%2**32; z.append(s//2**29)
        r=int(32<=t<64) if t<96 else z[0]//4
        x,y=scene(r,int(t>=96),z[0]%2)
        def miss(e):return T[h][e[0]]!=e[1]
        scores={'O':z[1],'P':z[4]+2*(h>=0)}
        if slot:scores['I']=z[2]+1+4*miss(slot)
        if dirty:scores['R']=z[3]+1+4*any(map(miss,mem[-6:]))
        a=min(scores,key=lambda k:(-scores[k],'OIRP'.index(k))); c[a]+=1
        pred=ok=-1; phase=str(t//32)
        if a=='P':
            pred=T[h][x]; ok=int(pred==y); c['ok']+=ok
            if phase not in seen:
                seen.add(phase); c['first'+phase]+=ok; c['n'+phase]+=1
                if phase=='2' and not any(row[1]=='R' for row in steps[64:]):
                    c['before_R']+=1; c['before_R_ok']+=ok
        if a in 'OP':slot=(x,y,t)
        elif a=='I':mem.append(slot); slot=None; dirty=True
        else:h=fit(mem); dirty=False
        steps.append([x,a,pred,ok,h])
        if a=='R':last_fit=len(mem)
        if t==63:
            assert h==fit(mem[:last_fit])
            ablated=fit([e for e in mem[:last_fit] if e[2]>=32])
            for noise in range(2):
                u,v=scene(0,0,noise); real=T[h][u]==v; alt=T[ablated][u]==v
                c['return']+=real; c['noA']+=alt
                c['help']+=real and not alt; c['hurt']+=alt and not real
        if t==95:
            pre=h; c['pre_lock']+=h==lock; c['pre_room']+=h==room
        if t==159:
            assert h==fit(mem[:last_fit])
            late=fit([e for e in mem[:last_fit] if e[2]>=96])
            c['late_lock']+=late==lock
            for i,j in itertools.product(range(2),repeat=2):
                u,v=scene(i,0,j)
                c['restore']+=T[h][u]==v; c['restore_late']+=T[late][u]==v
            if mode=='all' and pre==room and h==lock and late!=lock and seed==1 and b==0 and q==1:
                print('case',d,q,b,seed,'pre',pre,'final',h,'late',late,'changes',[(t,row) for t,row in enumerate(steps) if t>=96 and (row[-1]!=steps[t-1][-1] or row[3]==0)])
            c['post_lock']+=h==lock; c['post_inv_room']+=h==(room^1)
            c['room_to_lock']+=pre==room and h==lock
            c['both']+=h==lock and pre in (room,lock)
        for (u,v) in (scene(i,int(t>=96),j) for i in range(2) for j in range(2)):
            c['probe'+phase]+=T[h][u]==v
        c['all8_'+phase]+=sum(i==j for i,j in zip(T[h],T[lock]))
    return steps,c
cases=list(itertools.product(range(3),(1,2),range(2),range(1,17)))
expected={}; scores={}
for mode in ('all','recent','plain'):
    total=Counter()
    for k in cases:
        steps,c=simulate(*k,mode); expected[k+(mode,)]=steps; scores[k+(mode,)]=c; total.update(c)
    print(mode,dict(sorted(total.items())))
for other in ('recent','plain'):
    for metric in ('return','probe3','probe4','all8_4'):
        diffs=[scores[k+('all',)][metric]-scores[k+(other,)][metric] for k in cases]
        print('all vs',other,metric,'win tie loss',sum(v>0 for v in diffs),diffs.count(0),sum(v<0 for v in diffs))
if '--preview' not in sys.argv:
    rows=json.loads(Path(__file__).with_name('results.json').read_bytes())
    for row in rows:
        k=tuple(row[f] for f in ('d','q','b','seed','mode'))
        assert json.dumps(expected.pop(k))==json.dumps(row['steps']),k
    assert not expected
    print('verified',len(rows),'traces',160*len(rows),'steps')
print('guardHits',len(hits),'homeEntries',len(os.listdir('.')))
assert not hits and not os.listdir('.')
