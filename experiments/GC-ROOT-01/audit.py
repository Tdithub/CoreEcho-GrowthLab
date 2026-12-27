import sys
hits=[]
def guard(event,args):
    if event.startswith(('socket.','subprocess.','os.exec','os.spawn','os.system','os.posix_spawn','os.fork')):
        hits.append(event); raise RuntimeError(event)
sys.addaudithook(guard)
import os,json,itertools as it
from pathlib import Path
from collections import Counter
os.environ.pop('LC_CTYPE',None)
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()} and not os.listdir('.')
train=('000','011','101','110'); test=('001','010','100','111')
base=['live','blind','fixed','exact']
worlds=list(it.product(range(3),range(2),it.permutations(train)))
def replay(d,b,order,mode):
    def truth(x):return int(x[d])^b
    memory={order[0]:truth(order[0])}; steps=[]; ties=[]
    for i,x in enumerate(order[1:]+test):
        # Equal residuals across two records count as one agreement.
        def score(j):
            n=sum(int(k[j])^v for k,v in memory.items())
            return -n*(len(memory)-n)
        scores=list(map(score,range(3)))
        j={'fixed':0,'exact':-1}.get(mode,scores.index(max(scores)))
        matches=[v for k,v in memory.items() if (k==x if j<0 else k[j]==x[j])]
        a=matches[-1] if matches else 0
        ok=int(a==truth(x))
        anchor=order[0]
        informative=mode=='contrast' and any(scores[k]==max(scores) and (int(x[k])^int(anchor[k])^memory[anchor])!=truth(x) for k in range(3))
        save=int(i<3 and mode!='blind' and (mode=='all' or (mode=='first' and i==0) or informative or not matches or not ok))
        steps.append([j,a,ok,save]); ties.append(scores.count(max(scores)))
        if save:memory[x]=truth(x)
    return steps,ties
expected={}
for mode in base+['all']:
    c=Counter(); per=[0]*3
    for w in worlds:
        s,t=replay(*w,mode); expected[w+(mode,)]=s
        correct=sum(a[2] for a in s[3:]); per[w[0]]+=correct
        c.update(practice=sum(a[2] for a in s[:3]),test=correct,perfect=int(correct==4),stored=sum(a[3] for a in s),changed=int(any(a[0]!=s[0][0] for a in s)),right_dim=int(s[3][0]==w[0]),unique=int(t[3]==1),missed_success=sum(a[2]*(1-a[3]) for a in s[:3]))
    print(mode,dict(c),'test_by_dim',per)
for mode in ['blind','fixed','all']:
    def total(w,m):return sum(a[2] for a in expected[w+(m,)][3:])
    print('live minus',mode,sorted(Counter(total(w,'live')-total(w,mode) for w in worlds).items()))
main_test=test
for mode in ['live','all','contrast']:
    c=Counter(); example=None
    for order in it.permutations(train+main_test,4):
        test=tuple(sorted(set(train+main_test)-set(order)))
        for d,b in it.product(range(3),range(2)):
            s,t=replay(d,b,order,mode); ok=sum(a[2] for a in s[3:])
            c.update(n=1,correct=ok,perfect=int(ok==4),unique=int(t[3]==1),unique_wrong=int(t[3]==1 and ok<4),written=sum(a[3] for a in s))
            if mode=='live' and ok<4 and not example:
                alt,_=replay(d,b,order,'all')
                if all(a[2] for a in alt[3:]):example=(d,b,order,test,s,alt)
    print('all splits',mode,dict(c))
    if example:
        test=example[3]
        print('counterexample',example)
        print('save first success only as extra',replay(*example[:3],'first')[0])
test=main_test
if '--preview' not in sys.argv:
    rows=json.loads(Path(__file__).with_name('results.json').read_bytes()); pending={k for k in expected if k[-1] in base}
    for row in rows:
        key=(row['d'],row['b'],tuple(row['order']),row['mode']); pending.remove(key)
        assert json.dumps(row['steps'])==json.dumps(expected[key]),key
    assert not pending
    print('verified',len(rows),'traces',7*len(rows),'steps')
print('guardHits',len(hits),'homeEntries',len(os.listdir('.')))
assert not hits and not os.listdir('.')
