import sys
hits=[]
def guard(event,args):
    if event.startswith(('socket.','subprocess.','os.exec','os.spawn','os.system','os.posix_spawn')):
        hits.append(event); raise RuntimeError(event)
sys.addaudithook(guard)
import os,json,itertools
from collections import Counter,defaultdict
from pathlib import Path
assert os.environ.pop('LC_CTYPE','C.UTF-8') in ('C.UTF-8','C.utf8','UTF-8')  # CPython locale coercion
assert set(os.environ)==set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split()) and set(os.environ.values())=={os.getcwd()}
assert not os.listdir('.')
keys='kind bridge fresh skill intent policy'.split()
expect={}; scores=defaultdict(Counter)
for k,b,f,s,i in itertools.product('direct cross word none'.split(),range(2),range(2),['00','01','10','11'],['00','01','10','11']):
    ready=int(s,2)&int(i,2)
    when=[0,2,1,1][ready]
    related=k in ('direct','cross')
    match=k=='direct' or (b and k in ('cross','word'))
    lex=int(k in ('direct','word'))
    actions=dict(forget=0,lex=lex,link=int(lex or (b and k=='cross')),queue=when if match and f else 0)
    for p,a in actions.items():expect[k,b,f,s,i,p]=a
    actions.update(now=int(match and f and when==1),reuse=when if match and (f or s=='01') else 0,strict=when if k=='direct' and f else 0)
    for mode in ['new','skill-reuse']:
        useful=related and (f or (mode=='skill-reuse' and s=='01'))
        for p,a in actions.items():
            c=scores[mode,p]; ok=bool(a and useful and ready & (4>>a))
            c['hit']+=ok;c['miss']+=bool(useful and when and not ok);c['waste']+=bool(a and not ok)
            c['cross']+=ok and k=='cross';c['late']+=ok and a==2;c['gainSkill']+=ok and s=='01'
            c['lostIntent']+=bool(a==2 and i=='10');c['actedWithoutIntent']+=bool(a and i[a-1]=='0')
for key,c in sorted(scores.items()): print(*key,dict(c))
if '--preview' not in sys.argv:
    rows=json.loads(Path(__file__).with_name('results.json').read_bytes())
    for r in rows:
        key=tuple(r[x] for x in keys)
        assert type(r['at']) is int and expect.pop(key)==r['at'],key
    assert len(rows)==1024 and not expect
    print('1024 verified')
assert not hits and not os.listdir('.')
print('guardHits=0 homeEntries=0')
