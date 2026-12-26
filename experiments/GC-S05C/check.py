from pathlib import Path
from collections import deque
import json
p=Path(__file__).resolve().parent
report=json.loads((p/'extended.json').read_bytes());old=json.loads((p/'results.json').read_bytes())
assert [x for x in report['traces'] if x[2]!='fallback']==old['traces']
traces={(x[0],x[1],x[2]):x[3:] for x in report['traces']}
assert len(traces)==8*192*7
methods=['fixed','cue','rotate','blind','mix','all','fallback']
def value(index,signal):return (signal//(2**(index//2))%2+index%2)%2
def candidates(m,t,c,b):
    if m=='all':return list(range(32))
    if m=='fixed':return list(range(4))
    if m=='rotate':return [(t*4+j)%32 for j in range(4)]
    if m=='cue':return [8*c+(t*4+j)%8 for j in range(4)]
    picks=[] if b is None else [b]
    use=m=='mix' or m=='fallback' and (t<16 or b is not None and b//8==c)
    if use:picks.extend([8*c+(2*t+j)%8 for j in range(8) if 8*c+(2*t+j)%8!=b][:2])
    ids=[(t*(1 if use else 3)+j)%32 for j in range(32)]
    return list(dict.fromkeys(picks+ids))[:4]
for scene in ('clean','noisy','misleading','switch','stale','equivalent','missing','random'):
    sums={m:[[0]*8,[0]*8] for m in methods}
    for seed in range(1,65):
        state=seed*104729
        def draw(n):
            global state
            state=(state*1664525+1013904223)%4294967296
            return n*state//4294967296
        best=dict.fromkeys(methods);hist={m:[deque(maxlen=10) for _ in range(32)] for m in methods}
        for t in range(192):
            original=(seed-1)%32;target=(original+11*(scene in ('switch','stale') and t>=96))%32
            c=target//8;bad=(c+1+draw(3))%4;noise=draw(100)<30
            if scene=='stale':c=original//8
            if scene=='misleading' or (scene=='noisy' and noise):c=bad
            correct=set() if scene in ('missing','random') else {target}
            if scene=='equivalent':correct.add((target+8)%32)
            def stimulus():
                x=draw(65536);coin=draw(2);alt=(target+8)%32
                if scene=='equivalent' and value(alt,x)!=value(target,x):x^=2**(alt//2)
                return x,coin if scene=='random' else (x%2+x//2%2)%2 if scene=='missing' else value(target,x)
            x,y=stimulus();question,truth=stimulus()
            for m in methods:
                ids=candidates(m,t,c,best[m]);mem=hist[m];s=sums[m][int(t>=96)]
                for i in ids:mem[i].append((t,value(i,x)==y))
                winner=None;num,den=0,1
                for i,h in enumerate(mem):
                    while h and t-h[0][0]>=64:h.popleft()
                    if len(h)<5:continue
                    hits=sum(v for _,v in h)
                    if hits*5>=4*len(h) and (hits+1)*den>num*(len(h)+2):winner=i;num,den=hits+1,len(h)+2
                best[m]=winner;button=None if winner is None else value(winner,question)
                if seed==9:assert traces[scene,t,m]==[c,x,t%2,y==t%2,ids,question,winner,button,truth]
                s[2 if winner is None else int(button!=truth)]+=1
                if winner is not None:s[3+int(winner not in correct)]+=1
                s[5]+=1;s[6]+=len(ids);s[7]+=bool(set(ids)&correct)
    for m in methods:
        for k,row in zip(['first','second'],sums[m]):
            actual=dict(zip('correct wrong skip suitable other probes scoredCandidates hasMatch'.split(),row))
            assert actual==report['result'][scene][m][k],(scene,m,k,actual)
            if m!='fallback':assert actual==old['result'][scene][m][k]
print('PASS 112 stage results, 10752 example rows, original six groups unchanged')
