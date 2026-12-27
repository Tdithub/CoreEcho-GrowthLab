import sys
hits=[]
def block(e,a):
    if e.startswith(('socket.','subprocess.','os.exec','os.spawn','os.system','os.posix_spawn')):
        hits.append(e);raise RuntimeError(e)
sys.addaudithook(block)
import os,itertools,json
from pathlib import Path
from fractions import Fraction
from collections import Counter
assert os.environ.pop('LC_CTYPE','C.UTF-8') in ('C.UTF-8','C.utf8','UTF-8')
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()} and not os.listdir('.')
M=range(4)
def replay(h,w,p,c,target=1,n=32,order=M):
    A=list(M); F=[2 if i==h else -1 for i in M]
    for t in range(4,n):
        last=[A[::-1].index(i)+1 for i in M]
        scores=[Fraction(sum(v),len(v)) for i in M for v in [[f for a,f in zip(A,F) if a==i][-2:]]]
        choice=max([-1,*order],key=lambda i:0 if i<0 else scores[i])
        if p=='probe' and not t%4 and max(last)>=8:choice=last.index(max(last))
        A.append(choice)
        gain=2 if t<16 or w=='flat' else 5 if choice==target else 2 if w=='hidden' else 0
        F.append(None if choice<0 else gain-c)
    return A,F
cases=list(itertools.product(M,['flat','switch','hidden'],['greedy','probe'],[1,3]))
expected={k:replay(*k) for k in cases}
if '--preview' not in sys.argv:
    rows=json.loads(Path(__file__).with_name('results.json').read_bytes());seen=set()
    for r in rows:
        k=tuple(r[x] for x in ('history','world','policy','cost'))
        assert k not in seen and all(type(x) is int for x in (k[0],k[3],*r['actions'])) and all(x is None or type(x) is int for x in r['feedback'])
        assert expected[k]==(r['actions'],r['feedback']),k
        seen.add(k)
    assert seen==set(cases)
    print('verified',len(seen)*32)
for c,w,p in itertools.product([1,3],['flat','switch','hidden'],['greedy','probe']):
    pairs=[expected[h,w,p,c] for h in M]
    def net(lo,hi):return sum(sum(filter(None,f[lo:hi])) for a,f in pairs)
    print(c,w,p,'net4:16,16:32',net(4,16),net(16,32),'late actions',sorted(Counter(i for a,f in pairs for i in a[16:]).items()),'first practice',[a[16:].index(1) if 1 in a[16:] else '-' for a,f in pairs],'last',[a[-1] for a,f in pairs])
# Rotate which method improved; paired cumulative advantage since calibration.
for c,w in itertools.product([1,3],['flat','switch','hidden']):
    for n in (17,24,32,64):
        def total(p,j):return sum(sum(filter(None,replay(h,w,p,c,j,n)[1][4:])) for h in M)
        print(c,w,n,'probe minus greedy by target',[total('probe',j)-total('greedy',j) for j in M])
for p in ['greedy','probe']:
    print(p,'flat cheap final by tie order',Counter(replay(h,'flat',p,1,order=o)[0][-1] for o in itertools.permutations(M) for h in M))
    for h in M:
        assert replay(h,'flat',p,1)[0][:16]==replay(h,'hidden',p,1)[0][:16]
        for w in ['flat','hidden']:
            print(p,h,w,''.join('-' if i<0 else str(i) for i in replay(h,w,p,1)[0]))
assert not hits and not os.listdir('.')
print('guardHits=0 homeEntries=0')
