import sys
hits=[]
def guard(e,a):
    if e.startswith(('socket.','os.exec','os.system','subprocess.','os.spawn','os.posix_spawn','os.fork')):
        hits.append(e); raise RuntimeError(e)
sys.addaudithook(guard)
import os,json,itertools
from collections import Counter,defaultdict
from pathlib import Path
os.environ.pop('LC_CTYPE',None)
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()} and not os.listdir('.')
preview='--preview' in sys.argv
rows={}
if not preview:
    for row in json.loads(Path(__file__).with_name('results.json').read_bytes()):
        key=tuple(row[k] for k in ('seed','shift','world','policy'))
        assert key not in rows
        rows[key]=row['pick'],row['ok']
worlds='stable switch blind'.split(); policies='random pool local recent none'.split()
ends=[32,128,192,224,256,320,352,384]
stats=defaultdict(Counter); paired=Counter(); checked=0
for seed in range(1,33):
    s=seed; stream=[]
    for _ in range(384):
        values=[]
        for _ in range(7):
            s=(s*1664525+1013904223)%4294967296
            values.append(s//16777216)
        stream.append(values)
    base={}
    for shift,w,p in itertools.product(range(3),worlds,policies):
        hist=[]; picks=''; oks=''
        for t,(u,v,z,a,b,d,e) in enumerate(stream):
            c=u%3; k=z%3
            if p!='random' and e>=48:
                num=[1]*3; den=[2]*3
                if p!='none':
                    for ctx,act,won in hist[max(0,t-64) if p=='recent' else 0:max(0,t-3)]:
                        if ctx==c or p=='pool':num[act]+=won; den[act]+=1
                k=0
                for i in (1,2):
                    if num[i]*den[k]>num[k]*den[i]:k=i
            g=-1 if w=='blind' else (c+shift+int(w=='switch' and 192<=t<320))%3
            won=int((a,b,d)[k]<(240 if k==g else 128))
            hist.append((c,k,won));picks+=str(k);oks+=str(won)
            block=next(n for n in ends if n>t)
            r=stats[w,p,block];r['n']+=1;r['ok']+=won;r['good']+=int(k==g)
            paired[seed,w,p,block]+=won
        if p!='none':
            if not preview:assert rows.pop((seed,shift,w,p))==(picks,oks),(seed,shift,w,p)
            checked+=1
        if w=='stable':base[shift,p]=picks,oks
        if w=='switch':assert (picks[:196],oks[:192])==(base[shift,p][0][:196],base[shift,p][1][:192])
        if w=='blind' and shift:assert (picks,oks)==base['blind',p]
        if w=='blind':base['blind',p]=picks,oks
assert checked==1152 and not rows
print('blocks ending',ends,'denominators',[stats['stable','random',n]['n'] for n in ends])
for w,p in itertools.product(worlds,policies):
    print(w,p,'correct',*(stats[w,p,n]['ok'] for n in ends))
    if w!='blind':print('useful',*(stats[w,p,n]['good'] for n in ends))
for w,p,q,n in [('stable','local','random',192),('stable','local','pool',192),('switch','recent','local',320),('switch','recent','local',352),('switch','recent','local',384)]:
    diff=[paired[i,w,p,n]-paired[i,w,q,n] for i in range(1,33)]
    print(w,p,'vs',q,n,'wins ties losses',sum(d>0 for d in diff),diff.count(0),sum(d<0 for d in diff))
print('traces',checked,'rounds',checked*384,'guardHits',len(hits),'homeEntries',len(os.listdir('.')))
assert not hits and not os.listdir('.')
