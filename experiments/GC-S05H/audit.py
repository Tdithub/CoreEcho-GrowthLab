"""Rebuild paired inputs; audit scan/tree and add exploratory controls. No model or network."""
from pathlib import Path
from collections import defaultdict,Counter
import json,sys
base=Path(sys.argv[1])
ref=json.loads((base/'results.json').read_bytes());timing=json.loads((base/'timing.json').read_bytes())
def generator(z):
    def draw(n):
        nonlocal z
        z=(1664525*z+1013904223)%2**32
        return z*n//2**32
    return draw
out={}
for size in (100,1000,10000):
    n=str(size);draw=generator(713+size);lib=[];outside=[]
    for _ in range(size//10):
        op,item,ctx=draw(16),draw(32),draw(8);codes=[]
        while len(codes)<11:
            v=draw(64)
            if v not in codes:codes.append(v)
        for j,code in enumerate(codes):
            (outside if j==10 else lib).append((op,item,code//8,code%8,ctx if draw(4) else draw(8)))
    for i in range(size-1,0,-1):
        j=draw(i+1);lib[i],lib[j]=lib[j],lib[i]
    buckets=defaultdict(list)
    for i,s in enumerate(lib):buckets[s[:2]].append(i)
    present=set(lib);missing=[x for x in outside if x not in present];profiles=ref[n]['profiles']
    tests=[]
    for _ in range(64):
        t=draw(size);a=missing[draw(len(missing))];s=lib[t];op,item,fmt,tag,ctx=s
        wrong=(ctx+1+draw(7))%8;other=(op+1+draw(15))%16
        while profiles[other]==op:other=(other+1)%16
        rivals=[lib[i] for i in buckets[s[:2]] if lib[i][3]!=tag];rival=next((p for p in rivals if p[2]==fmt),rivals[0])
        tests.extend([('normal',s,t),('wrongContext',s[:4]+(wrong,),t),('similar',(op,item,fmt,rival[3],ctx),t),('absent',a,None),('misleading',s,t),('wrongObject',(op,(item+1)%32,fmt,tag,ctx),t)])
    for method,reference in ref[n]['methods'].items():
        assert reference['signature']==timing[n]['methods'][method]['signature']
    for method in ['tree','scan']:
        sums=defaultdict(Counter)
        for scene,q,t in tests:
            ids=buckets[q[:2]] if method=='tree' else range(size)
            o,b,f,g,c=q
            scores=[(-(4*(o==u)+4*(b==v)+2*(f==w)+2*(g==y)+(c==z)),i) for i in ids for u,v,w,y,z in [lib[i]]]
            scores.sort();top=[i for _,i in scores[:5]]
            for threshold in (11,12,13):
                pick=top[0] if scores and -scores[0][0]>=threshold and (len(scores)==1 or scores[0][0]!=scores[1][0]) else None
                for name in [scene]+(['present'] if scene not in ('absent','wrongObject') else []):
                    counts=sums[f'{name}/{threshold}'];counts.update(n=1,scored=len(ids),recall=int(t is not None and t in top),abstain=int(pick is None),correct=int(t is not None and t==pick),wrong=int(t is not None and pick is not None and t!=pick),falseAccept=int(t is None and pick is not None))
        for scene,row in ref[n]['methods'][method]['rows'].items():
            assert all(row[k]==v for k,v in sums[scene+'/11'].items())
        out[n+'/'+method]=sums
print(json.dumps(out,indent=2))
